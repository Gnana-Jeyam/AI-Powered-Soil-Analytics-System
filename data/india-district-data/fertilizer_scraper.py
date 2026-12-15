#!/usr/bin/env python3
"""
Crop-wise fertilizer recommendation scraper.

Source : Soil Health Card portal, Dept. of Agriculture & Farmers Welfare
         https://soilhealth.dac.gov.in/fertilizer-recommendation
Backend: https://soilhealth4.dac.gov.in (GraphQL, the same API scraper.py uses)

The portal answers the question a farmer actually asks - "my soil tests like this,
what do I put on this crop?" - so a recommendation is a function of (state,
district, crop, soil test values, farming type), not a static table. This scraper
walks that function over every district and crop of a state at three soil fertility
levels and writes the result as one tidy row per fertilizer:

    State, District, Crop, ..., Soil_Class, Category, Option, Fertilizer,
    Quantity, Unit, N_kg_per_ha, P2O5_kg_per_ha, K2O_kg_per_ha

Category is Inorganic, Organic or Natural farming, so organic and inorganic
practice sit in one file and can be split on that column.

N, P and K values
-----------------
The portal returns fertilizer *products* (Urea, DAP, MOP, SSP), not nutrient
doses, so N / P2O5 / K2O are derived here from the standard nutrient content of
each product (see NUTRIENT_CONTENT). The portal offers two interchangeable
combinations per crop - one DAP-based, one SSP-based - which must supply the same
nutrients; the scraper derives both and reports a mismatch rather than guessing,
which doubles as a check that the conversion factors are right.

Orchard and plantation crops are quoted per plant or per tree rather than per
hectare. Those cannot be converted without a planting density, so they keep their
published quantity, get no N/P/K, and say so in Data_Flag.

Soil fertility levels
---------------------
Recommendations rise as soil test values fall, so a single scenario would be
arbitrary. Each crop is queried at Low, Medium and High soil fertility, using a
representative value inside each Soil Health Card rating band (SOIL_SCENARIOS);
the exact inputs travel in the Soil_N/P/K/OC columns. Organic and natural-farming
recommendations do not vary with the soil test, so they are emitted once per crop
with Soil_Class blank.

Examples
--------
    python3 fertilizer_scraper.py                          # Maharashtra, all districts
    python3 fertilizer_scraper.py --state KARNATAKA
    python3 fertilizer_scraper.py --district PUNE --soil-class Medium
"""

import argparse
import csv
import os
import re
import sys

from scraper import SoilHealthClient

# The portal rejects more than six crops in one recommendation call.
CROPS_PER_CALL = 6

Q_CROPS_GFR = """
query GetCropsWithGFR($state: String!, $district: String) {
  getCropsWithGFR(state: $state, district: $district) {
    id
    name
    variety
    combinedName
  }
}
"""

Q_RECOMMENDATIONS = """
query GetRecommendations($state: ID!, $results: JSON!, $district: ID, $crops: [ID!], $naturalFarming: Boolean) {
  getRecommendations(
    state: $state
    results: $results
    district: $district
    crops: $crops
    naturalFarming: $naturalFarming
  )
}
"""

CSV_COLUMNS = [
    "State",
    "District",
    "Crop",
    "Crop_Variety",
    "Crop_Irrigation",
    "Crop_Season",
    "Crop_Local_Name",
    "Soil_Class",
    "Soil_N_kg_per_ha",
    "Soil_P_kg_per_ha",
    "Soil_K_kg_per_ha",
    "Soil_OC_pct",
    "Category",
    "Option",
    "Fertilizer",
    "Quantity",
    "Unit",
    "N_kg_per_ha",
    "P2O5_kg_per_ha",
    "K2O_kg_per_ha",
    "Data_Flag",
]

# Representative soil test values inside each Soil Health Card rating band.
# Bands (kg/ha): N low <280, medium 280-560, high >560; P low <10, medium 10-25,
# high >25; K low <110, medium 110-280, high >280; OC% low <0.5, medium 0.5-0.75.
SOIL_SCENARIOS = [
    ("Low", {"n": 200, "p": 6, "k": 80, "OC": 0.3}),
    ("Medium", {"n": 400, "p": 17, "k": 190, "OC": 0.6}),
    ("High", {"n": 700, "p": 40, "k": 350, "OC": 1.0}),
]

# Grade of each fertilizer as (N%, P2O5%, K2O%). Straight and complex fertilizers
# sold in India; the portal's recommendations use the first four.
NUTRIENT_CONTENT = {
    "UREA": (46.0, 0.0, 0.0),
    "DAP": (18.0, 46.0, 0.0),
    "MOP": (0.0, 0.0, 60.0),
    "SSP": (0.0, 16.0, 0.0),
    "TSP": (0.0, 46.0, 0.0),
    "MAP": (11.0, 52.0, 0.0),
    "AMMONIUM SULPHATE": (20.6, 0.0, 0.0),
    "CAN": (25.0, 0.0, 0.0),
    "SOP": (0.0, 0.0, 50.0),
    "10:26:26": (10.0, 26.0, 26.0),
    "12:32:16": (12.0, 32.0, 16.0),
    "20:20:0": (20.0, 20.0, 0.0),
    "19:19:19": (19.0, 19.0, 19.0),
}

# Organic entries in the payload, as (json key, label, unit key).
ORGANIC_FIELDS = [
    ("fym", "Farmyard manure (FYM)", "fymUnit"),
    ("compost", "Compost", "compostUnit"),
    ("vermicompost", "Vermicompost", "vermicompostUnit"),
    ("oilCake", "Oil cake", "oilCakeUnit"),
    ("bioFertilizers", "Bio-fertilizers", None),
    ("method", "Application method", None),
]


def parse_crop(record):
    """Split 'वांगे (all variety / Irrigated / Kharif)' into its parts.

    The English name and variety come as their own fields; combinedName adds the
    local-language name and, for most crops, the irrigation regime and season.
    """
    combined = (record.get("combinedName") or "").strip()
    local, irrigation, season = "", "", ""
    variety = (record.get("variety") or "").strip()

    match = re.match(r"^(.*?)\s*\((.*)\)\s*$", combined)
    if match:
        local = match.group(1).strip()
        parts = [part.strip() for part in match.group(2).split("/")]
        if len(parts) >= 3:
            variety, irrigation, season = parts[0], parts[1], parts[2]
        elif len(parts) == 2:
            variety, season = parts[0], parts[1]
        elif parts:
            variety = parts[0]
    elif combined:
        local = combined

    return {
        "id": record.get("id"),
        "name": (record.get("name") or "").strip().title(),
        "variety": variety,
        "irrigation": irrigation,
        "season": season,
        "local": local,
        "combined": combined,
    }


def crop_key(text):
    """Match key for a crop's combinedName.

    The recommendation payload comes back in its own order, not the order the
    crops were asked for, and the natural-farming variant lower-cases the name -
    so responses have to be matched to crops by this key, never by position.
    """
    return re.sub(r"\s+", " ", (text or "")).strip().lower()


def split_crops(text):
    """Split a response's crop field into the crops it covers.

    Crops that share a recommendation are returned as one entry with their names
    comma-joined. A name can itself contain a comma inside its bracket - "ऊस
    (suru purv,khodwa)" - so only commas outside brackets separate crops.
    """
    parts, current, depth = [], [], 0
    for character in text or "":
        if character == "(":
            depth += 1
        elif character == ")":
            depth = max(0, depth - 1)
        if character == "," and depth == 0:
            parts.append("".join(current))
            current = []
        else:
            current.append(character)
    parts.append("".join(current))
    return [part.strip() for part in parts if part.strip()]


# Only an area-based dose can be turned into nutrients per hectare. Roughly a
# third of the portal's recommendations - orchard and plantation crops - are
# quoted per plant or per tree, which cannot be converted without a planting
# density, so those keep their published quantity and get no N/P/K.
HECTARE_UNITS = {
    "KG PER HECTARE": 1.0,
    "KGS PER HECTARE": 1.0,
    "GRAM PER HECTARE": 0.001,
    "GRAMS PER HECTARE": 0.001,
}


def unit_factor(unit):
    """Multiplier to kilograms per hectare, or None if the unit is not area-based."""
    return HECTARE_UNITS.get(re.sub(r"\s+", " ", (unit or "").strip()).upper())


def nutrients(entries):
    """(N, P2O5, K2O) kg/ha for a fertilizer combination.

    Returns (None, unknown) when the combination is not quoted per hectare, so a
    per-plant dose is never silently reported as though it were per hectare.
    """
    totals = [0.0, 0.0, 0.0]
    unknown = []
    for entry in entries or []:
        factor = unit_factor(entry.get("unit"))
        if factor is None:
            return None, unknown
        name = (entry.get("name") or "").strip()
        grade = NUTRIENT_CONTENT.get(name.upper())
        if grade is None:
            unknown.append(name)
            continue
        try:
            quantity = float(str(entry.get("values", "")).strip())
        except ValueError:
            continue
        for index in range(3):
            totals[index] += quantity * factor * grade[index] / 100.0
    return [round(value, 2) for value in totals], unknown


NUTRIENT_LABELS = ("N", "P2O5", "K2O")


def compare_options(one, two):
    """Flags for combination 1 and 2 after cross-checking their nutrient totals.

    The two combinations are meant to be interchangeable, so a difference is a
    defect in the published data, not a choice. Two kinds show up: one option
    supplying none of a nutrient the other supplies - the portal omitted a
    fertilizer row - and small differences from its own rounding when it
    back-computes urea. Only the first misleads anyone.
    """
    missing_one, missing_two = [], []
    for index, label in enumerate(NUTRIENT_LABELS):
        first, second = one[index], two[index]
        if first > 0.5 and second == 0:
            missing_two.append(label)
        elif second > 0.5 and first == 0:
            missing_one.append(label)

    if missing_one or missing_two:
        template = "incomplete: no %s source published"
        return (template % "/".join(missing_one) if missing_one else "",
                template % "/".join(missing_two) if missing_two else "")

    difference = max(abs(a - b) for a, b in zip(one, two))
    scale = max(max(one), max(two), 1.0)
    if difference > max(2.0, 0.05 * scale):
        note = "options differ by %.1f kg/ha" % difference
        return note, note
    return "", ""


# No crop in India is recommended anything approaching this much of a single
# nutrient; the highest real dose, for sugarcane, is around 400 kg N/ha. Values
# above the ceiling are the portal quoting an orchard crop's per-plant figure
# under a per-hectare label, so they are flagged rather than presented as doses.
IMPLAUSIBLE_KG_PER_HA = 1000.0


def option_rows(lead, entries, option, unknown_grades, flag=""):
    """Rows for one fertilizer combination, each carrying the option's N/P/K."""
    npk, unknown = nutrients(entries)
    unknown_grades.update(unknown)
    if npk is None:
        npk = ["", "", ""]
        flag = flag or "dose is per plant/tree; per-hectare nutrients not derivable"
    elif max(npk) > IMPLAUSIBLE_KG_PER_HA:
        note = "implausible per-hectare dose (%.0f kg/ha); likely a per-plant figure" % max(npk)
        flag = "%s; %s" % (flag, note) if flag else note
    rows = []
    for entry in entries or []:
        rows.append(lead + [
            "Inorganic",
            option,
            (entry.get("name") or "").strip(),
            (str(entry.get("values", "")) or "").strip(),
            (entry.get("unit") or "").strip(),
        ] + npk + [flag])
    return rows


def organic_rows(lead, block):
    rows = []
    for key, label, unit_key in ORGANIC_FIELDS:
        value = (str((block or {}).get(key) or "")).strip()
        if not value:
            continue
        unit = (block.get(unit_key) or "").strip() if unit_key else ""
        rows.append(lead + ["Organic", "", label, value, unit, "", "", "", ""])
    return rows


def natural_rows(lead, entries):
    rows = []
    for entry in entries or []:
        component = (entry.get("component") or "").strip()
        recommendation = (entry.get("recommendation") or "").strip()
        if not recommendation:
            continue
        rows.append(lead + ["Natural farming", "", component, recommendation, "", "", "", "", ""])
    return rows


def matched_crops(entry, lookup, district_name, unmatched):
    """Every requested crop a response entry covers."""
    found = []
    for name in split_crops(entry.get("crop")):
        crop = lookup.get(crop_key(name))
        if crop is None:
            unmatched.add("%s / %s" % (district_name, name))
        else:
            found.append(crop)
    return found


def batched(items, size):
    for start in range(0, len(items), size):
        yield items[start:start + size]


def recommendations(client, state_id, district_id, crop_ids, results, natural):
    variables = {
        "state": state_id,
        "results": results,
        "crops": crop_ids,
        "naturalFarming": natural,
    }
    if district_id:
        variables["district"] = district_id
    return client.query(Q_RECOMMENDATIONS, variables).get("getRecommendations") or []


def resolve_state(client, name):
    for state in client.get_states():
        if state.get("_id") and str(state.get("name", "")).strip().upper() == name.strip().upper():
            return state
    available = ", ".join(sorted(str(s.get("name", "")) for s in client.get_states()))
    raise SystemExit("State %r not found.\nAvailable: %s" % (name, available))


def scrape(args):
    client = SoilHealthClient(delay=args.delay, retries=args.retries, verbose=not args.quiet)

    state = resolve_state(client, args.state)
    state_id, state_name = state["_id"], state["name"]
    print("State: %s" % state_name)

    districts = [d for d in client.get_districts(state_id) if d.get("_id")]
    districts.sort(key=lambda d: str(d.get("name", "")).upper())
    if args.district:
        wanted = args.district.strip().upper()
        districts = [d for d in districts if str(d.get("name", "")).strip().upper() == wanted]
        if not districts:
            raise SystemExit("District %r not found in %s." % (args.district, state_name))
    print("  %d districts\n" % len(districts))

    scenarios = SOIL_SCENARIOS
    if args.soil_class:
        wanted = args.soil_class.strip().lower()
        scenarios = [s for s in SOIL_SCENARIOS if s[0].lower() == wanted]
        if not scenarios:
            raise SystemExit("--soil-class must be one of Low, Medium, High.")

    rows = []
    unknown_grades = set()
    mismatches = {}
    no_inorganic = set()
    unmatched = set()

    for index, district in enumerate(districts, 1):
        district_id, district_name = district["_id"], district.get("name", "")
        try:
            catalogue = client.query(
                Q_CROPS_GFR, {"state": state_id, "district": district_id}
            ).get("getCropsWithGFR") or []
        except RuntimeError as exc:
            sys.stderr.write("  ! %s: crop list failed (%s)\n" % (district_name, exc))
            continue

        crops = {}
        for record in catalogue:
            crop = parse_crop(record)
            if crop["id"]:
                crops[crop["id"]] = crop
        crop_ids = list(crops)
        before = len(rows)

        # Inorganic: doses depend on the soil test, so query each fertility level.
        for soil_class, results in scenarios:
            for batch in batched(crop_ids, CROPS_PER_CALL):
                try:
                    payload = recommendations(
                        client, state_id, district_id, batch, results, False
                    )
                except RuntimeError as exc:
                    sys.stderr.write("  ! %s / %s: %s\n" % (district_name, soil_class, exc))
                    continue

                lookup = {crop_key(crops[cid]["combined"]): crops[cid] for cid in batch}
                for entry in payload:
                    for crop in matched_crops(entry, lookup, district_name, unmatched):
                        lead = [
                            state_name, district_name, crop.get("name", ""),
                            crop.get("variety", ""), crop.get("irrigation", ""),
                            crop.get("season", ""), crop.get("local", ""),
                            soil_class, results["n"], results["p"], results["k"], results["OC"],
                        ]
                        first = entry.get("fertilizersdata") or []
                        second = entry.get("fertilizersdatacombTwo") or []
                        if not first and not second:
                            no_inorganic.add("%s / %s" % (district_name, crop.get("name", "")))

                        # The two combinations are interchangeable, so their nutrient
                        # totals must agree. Where they do not, the row is flagged
                        # rather than dropped or silently averaged.
                        flag_one = flag_two = ""
                        if first and second:
                            one, _ = nutrients(first)
                            two, _ = nutrients(second)
                            # Only comparable when both are area-based doses.
                            if one is not None and two is not None:
                                flag_one, flag_two = compare_options(one, two)
                                for flag in (flag_one, flag_two):
                                    if flag:
                                        kind = ("incomplete" if flag.startswith("incomplete")
                                                else "options differ")
                                        mismatches.setdefault(kind, set()).add(
                                            "%s / %s" % (district_name, crop.get("name", ""))
                                        )
                        rows.extend(option_rows(lead, first, "1", unknown_grades, flag_one))
                        rows.extend(option_rows(lead, second, "2", unknown_grades, flag_two))

        # Organic and natural farming do not vary with the soil test.
        for batch in batched(crop_ids, CROPS_PER_CALL):
            for natural in ([False] if args.skip_natural else [False, True]):
                try:
                    payload = recommendations(
                        client, state_id, district_id, batch, scenarios[0][1], natural
                    )
                except RuntimeError as exc:
                    sys.stderr.write("  ! %s: %s\n" % (district_name, exc))
                    continue
                lookup = {crop_key(crops[cid]["combined"]): crops[cid] for cid in batch}
                for entry in payload:
                    for crop in matched_crops(entry, lookup, district_name, unmatched):
                        lead = [
                            state_name, district_name, crop.get("name", ""),
                            crop.get("variety", ""), crop.get("irrigation", ""),
                            crop.get("season", ""), crop.get("local", ""),
                            "", "", "", "", "",
                        ]
                        if natural:
                            rows.extend(natural_rows(lead, entry.get("recommendations")))
                        else:
                            rows.extend(organic_rows(lead, entry.get("organicFertilizer")))

        print("  [%2d/%2d] %-30s %3d crops  %5d rows"
              % (index, len(districts), district_name, len(crops), len(rows) - before))

    if not rows:
        raise SystemExit("No recommendations returned.")

    if not os.path.isdir(args.out_dir):
        os.makedirs(args.out_dir)
    slug = state_name.lower().replace(" ", "_").replace("&", "and")
    out_path = args.out or os.path.join(
        args.out_dir, "%s_fertilizer_recommendations.csv" % slug
    )
    with open(out_path, "w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.writer(handle)
        writer.writerow(CSV_COLUMNS)
        writer.writerows(rows)

    categories = {}
    flags = {}
    for row in rows:
        categories[row[12]] = categories.get(row[12], 0) + 1
        note = row[20]
        if note:
            kind = note.split(";")[0].split("(")[0].strip()
            flags[kind] = flags.get(kind, 0) + 1

    print("\n--- Summary ---")
    print("API calls    : %d" % client.calls)
    print("Rows written : %d  -> %s" % (len(rows), out_path))
    for name, count in sorted(categories.items(), key=lambda item: -item[1]):
        print("  %-18s %6d" % (name, count))
    if flags:
        print("Rows carrying a Data_Flag:")
        for kind, count in sorted(flags.items(), key=lambda item: -item[1]):
            print("  %-58s %6d" % (kind, count))
    if unknown_grades:
        print("Fertilizers with no grade in NUTRIENT_CONTENT (N/P/K left blank): %s"
              % ", ".join(sorted(unknown_grades)))
    if mismatches:
        print("Nutrient cross-check (flagged in Data_Flag):")
        for kind, entries in sorted(mismatches.items()):
            print("  %-14s %3d crop/district pairs: %s"
                  % (kind, len(entries), ", ".join(sorted(entries)[:6])))
    else:
        print("Nutrient cross-check: both fertilizer options agree everywhere")
    if no_inorganic:
        print("No inorganic dose published (%d crop/district pairs), organic only: %s"
              % (len(no_inorganic), ", ".join(sorted(no_inorganic)[:8])))
    if unmatched:
        print("Responses that matched no requested crop (%d): %s"
              % (len(unmatched), ", ".join(sorted(unmatched)[:8])))


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Scrape crop-wise fertilizer recommendations from the Soil Health Card portal.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument("--state", default="MAHARASHTRA", help="state name (default: MAHARASHTRA)")
    parser.add_argument("--district", help="single district, instead of all of them")
    parser.add_argument("--soil-class", help="only Low, Medium or High soil fertility")
    parser.add_argument("--skip-natural", action="store_true",
                        help="skip the natural-farming recommendations")
    parser.add_argument("--out-dir", default="output", help="output directory (default: output)")
    parser.add_argument("--out", help="explicit output path")
    parser.add_argument("--delay", type=float, default=0.2,
                        help="seconds between API calls (default: 0.2)")
    parser.add_argument("--retries", type=int, default=4, help="retry attempts (default: 4)")
    parser.add_argument("--quiet", action="store_true", help="suppress retry chatter")
    return parser.parse_args(argv)


if __name__ == "__main__":
    try:
        scrape(parse_args())
    except KeyboardInterrupt:
        sys.stderr.write("\nInterrupted.\n")
        sys.exit(130)
