#!/usr/bin/env python3
"""
District-level daily weather scraper for India.

Produces one row per district per day:

    Date, District, State, Max_temperature, Min_temperature, Humidity, Rainfall, Wind_speed

Sources
-------
Weather   : NASA POWER daily point API (https://power.larc.nasa.gov/) - official
            NASA Langley Research Center service, free, no API key. Parameters
            T2M_MAX, T2M_MIN, RH2M, PRECTOTCORR, WS2M / WS10M.
District  : Soil Health portal (Dept. of Agriculture & Farmers Welfare) - the same
  registry   registry scraper.py uses, so the weather CSV joins cleanly to the
            nutrient CSVs on (State, District).
Centroids : OpenStreetMap Nominatim, cached to disk after the first run.

Why not IMD: IMD's free public APIs (api.imd.gov.in) require a key and serve
nowcast/forecast only. Its free gridded archive covers rainfall and max/min
temperature but not humidity or wind, and stops at 2024. Daily district-level
historical data with all five parameters is sold through IMD's Data Supply Portal
(dsp.imdpune.gov.in / cdsp.imdpune.gov.in) under a paid requisition. See README.

Examples
--------
    python3 weather_scraper.py                          # all India, Apr 2025 - Mar 2026
    python3 weather_scraper.py --state MAHARASHTRA
    python3 weather_scraper.py --start 2025-01-01 --end 2025-12-31
"""

import argparse
import csv
import json
import os
import sys
import time
import urllib.parse
from datetime import datetime, timedelta

import requests

from scraper import ALL_INDIA, Q_DISTRICTS, SoilHealthClient

POWER_URL = "https://power.larc.nasa.gov/api/temporal/daily/point"
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"

CONTACT = os.environ.get("SCRAPER_CONTACT", "district-weather-scraper")
UA = "district-weather-scraper/1.0 (%s)" % CONTACT

# NASA POWER's missing-data sentinel.
FILL = -999.0

CSV_COLUMNS = [
    "Date",
    "District",
    "State",
    "Max_temperature",
    "Min_temperature",
    "Humidity",
    "Rainfall",
    "Wind_speed",
]

TALUKA_CSV_COLUMNS = [
    "Date",
    "Taluka",
    "District",
    "State",
    "Max_temperature",
    "Min_temperature",
    "Humidity",
    "Rainfall",
    "Wind_speed",
]


# ---------------------------------------------------------------------------
# District registry
# ---------------------------------------------------------------------------


def load_districts(state_filter):
    """Return [(state_name, district_name), ...] from the Soil Health registry."""
    client = SoilHealthClient(delay=0.2)
    states = [s for s in client.get_states() if s.get("_id")]

    if state_filter.strip().lower() not in ALL_INDIA:
        wanted = state_filter.strip().upper()
        states = [s for s in states if str(s.get("name", "")).strip().upper() == wanted]
        if not states:
            raise SystemExit("State %r not found. Use 'all' for the whole country." % state_filter)

    pairs = []
    for state in sorted(states, key=lambda s: str(s.get("name", "")).upper()):
        state_name = state["name"]
        try:
            districts = client.get_districts(state["_id"])
        except RuntimeError as exc:
            sys.stderr.write("  ! %s: district list failed (%s)\n" % (state_name, exc))
            continue
        names = sorted(set(str(d.get("name", "")).strip() for d in districts if d.get("name")))
        for name in names:
            pairs.append((state_name, name))
        print("  %-32s %3d districts" % (state_name, len(names)))
    return pairs


def load_talukas(state_filter):
    """Return [(state_name, district_name, taluka_name), ...] from the registry.

    The same query that lists districts returns the subdistricts (talukas/blocks)
    when asked, each carrying its district's id, so the two calls together give a
    taluka registry that still joins on district.
    """
    client = SoilHealthClient(delay=0.2)
    states = [s for s in client.get_states() if s.get("_id")]

    if state_filter.strip().lower() not in ALL_INDIA:
        wanted = state_filter.strip().upper()
        states = [s for s in states if str(s.get("name", "")).strip().upper() == wanted]
        if not states:
            raise SystemExit("State %r not found. Use 'all' for the whole country." % state_filter)

    triples = []
    for state in sorted(states, key=lambda s: str(s.get("name", "")).upper()):
        state_name = state["name"]
        try:
            districts = client.get_districts(state["_id"])
            subdistricts = client.query(
                Q_DISTRICTS, {"state": state["_id"], "subdistrict": True}
            ).get("getdistrictAndSubdistrictBystate") or []
        except RuntimeError as exc:
            sys.stderr.write("  ! %s: taluka list failed (%s)\n" % (state_name, exc))
            continue

        district_names = {
            d.get("_id"): str(d.get("name", "")).strip() for d in districts if d.get("_id")
        }
        seen = set()
        for record in subdistricts:
            taluka = str(record.get("name", "")).strip()
            district = district_names.get(record.get("district"), "")
            if not taluka or (district, taluka) in seen:
                continue
            seen.add((district, taluka))
            triples.append((state_name, district, taluka))
        triples.sort(key=lambda t: (t[0].upper(), t[1].upper(), t[2].upper()))
        print("  %-32s %3d talukas in %d districts"
              % (state_name, len(seen), len(set(d for d, _t in seen))))
    return triples


# ---------------------------------------------------------------------------
# Geocoding
# ---------------------------------------------------------------------------


def load_cache(path):
    if os.path.isfile(path):
        with open(path, encoding="utf-8") as handle:
            try:
                return json.load(handle)
            except ValueError:
                return {}
    return {}


def save_cache(path, cache):
    directory = os.path.dirname(os.path.abspath(path))
    if directory and not os.path.isdir(directory):
        os.makedirs(directory)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(cache, handle, indent=1, sort_keys=True, ensure_ascii=False)


# The Soil Health registry spells some places differently from OpenStreetMap (old
# spellings, missing spaces, parenthetical alternates). Map them by hand. Districts
# are keyed "STATE|DISTRICT", talukas "STATE|DISTRICT|TALUKA".
ALIASES = {
    # -- talukas -----------------------------------------------------------
    "MAHARASHTRA|AMRAVATI|Tiosa": "Tiwsa",
    "MAHARASHTRA|DHARASHIV|Omarga": "Umarga",
    "MAHARASHTRA|DHULE|Sindkhede": "Sindkheda",
    "MAHARASHTRA|HINGOLI|Vasmath": "Basmath",
    "MAHARASHTRA|NANDURBAR|Nawapur": "Navapur",
    "MAHARASHTRA|NANDURBAR|Talode": "Taloda",
    "MAHARASHTRA|NASHIK|Yevla": "Yeola",
    "MAHARASHTRA|SINDHUDURG|Vaibhavvadi": "Vaibhavwadi",
    # -- districts ---------------------------------------------------------
    "ANDAMAN & NICOBAR|NICOBARS": "Nicobar",
    "ANDAMAN & NICOBAR|SOUTH ANDAMANS": "South Andaman",
    "ANDHRA PRADESH|VISAKHAPATANAM": "Visakhapatnam",
    "ARUNACHAL PRADESH|LEPARADA": "Lepa Rada",
    "ASSAM|SOUTH SALMARA MANCACHAR": "South Salmara-Mankachar",
    "CHHATTISGARH|KHAIRGARH CHHUIKHADAN GANDAI": "Khairagarh",
    "CHHATTISGARH|MOHLA MANPUR AMBAGARH CHOUKI": "Mohla",
    "GUJARAT|ARVALLI": "Aravalli",
    "GUJARAT|CHHOTAUDEPUR": "Chhota Udaipur",
    "GUJARAT|DOHAD": "Dahod",
    "HARYANA|CHARKI DADRI": "Charkhi Dadri",
    "HIMACHAL PRADESH|LAHUL AND SPITI": "Lahaul and Spiti",
    "JHARKHAND|EAST SINGHBUM": "East Singhbhum",
    "MADHYA PRADESH|KHANDWA (EAST NIMAR)": "Khandwa",
    "PUNJAB|Shahid Bhagat Singh Nagar": "Nawanshahr",
    "RAJASTHAN|Gangapurcity": "Gangapur City",
    "RAJASTHAN|Jaipur Gramin": "Jaipur",
    "RAJASTHAN|Jodhpur Gramin": "Jodhpur",
    "UTTAR PRADESH|KUSHI NAGAR": "Kushinagar",
    "UTTAR PRADESH|SANT KABEER NAGAR": "Sant Kabir Nagar",
    "UTTARAKHAND|RUDRA PRAYAG": "Rudraprayag",
    "UTTARAKHAND|UDAM SINGH NAGAR": "Udham Singh Nagar",
    "UTTARAKHAND|UTTAR KASHI": "Uttarkashi",
    "WEST BENGAL|24 PARAGANAS NORTH": "North 24 Parganas",
    "WEST BENGAL|24 PARAGANAS SOUTH": "South 24 Parganas",
}


def geocode(session, state, district):
    """Resolve a district to (lat, lon). Tries progressively looser queries."""
    name = ALIASES.get("%s|%s" % (state, district), district)
    return lookup(session, [
        "%s district, %s, India" % (name.title(), state.title()),
        "%s, %s, India" % (name.title(), state.title()),
        "%s, India" % name.title(),
    ])


def geocode_taluka(session, state, district, taluka):
    """Resolve a taluka to (lat, lon).

    Taluka names repeat across districts - Maharashtra has more than one Karmala
    or Shirur - so the district has to stay in the query until the last resort.
    """
    name = ALIASES.get("%s|%s|%s" % (state, district, taluka), taluka)
    return lookup(session, [
        "%s taluka, %s district, %s, India" % (name.title(), district.title(), state.title()),
        "%s, %s, %s, India" % (name.title(), district.title(), state.title()),
        "%s tehsil, %s, India" % (name.title(), state.title()),
        "%s, %s, India" % (name.title(), state.title()),
    ])


def lookup(session, attempts):
    """First Nominatim hit across progressively looser queries, or None."""
    # Nominatim answers an over-rate request with an empty result rather than an
    # error, which looks exactly like a genuine miss. Sweep the query forms twice
    # with a long pause between, so a burst of throttling is not read as absence.
    for sweep in range(2):
        if sweep:
            time.sleep(20.0)
        for query in attempts:
            params = {"q": query, "format": "json", "limit": 1}
            try:
                response = session.get(
                    NOMINATIM_URL, params=params, timeout=45, headers={"User-Agent": UA}
                )
                response.raise_for_status()
                hits = response.json()
            except Exception:  # noqa: BLE001 - fall through to the looser query
                time.sleep(2.0)
                continue
            finally:
                time.sleep(1.1)  # Nominatim usage policy: <= 1 request/second
            if hits:
                return float(hits[0]["lat"]), float(hits[0]["lon"])
    return None


def resolve_coordinates(places, cache_path, verbose=True):
    """Centroids for (state, district) pairs or (state, district, taluka) triples."""
    cache = load_cache(cache_path)
    session = requests.Session()
    resolved = {}
    unresolved = []
    new = 0

    for index, place in enumerate(places, 1):
        key = "|".join(place)
        # Only successes are cached. A failure is usually a transient Nominatim
        # error (rate limit, timeout), and caching it would make the gap permanent.
        if cache.get(key):
            point = cache[key]
        else:
            point = (geocode_taluka(session, *place) if len(place) == 3
                     else geocode(session, *place))
            if point:
                cache[key] = point
            new += 1
            if new % 25 == 0:
                save_cache(cache_path, cache)
            if verbose:
                status = "%.4f,%.4f" % tuple(point) if point else "NOT FOUND"
                print("  [%4d/%4d] %-26s %-22s %s"
                      % (index, len(places), place[-1], place[0], status))

        if point:
            resolved[key] = (float(point[0]), float(point[1]))
        else:
            unresolved.append(key)

    save_cache(cache_path, cache)
    return resolved, unresolved


# ---------------------------------------------------------------------------
# NASA POWER
# ---------------------------------------------------------------------------


def clean(value):
    """POWER uses -999 for missing; emit an empty cell instead."""
    if value is None:
        return ""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return ""
    if number <= FILL + 0.001:
        return ""
    return round(number, 2)


def fetch_weather(session, lat, lon, start, end, wind_param, retries=4):
    params = {
        "parameters": "T2M_MAX,T2M_MIN,RH2M,PRECTOTCORR,%s" % wind_param,
        "community": "AG",
        "latitude": "%.4f" % lat,
        "longitude": "%.4f" % lon,
        "start": start,
        "end": end,
        "format": "JSON",
    }
    last_error = None
    for attempt in range(1, retries + 1):
        try:
            response = session.get(POWER_URL, params=params, timeout=180)
            if response.status_code >= 500:
                raise requests.HTTPError("HTTP %s" % response.status_code)
            response.raise_for_status()
            body = response.json()
            block = (body.get("properties") or {}).get("parameter") or {}
            if "T2M_MAX" not in block:
                raise RuntimeError("unexpected payload: %s" % json.dumps(body)[:200])
            return block
        except Exception as exc:  # noqa: BLE001 - retry transient failures
            last_error = exc
            if attempt == retries:
                break
            time.sleep(2 ** attempt)
    raise RuntimeError("POWER request failed after %d attempts: %s" % (retries, last_error))


def rows_for_place(block, place, wind_param):
    """One row per day. `place` is (state, district) or (state, district, taluka)."""
    state = place[0]
    lead = [place[2], place[1], state] if len(place) == 3 else [place[1], state]
    rows = []
    for day in sorted(block.get("T2M_MAX") or {}):
        iso = "%s-%s-%s" % (day[0:4], day[4:6], day[6:8])
        rows.append(
            [iso] + lead + [
                clean(block.get("T2M_MAX", {}).get(day)),
                clean(block.get("T2M_MIN", {}).get(day)),
                clean(block.get("RH2M", {}).get(day)),
                clean(block.get("PRECTOTCORR", {}).get(day)),
                clean(block.get(wind_param, {}).get(day)),
            ]
        )
    return rows


# ---------------------------------------------------------------------------
# Orchestration
# ---------------------------------------------------------------------------


def check_dates(start, end):
    try:
        first = datetime.strptime(start, "%Y-%m-%d")
        last = datetime.strptime(end, "%Y-%m-%d")
    except ValueError:
        raise SystemExit("Dates must be YYYY-MM-DD.")
    if last < first:
        raise SystemExit("--end must not precede --start.")
    if last > datetime.now():
        raise SystemExit(
            "--end (%s) is in the future; NASA POWER has no data past today." % end
        )
    return first.strftime("%Y%m%d"), last.strftime("%Y%m%d"), (last - first).days + 1


def scrape(args):
    start, end, day_count = check_dates(args.start, args.end)
    wind_param = "WS2M" if args.wind_height == 2 else "WS10M"

    if not os.path.isdir(args.out_dir):
        os.makedirs(args.out_dir)

    taluka_level = args.level == "taluka"
    columns = TALUKA_CSV_COLUMNS if taluka_level else CSV_COLUMNS
    cache_path = args.cache or (
        "output/taluka_coords.json" if taluka_level else "output/district_coords.json"
    )

    print("Loading %s registry ..." % args.level)
    places = load_talukas(args.state) if taluka_level else load_districts(args.state)
    print("  %d %ss total\n" % (len(places), args.level))

    print("Resolving %s coordinates (cached in %s) ..." % (args.level, cache_path))
    resolved, unresolved = resolve_coordinates(places, cache_path, verbose=not args.quiet)
    print("  %d resolved, %d unresolved\n" % (len(resolved), len(unresolved)))

    slug = "india" if args.state.strip().lower() in ALL_INDIA else args.state.lower().replace(" ", "_")
    out_path = os.path.join(
        args.out_dir, "%s_daily_weather_%s%s_to_%s.csv"
        % (slug, "taluka_" if taluka_level else "", args.start, args.end)
    )

    session = requests.Session()
    session.headers.update({"User-Agent": UA})

    # --resume picks up an interrupted run instead of refetching what is already on disk.
    done = set()
    if args.resume and os.path.isfile(out_path):
        with open(out_path, newline="", encoding="utf-8-sig") as handle:
            for row in csv.DictReader(handle):
                parts = [row.get("State", ""), row.get("District", "")]
                if taluka_level:
                    parts.append(row.get("Taluka", ""))
                done.add("|".join(parts))
        print("Resuming: %d %ss already in %s" % (len(done), args.level, out_path))

    print("Fetching %d days of weather for %d %ss ..." % (day_count, len(resolved), args.level))
    written = 0
    failed = []

    mode = "a" if done else "w"
    # Streamed to disk so a long run survives an interruption with data intact.
    with open(out_path, mode, newline="", encoding="utf-8-sig") as handle:
        writer = csv.writer(handle)
        if mode == "w":
            writer.writerow(columns)

        for index, place in enumerate(places, 1):
            key = "|".join(place)
            if key not in resolved or key in done:
                continue
            lat, lon = resolved[key]
            try:
                block = fetch_weather(session, lat, lon, start, end, wind_param)
            except RuntimeError as exc:
                sys.stderr.write("  ! %s: %s\n" % (key, exc))
                failed.append(key)
                continue

            rows = rows_for_place(block, place, wind_param)
            writer.writerows(rows)
            written += len(rows)
            handle.flush()

            if not args.quiet:
                print(
                    "  [%4d/%4d] %-26s %-22s %4d days"
                    % (index, len(places), place[-1], place[1], len(rows))
                )
            time.sleep(args.delay)

    print("\n--- Summary ---")
    print("Period       : %s to %s (%d days)" % (args.start, args.end, day_count))
    fetched = len(resolved) - len(failed) - len(done & set(resolved))
    print("%-13s: %d fetched, %d already on disk, %d unresolved, %d failed"
          % (args.level.title() + "s", fetched, len(done & set(resolved)),
             len(unresolved), len(failed)))
    print("Rows written : %d  -> %s" % (written, out_path))
    print("Wind height  : %dm (%s)" % (args.wind_height, wind_param))
    if unresolved:
        print("No coordinates (%d): %s" % (len(unresolved), ", ".join(sorted(unresolved)[:20])))
    if failed:
        print("Weather fetch failed (%d): %s" % (len(failed), ", ".join(sorted(failed)[:20])))


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Scrape daily district-level weather for India from NASA POWER.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument("--state", default="all", help="state name, or 'all' (default: all)")
    parser.add_argument(
        "--level",
        default="district",
        choices=["district", "taluka"],
        help="rows per district, or per taluka/block (default: district)",
    )
    parser.add_argument("--start", default="2025-04-01", help="start date YYYY-MM-DD (default: 2025-04-01)")
    parser.add_argument("--end", default="2026-03-31", help="end date YYYY-MM-DD (default: 2026-03-31)")
    parser.add_argument("--out-dir", default="output", help="output directory (default: output)")
    parser.add_argument(
        "--cache",
        default="",
        help="centroid cache (default: output/district_coords.json, "
        "or output/taluka_coords.json at --level taluka)",
    )
    parser.add_argument(
        "--wind-height",
        type=int,
        default=2,
        choices=[2, 10],
        help="wind speed measurement height in metres: 2 = agronomic standard, "
        "10 = meteorological standard (default: 2)",
    )
    parser.add_argument("--delay", type=float, default=0.3, help="seconds between POWER calls (default: 0.3)")
    parser.add_argument("--quiet", action="store_true", help="suppress per-district progress lines")
    parser.add_argument(
        "--resume",
        action="store_true",
        help="append to an existing output CSV, skipping districts already written",
    )
    return parser.parse_args(argv)


if __name__ == "__main__":
    try:
        scrape(parse_args())
    except KeyboardInterrupt:
        sys.stderr.write("\nInterrupted.\n")
        sys.exit(130)
