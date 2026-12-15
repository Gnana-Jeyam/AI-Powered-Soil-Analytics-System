#!/usr/bin/env python3
"""
Soil Health Nutrient Dashboard scraper.

Source : https://soilhealth.dac.gov.in/nutrient-dashboard
Backend: https://soilhealth4.dac.gov.in  (GraphQL, same API the dashboard itself calls)

Pulls macro-nutrient soil test results for every district and taluka (block) of a
state for a given cycle (year), converts the raw sample counts into percentages
and writes them to CSV.

"Macro nutrients" follows the dashboard's own "Macro-Nutrient" tab:
    N  (Nitrogen)        -> Low / Medium / High
    P  (Phosphorus)      -> Low / Medium / High
    K  (Potassium)       -> Low / Medium / High
    OC (Organic Carbon)  -> Low / Medium / High

Use --include-micro to additionally emit pH, EC and the micro nutrients
(S, Fe, Zn, Cu, B, Mn).

Examples
--------
    python3 scraper.py
    python3 scraper.py --cycle 2024-25 --scheme all
    python3 scraper.py --state KARNATAKA --include-micro --save-raw
"""

import argparse
import csv
import difflib
import json
import os
import re
import sys
import time

import requests

API_URL = "https://soilhealth4.dac.gov.in"
PORTAL = "https://soilhealth.dac.gov.in"

HEADERS = {
    "Content-Type": "application/json",
    "Accept": "application/json",
    "Origin": PORTAL,
    "Referer": PORTAL + "/",
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    ),
}

# ---------------------------------------------------------------------------
# GraphQL documents (lifted from the dashboard bundle)
# ---------------------------------------------------------------------------

Q_STATES = """
query GetState($getStateId: String, $code: String) {
  getState(id: $getStateId, code: $code)
}
"""

Q_DISTRICTS = """
query GetdistrictAndSubdistrictBystate($state: ID, $subdistrict: Boolean) {
  getdistrictAndSubdistrictBystate(state: $state, subdistrict: $subdistrict)
}
"""

Q_NUTRIENT = """
query GetNutrientDashboardForPortal($state: ID, $district: ID, $block: ID, $village: ID, $cycle: String, $scheme: String) {
  getNutrientDashboardForPortal(state: $state, district: $district, block: $block, village: $village, cycle: $cycle, scheme: $scheme)
}
"""

# ---------------------------------------------------------------------------
# Parameter definitions
# ---------------------------------------------------------------------------

# (api_key, csv_label, ordered category list)
MACRO_PARAMS = [
    ("n", "Nitrogen_N", ["Low", "Medium", "High"]),
    ("p", "Phosphorus_P", ["Low", "Medium", "High"]),
    ("k", "Potassium_K", ["Low", "Medium", "High"]),
    ("OC", "OrganicCarbon_OC", ["Low", "Medium", "High"]),
]

MICRO_PARAMS = [
    ("pH", "pH", ["Acidic", "Neutral", "Alkaline"]),
    ("EC", "EC", ["Saline", "NonSaline"]),
    ("S", "Sulphur_S", ["Sufficient", "Deficient"]),
    ("Fe", "Iron_Fe", ["Sufficient", "Deficient"]),
    ("Zn", "Zinc_Zn", ["Sufficient", "Deficient"]),
    ("Cu", "Copper_Cu", ["Sufficient", "Deficient"]),
    ("B", "Boron_B", ["Sufficient", "Deficient"]),
    ("Mn", "Manganese_Mn", ["Sufficient", "Deficient"]),
]

SCHEMES = {
    "shc": ("660f941a5c8405ca8375c7c6", "Soil Health Card RKVY"),
    "nmnf": ("6847f8ffc5086e743fbc77e4", "National Mission on Natural Farming (NMNF)"),
}

# ---------------------------------------------------------------------------
# Taluka name alignment (--align-talukas)
# ---------------------------------------------------------------------------

# The nutrient dashboard reports block names in its own style - abbreviated
# ("CHANDUR RIL"), transliterated differently ("AMBAJOGAI" vs "Ambejogai"), or
# under the pre-rename name ("OSMANABAD"). The portal's own subdistrict registry,
# which weather_scraper.py and soil_type_scraper.py both key on, spells them
# differently again, and the two collections share no ids. Aligning to the
# registry spelling is what lets the three CSVs join on (State, District, Taluka).

# Qualifiers the dashboard abbreviates.
TALUKA_ABBREVIATIONS = {
    "RIL": "RAILWAY",
    "BZ": "BAZAR",
    "KH": "KHANDESHWAR",
    "S": "SURJI",
    "KA": "KASAR",
    "V": "VAIJNATH",
    "JN": "JUNCTION",
}

# Pairs no rule should be asked to guess.
TALUKA_ALIASES = {
    "MAHARASHTRA|DHARASHIV|BHOOM": "Bhum",
    "MAHARASHTRA|DHARASHIV|OSMANABAD": "Dharashiv",
    "MAHARASHTRA|PARBHANI|SAILU": "Selu",
    "MAHARASHTRA|SANGLI|VALVA-ISLAMPUR": "Walwa",
    # The dashboard reports one Nagpur block; the registry splits the taluka into
    # rural and urban. Soil samples are farmland, so they belong to the rural half.
    "MAHARASHTRA|NAGPUR|NAGPUR": "Nagpur (Rural)",
}


def normalise_name(text):
    return re.sub(r"[^A-Z0-9]+", " ", (text or "").upper()).strip()


def expand_abbreviations(tokens):
    return [TALUKA_ABBREVIATIONS.get(token, token) for token in tokens]


def match_taluka(reported, candidates):
    """Best registry spelling for a reported block name, or None."""
    target = normalise_name(reported)
    pool = {normalise_name(name): name for name in candidates}
    if target in pool:
        return pool[target]

    reported_tokens = expand_abbreviations(target.split())
    for key, original in pool.items():
        key_tokens = expand_abbreviations(key.split())
        if len(reported_tokens) != len(key_tokens):
            continue
        # "CHANDUR RIL" -> "Chandur Railway": each token prefixes its counterpart.
        if all(a.startswith(b) or b.startswith(a)
               for a, b in zip(reported_tokens, key_tokens)):
            return original
        # "SOUTH SOLAPUR" -> "Solapur South": same words, different order.
        if sorted(reported_tokens) == sorted(key_tokens):
            return original

    squashed = {key.replace(" ", ""): name for key, name in pool.items()}
    flat = target.replace(" ", "")
    if flat in squashed:
        return squashed[flat]
    close = difflib.get_close_matches(flat, list(squashed), n=1, cutoff=0.72)
    return squashed[close[0]] if close else None


def align_taluka_names(rows, registry, verbose=True):
    """Rewrite each taluka row's name to the registry spelling.

    `rows` are taluka rows (state, district, taluka, ...); `registry` maps an
    upper-cased district to its registry taluka names. Returns the number left
    unmatched - those keep the reported name.
    """
    taken = {}
    unmatched = []
    for row in rows:
        state, district, reported = row[0], row[1], row[2]
        alias = TALUKA_ALIASES.get(
            "%s|%s|%s" % (state.upper(), district.upper(), reported.upper())
        )
        if alias:
            row[2] = alias
            taken.setdefault(district.upper(), set()).add(alias)
            continue
        used = taken.setdefault(district.upper(), set())
        free = [name for name in registry.get(district.upper(), []) if name not in used]
        hit = match_taluka(reported, free)
        if hit:
            row[2] = hit
            used.add(hit)
        else:
            unmatched.append("%s / %s" % (district, reported))
    if unmatched and verbose:
        sys.stderr.write(
            "  ! %d taluka name(s) kept as reported: %s\n"
            % (len(unmatched), ", ".join(sorted(unmatched)[:10]))
        )
    return unmatched


# ---------------------------------------------------------------------------
# Transport
# ---------------------------------------------------------------------------


class SoilHealthClient(object):
    """Thin GraphQL client with retry/backoff."""

    def __init__(self, timeout=120, retries=4, delay=0.4, verbose=True):
        self.session = requests.Session()
        self.session.headers.update(HEADERS)
        self.timeout = timeout
        self.retries = retries
        self.delay = delay
        self.verbose = verbose
        self.calls = 0

    def query(self, document, variables):
        payload = {"query": document, "variables": variables}
        last_error = None

        for attempt in range(1, self.retries + 1):
            try:
                response = self.session.post(
                    API_URL, json=payload, timeout=self.timeout
                )
                if response.status_code >= 500:
                    raise requests.HTTPError(
                        "server returned HTTP %s" % response.status_code
                    )
                response.raise_for_status()
                body = response.json()

                if body.get("errors"):
                    raise RuntimeError(
                        "GraphQL error: %s"
                        % json.dumps(body["errors"])[:300]
                    )

                self.calls += 1
                time.sleep(self.delay)
                return body.get("data") or {}

            except Exception as exc:  # noqa: BLE001 - retry on anything transient
                last_error = exc
                if attempt == self.retries:
                    break
                backoff = 2 ** attempt
                if self.verbose:
                    sys.stderr.write(
                        "  ! attempt %d/%d failed (%s); retrying in %ds\n"
                        % (attempt, self.retries, exc, backoff)
                    )
                time.sleep(backoff)

        raise RuntimeError("request failed after %d attempts: %s" % (self.retries, last_error))

    # -- domain helpers ----------------------------------------------------

    def get_states(self):
        return self.query(Q_STATES, {}).get("getState") or []

    def get_districts(self, state_id):
        data = self.query(Q_DISTRICTS, {"state": state_id, "subdistrict": False})
        return data.get("getdistrictAndSubdistrictBystate") or []

    def get_nutrient_rows(self, cycle, state_id, district_id=None, scheme_id=None):
        variables = {"state": state_id, "cycle": cycle}
        if district_id:
            variables["district"] = district_id
        if scheme_id:
            variables["scheme"] = scheme_id
        data = self.query(Q_NUTRIENT, variables)
        return data.get("getNutrientDashboardForPortal") or []


# ---------------------------------------------------------------------------
# Transformation
# ---------------------------------------------------------------------------


def percentages(bucket, categories):
    """Turn {'Low': 36537, ...} into (percent_map, total_samples).

    Percentages are of the total tested samples for that parameter, so each
    parameter's categories sum to 100 (subject to rounding).
    """
    counts = {}
    for category in categories:
        raw = (bucket or {}).get(category) or 0
        try:
            counts[category] = float(raw)
        except (TypeError, ValueError):
            counts[category] = 0.0

    total = sum(counts.values())
    percent = {}
    for category in categories:
        if total > 0:
            percent[category] = round(counts[category] * 100.0 / total, 2)
        else:
            percent[category] = ""
    return percent, int(total), counts


def aggregate_results(records):
    """Sum raw category counts across records into a single results-shaped dict.

    Districts partition a state, so summing their counts gives the state total.
    """
    totals = {}
    for record in records:
        for key, bucket in (record.get("results") or {}).items():
            if not isinstance(bucket, dict):
                continue
            accumulator = totals.setdefault(key, {})
            for category, value in bucket.items():
                try:
                    accumulator[category] = accumulator.get(category, 0.0) + float(value or 0)
                except (TypeError, ValueError):
                    continue
    return totals


def build_headers(level, params, with_counts):
    columns = ["State"]
    if level in ("district", "taluka"):
        columns.append("District")
    if level == "taluka":
        columns.append("Taluka")
    columns += ["Cycle", "Scheme"]

    for _key, label, categories in params:
        for category in categories:
            columns.append("%s_%s_pct" % (label, category))
        columns.append("%s_Samples" % label)
        if with_counts:
            for category in categories:
                columns.append("%s_%s_count" % (label, category))
    return columns


def build_row(record, level, params, scheme_name, with_counts):
    state = (record.get("state") or {}).get("name", "")
    district = (record.get("district") or {}).get("name", "")
    block = (record.get("block") or {}).get("name", "")
    results = record.get("results") or {}

    row = [state]
    if level in ("district", "taluka"):
        row.append(district)
    if level == "taluka":
        row.append(block)
    row += [record.get("cycle", ""), scheme_name]

    for key, _label, categories in params:
        percent, total, counts = percentages(results.get(key), categories)
        for category in categories:
            row.append(percent[category])
        row.append(total)
        if with_counts:
            for category in categories:
                row.append(int(counts[category]))
    return row


def sort_key(row, level):
    # State, then District, then Taluka; blank-safe and case-insensitive.
    depth = {"state": 1, "district": 2, "taluka": 3}[level]
    return tuple(str(row[i]).upper() for i in range(depth))


def write_csv(path, header, rows):
    directory = os.path.dirname(os.path.abspath(path))
    if directory and not os.path.isdir(directory):
        os.makedirs(directory)
    with open(path, "w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        writer.writerows(rows)


# ---------------------------------------------------------------------------
# Orchestration
# ---------------------------------------------------------------------------


ALL_INDIA = ("all", "india", "all-india", "all_india")


def resolve_targets(client, name):
    """Return (list_of_state_records, is_all_india)."""
    states = client.get_states()
    states = [s for s in states if s.get("_id")]

    if name.strip().lower() in ALL_INDIA:
        return sorted(states, key=lambda s: str(s.get("name", "")).upper()), True

    wanted = name.strip().upper()
    for state in states:
        if str(state.get("name", "")).strip().upper() == wanted:
            return [state], False

    available = ", ".join(sorted(str(s.get("name", "")) for s in states))
    raise SystemExit(
        "State %r not found. Use 'all' for the whole country.\nAvailable states: %s"
        % (name, available)
    )


def scrape(args):
    client = SoilHealthClient(
        timeout=args.timeout, retries=args.retries, delay=args.delay
    )

    params = list(MACRO_PARAMS)
    if args.include_micro:
        params += MICRO_PARAMS

    if args.scheme == "all":
        scheme_keys = ["shc", "nmnf"]
    else:
        scheme_keys = [args.scheme]

    print("Resolving %r ..." % args.state)
    targets, all_india = resolve_targets(client, args.state)
    print("  %d state(s) to scrape" % len(targets))

    state_rows = []
    district_rows = []
    taluka_rows = []
    raw_records = []
    empty_states = []
    missing_districts = []

    for scheme_key in scheme_keys:
        scheme_id, scheme_name = SCHEMES[scheme_key]
        print("\n=== Scheme: %s | Cycle: %s ===" % (scheme_name, args.cycle))

        for position, state in enumerate(targets, 1):
            state_id = state["_id"]
            state_name = state.get("name", "")
            print("\n[state %d/%d] %s" % (position, len(targets), state_name))

            try:
                state_records = client.get_nutrient_rows(
                    args.cycle, state_id, scheme_id=scheme_id
                )
            except RuntimeError as exc:
                sys.stderr.write("  ! %s: district fetch failed (%s)\n" % (state_name, exc))
                empty_states.append("%s [error]" % state_name)
                continue

            if not state_records:
                print("  no data for this scheme/cycle")
                empty_states.append(state_name)
                continue

            # State aggregate, derived by summing district counts.
            state_rows.append(
                build_row(
                    {
                        "state": {"name": state_name},
                        "cycle": args.cycle,
                        "results": aggregate_results(state_records),
                    },
                    "state",
                    params,
                    scheme_name,
                    args.include_counts,
                )
            )

            districts = []
            for record in state_records:
                raw_records.append(record)
                district_rows.append(
                    build_row(record, "district", params, scheme_name, args.include_counts)
                )
                info = record.get("district") or {}
                if info.get("_id"):
                    districts.append((info["_id"], info.get("name", "")))

            covered = set(str(n).strip().upper() for _i, n in districts)
            try:
                official = client.get_districts(state_id)
                for name in set(str(d.get("name", "")).strip().upper() for d in official):
                    if name and name not in covered:
                        missing_districts.append("%s / %s" % (state_name, name))
            except RuntimeError as exc:
                sys.stderr.write("  ! %s: district list unavailable (%s)\n" % (state_name, exc))

            print("  %d districts with data; fetching talukas ..." % len(districts))
            taluka_count = 0
            for index, (district_id, district_name) in enumerate(districts, 1):
                try:
                    block_records = client.get_nutrient_rows(
                        args.cycle, state_id, district_id=district_id, scheme_id=scheme_id
                    )
                except RuntimeError as exc:
                    sys.stderr.write(
                        "  ! %s / %s: giving up on this district (%s)\n"
                        % (state_name, district_name, exc)
                    )
                    continue

                block_records = [r for r in block_records if r.get("block")]
                taluka_count += len(block_records)
                for record in block_records:
                    raw_records.append(record)
                    taluka_rows.append(
                        build_row(record, "taluka", params, scheme_name, args.include_counts)
                    )

                if not args.quiet:
                    print(
                        "    [%3d/%3d] %-32s %3d talukas"
                        % (index, len(districts), district_name, len(block_records))
                    )
            print("  %s: %d districts, %d talukas" % (state_name, len(districts), taluka_count))

    if not district_rows and not taluka_rows:
        raise SystemExit(
            "No data returned for cycle %s. Try a different --cycle or --scheme."
            % args.cycle
        )

    unaligned = []
    if args.align_talukas and taluka_rows:
        print("\nAligning taluka names to the portal's subdistrict registry ...")
        registry = {}
        for state in targets:
            try:
                subdistricts = client.query(
                    Q_DISTRICTS, {"state": state["_id"], "subdistrict": True}
                ).get("getdistrictAndSubdistrictBystate") or []
            except RuntimeError as exc:
                sys.stderr.write("  ! %s: subdistrict list failed (%s)\n" % (state["name"], exc))
                continue
            districts_by_id = {}
            try:
                for record in client.get_districts(state["_id"]):
                    if record.get("_id"):
                        districts_by_id[record["_id"]] = str(record.get("name", "")).strip()
            except RuntimeError:
                pass
            for record in subdistricts:
                district = districts_by_id.get(record.get("district"), "")
                name = str(record.get("name", "")).strip()
                if district and name:
                    registry.setdefault(district.upper(), []).append(name)
        unaligned = align_taluka_names(taluka_rows, registry, verbose=not args.quiet)
        print("  %d of %d taluka names aligned"
              % (len(taluka_rows) - len(unaligned), len(taluka_rows)))

    state_rows.sort(key=lambda r: sort_key(r, "state"))
    district_rows.sort(key=lambda r: sort_key(r, "district"))
    taluka_rows.sort(key=lambda r: sort_key(r, "taluka"))

    if all_india:
        slug = "india"
    else:
        slug = targets[0]["name"].lower().replace(" ", "_").replace("&", "and")
    kind = "all_parameters" if args.include_micro else "macronutrients"
    prefix = os.path.join(args.out_dir, "%s_%s_%s" % (slug, kind, args.cycle))

    outputs = [
        ("State rows   ", "state", prefix + "_states.csv", state_rows),
        ("District rows", "district", prefix + "_districts.csv", district_rows),
        ("Taluka rows  ", "taluka", prefix + "_talukas.csv", taluka_rows),
    ]
    for _label, level, path, rows in outputs:
        write_csv(path, build_headers(level, params, args.include_counts), rows)

    print("\n--- Summary ---")
    print("API calls    : %d" % client.calls)
    for label, _level, path, rows in outputs:
        print("%s: %5d  -> %s" % (label, len(rows), path))

    if empty_states:
        print(
            "States with no data for %s (%d): %s"
            % (args.cycle, len(empty_states), ", ".join(sorted(empty_states)))
        )
    if missing_districts:
        shown = sorted(set(missing_districts))
        print("Districts with no data (%d):" % len(shown))
        for entry in shown[:40]:
            print("  - %s" % entry)
        if len(shown) > 40:
            print("  ... and %d more" % (len(shown) - 40))

    if args.save_raw:
        raw_path = prefix + "_raw.json"
        with open(raw_path, "w", encoding="utf-8") as handle:
            json.dump(raw_records, handle, indent=2, ensure_ascii=False)
        print("Raw records  : %5d  -> %s" % (len(raw_records), raw_path))


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Scrape macro-nutrient data from the Soil Health nutrient dashboard.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument(
        "--state",
        default="MAHARASHTRA",
        help="state name, or 'all' for the whole of India (default: MAHARASHTRA)",
    )
    parser.add_argument("--cycle", default="2025-26", help="cycle/year, e.g. 2025-26 (default: 2025-26)")
    parser.add_argument(
        "--scheme",
        default="shc",
        choices=["shc", "nmnf", "all"],
        help="shc = Soil Health Card RKVY (dashboard default), nmnf = Natural Farming, "
        "all = both, emitted as separate rows (default: shc)",
    )
    parser.add_argument("--out-dir", default="output", help="output directory (default: output)")
    parser.add_argument(
        "--include-micro",
        action="store_true",
        help="also emit pH, EC and micro nutrients (S, Fe, Zn, Cu, B, Mn)",
    )
    parser.add_argument(
        "--include-counts",
        action="store_true",
        help="also emit the raw sample counts next to each percentage",
    )
    parser.add_argument("--save-raw", action="store_true", help="dump the raw API records to JSON")
    parser.add_argument(
        "--align-talukas",
        action="store_true",
        help="rewrite taluka names to the portal's subdistrict registry spelling, so "
        "the CSV joins to the weather and soil-type CSVs on (State, District, Taluka)",
    )
    parser.add_argument(
        "--quiet", action="store_true", help="suppress the per-district progress lines"
    )
    parser.add_argument("--delay", type=float, default=0.4, help="seconds between requests (default: 0.4)")
    parser.add_argument("--timeout", type=int, default=120, help="request timeout in seconds (default: 120)")
    parser.add_argument("--retries", type=int, default=4, help="retry attempts per request (default: 4)")
    return parser.parse_args(argv)


if __name__ == "__main__":
    try:
        scrape(parse_args())
    except KeyboardInterrupt:
        sys.stderr.write("\nInterrupted.\n")
        sys.exit(130)
