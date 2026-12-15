#!/usr/bin/env python3
"""
Soil type scraper for India - district or taluka level.

Source: the ICAR-NBSS&LUP 1:1 million soil map of India, served as WMS by the
BHOOMI geoportal (https://bhoomigeoportal-nbsslup.in). This is the national soil
survey - the map the conventional black / red / alluvial / laterite picture of
India is drawn from.

Produces one row per district (or taluka):

    State, District[, Taluka], Soil_Type, Soil_Type_Share_pct, Soil_Type_Secondary,
    Soil_Order, Soil_Taxonomy, Soil_Texture, Soil_Depth, Soil_Drainage,
    Soil_pH_Class, Soil_Parent_Material, Soil_Points_Sampled, Latitude, Longitude

How it works
------------
The registry of districts and talukas comes from the Soil Health portal, so the
output joins to the nutrient and weather CSVs on the same names. Each place is
geocoded to a centroid (OpenStreetMap Nominatim, cached), a grid of points around
that centroid is queried against the soil map, points that fell into a
neighbouring state are dropped, and the modal soil group wins. The map unit is
USDA Soil Taxonomy; crop_scraper.indian_soil_type() translates it to the Indian
group and is the single definition shared by both scrapers.

Talukas are roughly a tenth the area of a district, so the sampling grid is
tighter at --level taluka (0.06 degrees, about 7 km) than at district level.

Examples
--------
    python3 soil_type_scraper.py --state MAHARASHTRA --level taluka
    python3 soil_type_scraper.py --state MAHARASHTRA
    python3 soil_type_scraper.py --level district        # all India
"""

import argparse
import csv
import os
import sys
from concurrent.futures import ThreadPoolExecutor

from crop_scraper import (
    SOIL_TYPE_COLUMNS,
    NbssClient,
    district_soil_type,
    load_json,
    save_json,
)
from weather_scraper import load_districts, load_talukas, resolve_coordinates

DEFAULT_SPACING = {"district": 0.15, "taluka": 0.06}


def write_csv(path, header, rows):
    directory = os.path.dirname(os.path.abspath(path))
    if directory and not os.path.isdir(directory):
        os.makedirs(directory)
    with open(path, "w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        writer.writerows(rows)


def scrape(args):
    taluka_level = args.level == "taluka"
    spacing = args.spacing if args.spacing else DEFAULT_SPACING[args.level]
    cache_path = args.cache or (
        "output/taluka_coords.json" if taluka_level else "output/district_coords.json"
    )

    print("Loading %s registry ..." % args.level)
    places = load_talukas(args.state) if taluka_level else load_districts(args.state)
    print("  %d %ss total\n" % (len(places), args.level))

    print("Resolving centroids (cached in %s) ..." % cache_path)
    resolved, unresolved = resolve_coordinates(places, cache_path, verbose=not args.quiet)
    print("  %d resolved, %d unresolved\n" % (len(resolved), len(unresolved)))

    results = load_json(args.results_cache)
    client = NbssClient(delay=args.delay)
    todo = [place for place in places
            if "|".join(place) in resolved and "|".join(place) not in results]

    print("Sampling the soil map: %d %ss x %d points at %.2f deg spacing ..."
          % (len(todo), args.level, args.samples, spacing))

    def work(place):
        lat, lon = resolved["|".join(place)]
        return place, district_soil_type(client, lat, lon, args.samples, spacing)

    done = 0
    pool = ThreadPoolExecutor(max_workers=args.workers)
    try:
        for place, values in pool.map(work, todo):
            done += 1
            if values:
                results["|".join(place)] = values
            if not args.quiet:
                print("  [%4d/%4d] %-26s %-22s %s"
                      % (done, len(todo), place[-1], place[1],
                         values[0] if values else "no map unit"))
            if done % 25 == 0:
                save_json(args.results_cache, results)
    finally:
        pool.shutdown()
        save_json(args.results_cache, results)

    lead = ["State", "District", "Taluka"] if taluka_level else ["State", "District"]
    header = lead + SOIL_TYPE_COLUMNS + ["Latitude", "Longitude"]

    rows = []
    missing = []
    for place in places:
        key = "|".join(place)
        values = results.get(key)
        if not values:
            missing.append(key)
            continue
        lat, lon = resolved[key]
        rows.append(list(place) + list(values) + [round(lat, 6), round(lon, 6)])

    slug = args.state.lower().replace(" ", "_").replace("&", "and")
    out_path = args.out or os.path.join(
        args.out_dir, "%s_soil_type_%ss.csv" % (slug, args.level)
    )
    write_csv(out_path, header, rows)

    print("\n--- Summary ---")
    print("Rows written : %d  -> %s" % (len(rows), out_path))
    counts = {}
    for row in rows:
        counts[row[len(lead)]] = counts.get(row[len(lead)], 0) + 1
    for name, count in sorted(counts.items(), key=lambda item: -item[1]):
        print("  %-20s %4d" % (name, count))
    if unresolved:
        print("No centroid (%d): %s" % (len(unresolved), ", ".join(sorted(unresolved)[:20])))
    if missing:
        print("No soil map unit (%d): %s" % (len(missing), ", ".join(sorted(missing)[:20])))


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Scrape district- or taluka-level soil types from the NBSS&LUP soil map.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument("--state", default="all", help="state name, or 'all' (default: all)")
    parser.add_argument("--level", default="district", choices=["district", "taluka"],
                        help="one row per district, or per taluka/block (default: district)")
    parser.add_argument("--samples", type=int, default=9,
                        help="points sampled per place, squared into a grid (default: 9)")
    parser.add_argument("--spacing", type=float, default=0.0,
                        help="degrees between sampled points (default: 0.15 district, 0.06 taluka)")
    parser.add_argument("--workers", type=int, default=4,
                        help="places sampled in parallel (default: 4)")
    parser.add_argument("--delay", type=float, default=0.0,
                        help="seconds between soil map requests (default: 0.0)")
    parser.add_argument("--out-dir", default="output", help="output directory (default: output)")
    parser.add_argument("--out", help="explicit output path")
    parser.add_argument("--cache", default="",
                        help="centroid cache (default: output/<level>_coords.json)")
    parser.add_argument("--results-cache", default="output/taluka_soil_types.json",
                        help="sampled soil types cache (default: output/taluka_soil_types.json)")
    parser.add_argument("--quiet", action="store_true", help="suppress per-place progress lines")
    return parser.parse_args(argv)


if __name__ == "__main__":
    try:
        scrape(parse_args())
    except KeyboardInterrupt:
        sys.stderr.write("\nInterrupted.\n")
        sys.exit(130)
