#!/usr/bin/env python3
"""
District-level crop statistics scraper for India.

Source: Directorate of Economics & Statistics (DES), Ministry of Agriculture &
Farmers Welfare - https://data.desagri.gov.in/website/crops-apy-report-web
This is the official Area / Production / Yield (APY) reporting portal.

Produces one tidy row per (state, district, year, crop, season):

    State, District, Year, Crop, Season, Area, Production, Yield

Units follow the portal: Area in hectares, Production in tonnes, Yield in
tonnes/hectare. Cotton and jute production are conventionally reported in bales
(170 kg and 180 kg respectively) - see README.

Soil type
---------
Every row also carries the district's soil type - black (regur), red, alluvial,
laterite and so on - read from the ICAR-NBSS&LUP 1:1 million soil map of India
served by the BHOOMI geoportal (https://bhoomigeoportal-nbsslup.in). The map is
polygons of USDA Soil Taxonomy units with parent material, texture, depth,
drainage and pH class attached; the district's dominant unit is found by
sampling a grid of points inside the district and taking the modal class, and
the taxonomy is translated to the conventional Indian soil group (see
INDIAN_SOIL_TYPES). Both the derived group and the raw NBSS attributes are
written, so the translation can be audited or redone.

Soil nutrients (optional, --with-nutrients)
-------------------------------------------
Adds the district's Soil Health Card test results (N, P, K, OC, pH, EC and the
micro nutrients) from the nutrient dashboard, the same source as scraper.py.

Both soil blocks are district-level, so their values repeat across every crop
row of a district and describe the district rather than the individual crop.

Year coverage
-------------
The portal offers 1997-98 through 2022-23 only. District-level crop statistics are
compiled by state statistics offices and published with a multi-year lag, so there
is NO district-level data for 2023-24 or later. For recent years only all-India and
state-level Advance Estimates exist, without a district breakdown.

Examples
--------
    python3 crop_scraper.py                                # all India, 2022-23 + soil
    python3 crop_scraper.py --state MAHARASHTRA
    python3 crop_scraper.py --start-year 2018 --end-year 2022
    python3 crop_scraper.py --enrich output/india_crops_apy_2025-26.csv
"""

import argparse
import csv
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser

import requests
import urllib3

from scraper import MACRO_PARAMS, MICRO_PARAMS, SCHEMES, SoilHealthClient, percentages

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

BASE = "https://data.desagri.gov.in"
REPORT_PAGE = BASE + "/website/crops-apy-report-web"
REPORT_API = BASE + "/report/crop/horizontal_crop_vertical_year"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    ),
    "Referer": REPORT_PAGE,
    "X-Requested-With": "XMLHttpRequest",
}

CSV_COLUMNS = [
    "State",
    "District",
    "Year",
    "Crop",
    "Season",
    "Area",
    "Production",
    "Yield",
    "Area_unit",
    "Production_unit",
    "Yield_unit",
]

# Number of leading descriptive columns in the report table.
LEAD_COLUMNS = 3
METRICS = ["Area", "Production", "Yield"]


# ---------------------------------------------------------------------------
# Soil type - ICAR-NBSS&LUP 1:1M soil map (BHOOMI geoportal)
# ---------------------------------------------------------------------------

NBSS_WMS = "https://bhoomigeoportal-nbsslup.in/geoserver/wms"
NBSS_LAYER = "nbss_geoserver:1_1M_Soil"
NBSS_HEADERS = {
    "User-Agent": HEADERS["User-Agent"],
    "Referer": "https://bhoomigeoportal-nbsslup.in/",
}

# The layer's published style draws polygon outlines only, and GetFeatureInfo
# hit-tests what the style actually paints - so a point inside a polygon returns
# nothing unless we override the style with a filled one.
NBSS_FILL_SLD = (
    "<StyledLayerDescriptor version='1.0.0' xmlns='http://www.opengis.net/sld'>"
    "<NamedLayer><Name>%s</Name><UserStyle><FeatureTypeStyle><Rule>"
    "<PolygonSymbolizer><Fill><CssParameter name='fill'>#808080</CssParameter></Fill>"
    "</PolygonSymbolizer></Rule></FeatureTypeStyle></UserStyle></NamedLayer>"
    "</StyledLayerDescriptor>"
) % NBSS_LAYER

SOIL_TYPE_COLUMNS = [
    "Soil_Type",
    "Soil_Type_Share_pct",
    "Soil_Type_Secondary",
    "Soil_Order",
    "Soil_Taxonomy",
    "Soil_Texture",
    "Soil_Depth",
    "Soil_Drainage",
    "Soil_pH_Class",
    "Soil_Parent_Material",
    "Soil_Points_Sampled",
]

# The conventional Indian soil groups this scraper reports.
INDIAN_SOIL_TYPES = [
    "Black (Regur)",
    "Red & Yellow",
    "Alluvial",
    "Laterite",
    "Arid / Desert",
    "Mountain / Forest",
    "Saline / Alkaline",
    "Peaty / Marshy",
    "Other",
]

# USDA Soil Taxonomy encodes the order in the great group's ending.
USDA_ORDER_SUFFIXES = [
    ("erts", "Vertisols"),
    ("ists", "Histosols"),
    ("ands", "Andisols"),
    ("ods", "Spodosols"),
    ("alfs", "Alfisols"),
    ("ults", "Ultisols"),
    ("olls", "Mollisols"),
    ("epts", "Inceptisols"),
    ("ents", "Entisols"),
    ("ids", "Aridisols"),
    ("els", "Gelisols"),
    ("ox", "Oxisols"),
]

# Parent material -> Indian group, for the plateau soils that USDA lumps into
# Inceptisols/Entisols. Basalt weathers to the black cotton soils; the gneissic
# and granitic complexes to the red soils.
BLACK_PARENTS = ("BASALT", "TRAP", "DOLERITE", "DECCAN")
RED_PARENTS = (
    "GNEISS", "GRANITE", "SCHIST", "CHARNOCKITE", "KHONDALITE", "QUARTZITE",
    "MIGMATITE", "PHYLLITE", "SANDSTONE", "SHALE", "SLATE", "LIMESTONE",
)


def usda_order(taxonomy):
    """'Typic Haplusterts' -> 'Vertisols'."""
    words = (taxonomy or "").strip().split()
    if not words:
        return ""
    great_group = words[-1].lower()
    for suffix, order in USDA_ORDER_SUFFIXES:
        if great_group.endswith(suffix):
            return order
    return ""


# Map units that are not soils. These fill every attribute with their own name
# ("Rock outcrops" appears as the salinity class too), so they have to be caught
# before anything else is read.
NON_SOIL_UNITS = ("ROCK OUTCROP", "ROCKY", "GLACIER", "GLACIAL DRIFT", "SNOW",
                  "WATERBOD", "WATER BOD", "HABITATION", "RIVER", "MARSH LAND")

# Salinity/sodicity strong enough to define the soil group rather than merely
# note a tendency; the map also uses "Slight", which most districts would trip.
SALINE_CLASSES = ("MODERATE", "STRONG", "SEVERE", "VERY STRONG", "EXTREME")


def non_soil_unit(taxonomy):
    upper = (taxonomy or "").upper()
    return any(marker in upper for marker in NON_SOIL_UNITS)


def indian_soil_type(properties):
    """Translate one NBSS map unit into a conventional Indian soil group.

    The map is USDA Soil Taxonomy; the groups people actually name crops against
    (black, red, alluvial, laterite) are a different, older classification. The
    cascade below is the standard correspondence, most diagnostic test first, and
    falls back to parent material for the plateau soils that taxonomy alone does
    not separate. Returns "" for map units that are not soil at all.
    """
    taxonomy = (properties.get("TAXONOMY_I") or "").strip()
    if non_soil_unit(taxonomy):
        # Rock, ice and water carry an associated soil in Taxa_SD; use it when
        # there is one, otherwise this point describes no soil.
        taxonomy = (properties.get("Taxa_SD") or "").strip()
        if not taxonomy or non_soil_unit(taxonomy):
            return ""
        properties = dict(properties, TAXONOMY_I=taxonomy)

    order = usda_order(taxonomy)
    upper = taxonomy.upper()
    parent = (properties.get("Pamat_D_T") or "").upper()
    temperature = (properties.get("Temp_D_T") or "").upper()
    mineralogy = (properties.get("Minrl_D_T") or "").upper()
    salinity = (properties.get("Salin_D_T") or "").upper()
    sodicity = (properties.get("Sodi_D_T") or "").upper()

    def saline(value):
        return any(level in value for level in SALINE_CLASSES)

    if order == "Histosols" or "HISTIC" in upper:
        return "Peaty / Marshy"
    if saline(salinity) or saline(sodicity) or "NATR" in upper or "SALID" in upper \
            or "HALAQU" in upper:
        return "Saline / Alkaline"
    if order == "Vertisols" or "VERTIC" in upper:
        return "Black (Regur)"
    # Laterites are the leached, kaolinitic soils of the wet tropics - Ultisols
    # and Oxisols in USDA terms. Alfisols, which are less weathered, stay red.
    if (order in ("Ultisols", "Oxisols") or "LATERIT" in parent or "PLINTH" in upper
            or any(clay in mineralogy for clay in ("KAOLIN", "GIBBSIT", "OXIDIC", "FERRUGIN"))):
        return "Laterite"
    if order == "Aridisols" or "TORRI" in upper or "AEOLIAN" in parent or "DUNE" in parent:
        return "Arid / Desert"
    # Cryic/frigid/mesic soil temperature regimes, cryic great groups and glacial
    # parent material occur only in the Himalaya and the high hills; steep slopes
    # carry the shallow forest soils of the hill ranges everywhere else.
    slope = (properties.get("Slope_D_T") or "").upper()
    if temperature.startswith(("CRYIC", "FRIGID", "MESIC", "ISOMESIC")) \
            or "CRY" in upper or "GLACIAL" in parent or "MORAINE" in parent \
            or ("STEEP" in slope and order in ("Entisols", "Inceptisols")):
        return "Mountain / Forest"
    if "ALLUVI" in parent or "FLUV" in upper or "AQUENT" in upper:
        return "Alluvial"
    if order == "Alfisols" or "RHOD" in upper or "KANDI" in upper or "KANHAPL" in upper:
        return "Red & Yellow"
    if any(rock in parent for rock in BLACK_PARENTS):
        return "Black (Regur)"
    if any(rock in parent for rock in RED_PARENTS):
        return "Red & Yellow"
    if "COASTAL" in parent or "MARINE" in parent or "SAND" in parent:
        return "Alluvial"
    if order == "Mollisols":
        return "Mountain / Forest"
    if order in ("Inceptisols", "Entisols"):
        return "Red & Yellow"
    return "Other"


class NbssClient(object):
    """Point queries against the NBSS&LUP soil map via WMS GetFeatureInfo."""

    def __init__(self, timeout=90, retries=3, delay=0.0):
        self.session = requests.Session()
        self.session.headers.update(NBSS_HEADERS)
        self.timeout = timeout
        self.retries = retries
        self.delay = delay

    def query_point(self, lat, lon, half=0.4, size=161):
        """Attributes of the map unit under (lat, lon), or None outside the map.

        The query is a 1-pixel hit test at the centre of a small map window; the
        window has to stay coarse enough for the layer to render, which is why it
        spans a fraction of a degree rather than metres.
        """
        params = {
            "service": "WMS",
            "version": "1.1.1",
            "request": "GetFeatureInfo",
            "layers": NBSS_LAYER,
            "query_layers": NBSS_LAYER,
            "bbox": "%f,%f,%f,%f" % (lon - half, lat - half, lon + half, lat + half),
            "width": str(size),
            "height": str(size),
            "srs": "EPSG:4326",
            "format": "image/png",
            "info_format": "application/json",
            "x": str(size // 2),
            "y": str(size // 2),
            "feature_count": "1",
            "SLD_BODY": NBSS_FILL_SLD,
        }
        for attempt in range(1, self.retries + 1):
            try:
                response = self.session.get(NBSS_WMS, params=params, timeout=self.timeout)
                response.raise_for_status()
                features = response.json().get("features") or []
                if self.delay:
                    time.sleep(self.delay)
                return features[0].get("properties") if features else None
            except Exception:  # noqa: BLE001 - retry transient failures, then give up
                if attempt == self.retries:
                    return None
                time.sleep(2 ** attempt)


def resolved_unit(properties):
    """Swap a rock/ice/water unit for the soil the map associates with it."""
    if not non_soil_unit(properties.get("TAXONOMY_I")):
        return properties
    associated = (properties.get("Taxa_SD") or "").strip()
    if not associated or non_soil_unit(associated):
        return properties
    # The associated soil's own descriptors live in the _SDT columns.
    swapped = dict(properties, TAXONOMY_I=associated)
    for target, source in (("Dept_D_T", "Depth_SDT"), ("Drain_D_T", "Drain_SDT"),
                           ("Partsize_D", "Psize_SDT"), ("Slope_D_T", "Slope_SDT"),
                           ("Salin_D_T", "Sali_SDT"), ("Sodi_D_T", "Sodi_SDT")):
        value = (properties.get(source) or "").strip()
        swapped[target] = value if value else "NA"
    for field in ("Pamat_D_T", "pH_D_T", "Temp_D_T", "Minrl_D_T"):
        if non_soil_unit(properties.get(field)):
            swapped[field] = "NA"
    return swapped


def sample_points(lat, lon, count, spacing):
    """A square grid of `count` points centred on (lat, lon), centre first."""
    side = int(round(count ** 0.5)) or 1
    offsets = [0.0] if side == 1 else [
        spacing * (index - (side - 1) / 2.0) for index in range(side)
    ]
    points = [(lat + dy, lon + dx) for dy in offsets for dx in offsets]
    points.sort(key=lambda point: (point[0] - lat) ** 2 + (point[1] - lon) ** 2)
    return points


def district_soil_type(client, lat, lon, samples=9, spacing=0.15):
    """Aggregate the sampled points of one district into the soil type columns."""
    hits = []
    home_state = None
    for point_lat, point_lon in sample_points(lat, lon, samples, spacing):
        properties = client.query_point(point_lat, point_lon)
        if not properties:
            continue
        properties = resolved_unit(properties)
        state = normalise(properties.get("STATE"))
        if home_state is None:
            # The centre point defines the district's state; outlying grid points
            # that landed in a neighbour are dropped. Taken from the map itself
            # rather than the crop file, so pre-2014 state names still line up.
            home_state = state
        elif state and state != home_state:
            continue
        hits.append(properties)

    if not hits:
        return None

    types = [indian_soil_type(properties) for properties in hits]
    if not any(types):
        # Every sample landed on rock, ice or water - true of the high Himalayan
        # districts, where that is itself the answer.
        units = " ".join((p.get("TAXONOMY_I") or "").upper() for p in hits)
        blank = [""] * (len(SOIL_TYPE_COLUMNS) - 2)
        rocky = any(marker in units for marker in ("ROCK", "GLACIER", "SNOW"))
        return ["Mountain / Forest" if rocky else "Other", 100.0] + blank[:-1] + [len(hits)]

    # Points that are not soil do not get a vote in what the district's soil is.
    hits = [properties for properties, name in zip(hits, types) if name]
    types = [name for name in types if name]
    ranked = sorted(
        set(types), key=lambda name: (-types.count(name), INDIAN_SOIL_TYPES.index(name)
                                      if name in INDIAN_SOIL_TYPES else 99)
    )
    dominant = ranked[0]
    secondary = ranked[1] if len(ranked) > 1 else ""
    share = round(100.0 * types.count(dominant) / len(types), 1)

    # Describe the dominant type with its own most common map unit, not with a
    # unit belonging to some other type that happens to sit under the centroid.
    members = [properties for properties, name in zip(hits, types) if name == dominant]

    def modal(field):
        values = [(properties.get(field) or "").strip() for properties in members]
        values = [value for value in values if value and value.upper() != "NA"]
        return max(set(values), key=values.count) if values else ""

    taxonomy = modal("TAXONOMY_I")
    return [
        dominant,
        share,
        secondary,
        usda_order(taxonomy),
        taxonomy,
        modal("Partsize_D"),
        modal("Dept_D_T"),
        modal("Drain_D_T"),
        modal("pH_D_T"),
        modal("Pamat_D_T"),
        len(hits),
    ]


def load_json(path):
    if not os.path.isfile(path):
        return {}
    with open(path, encoding="utf-8") as handle:
        try:
            return json.load(handle)
        except ValueError:
            return {}


def save_json(path, payload):
    directory = os.path.dirname(os.path.abspath(path))
    if directory and not os.path.isdir(directory):
        os.makedirs(directory)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=1, ensure_ascii=False, sort_keys=True)


def district_centroids(coords_path):
    """{(state_key, district_key): (lat, lon)} from the geocode cache."""
    index = {}
    for key, point in load_json(coords_path).items():
        if "|" not in key or not point:
            continue
        state, district = key.split("|", 1)
        index[soil_key(state, district)] = (float(point[0]), float(point[1]))
    return index


def build_soil_type_index(pairs, args, quiet=False):
    """{(state_key, district_key): [soil type values]} for the given districts.

    Results are cached on disk: the map is static, so a re-run costs nothing and
    an interrupted run resumes.
    """
    centroids = district_centroids(args.coords)
    cache = load_json(args.soil_type_cache)
    client = NbssClient(delay=args.soil_type_delay)

    todo = [pair for pair in pairs if "%s|%s" % pair not in cache]
    missing_coords = [pair for pair in todo if soil_key(*pair) not in centroids]
    if missing_coords:
        geocode_missing(missing_coords, centroids, args.coords, quiet)

    todo = [pair for pair in todo if soil_key(*pair) in centroids]
    if todo and not quiet:
        print("  sampling %d districts x %d points ..." % (len(todo), args.soil_type_samples))

    def work(pair):
        lat, lon = centroids[soil_key(*pair)]
        return pair, district_soil_type(
            client, lat, lon, args.soil_type_samples, args.soil_type_spacing
        )

    done = 0
    pool = ThreadPoolExecutor(max_workers=args.soil_type_workers)
    try:
        for pair, values in pool.map(work, todo):
            done += 1
            if values:
                cache["%s|%s" % pair] = values
            if not quiet:
                print("  [%4d/%4d] %-30s %-16s %s"
                      % (done, len(todo), pair[1], pair[0][:16],
                         values[0] if values else "no map unit"))
            if done % 25 == 0:
                save_json(args.soil_type_cache, cache)
    finally:
        pool.shutdown()
        save_json(args.soil_type_cache, cache)

    index = {}
    for key, values in cache.items():
        if "|" in key:
            state, district = key.split("|", 1)
            index[soil_key(state, district)] = values
    return index


def geocode_missing(pairs, centroids, coords_path, quiet=False):
    """Fill in centroids the weather scraper's cache does not have."""
    from weather_scraper import geocode  # imported lazily; only needed for gaps

    cache = load_json(coords_path)
    session = requests.Session()
    for state, district in pairs:
        point = geocode(session, state, district)
        if not point:
            sys.stderr.write("  ! no centroid for %s / %s\n" % (state, district))
            continue
        cache["%s|%s" % (state, district)] = list(point)
        centroids[soil_key(state, district)] = point
        if not quiet:
            print("  geocoded %s / %s -> %.4f,%.4f" % (state, district, point[0], point[1]))
    save_json(coords_path, cache)


# ---------------------------------------------------------------------------
# Soil nutrients - Soil Health Card dashboard (optional)
# ---------------------------------------------------------------------------

NUTRIENT_LEAD_COLUMNS = ["Soil_Cycle", "Soil_Scheme", "Soil_District"]

# DES and the Soil Health dashboard disagree on many district names: DES still
# uses the pre-rename spellings (Mysore, Gurgaon, Allahabad) while the soil
# dashboard uses the current ones. Keyed by normalised (state, district).
STATE_ALIASES = {
    "ANDAMANANDNICOBARISLANDS": "ANDAMANANDNICOBAR",
    "THEDADRAANDNAGARHAVELIANDDAMANANDDIU": "DADRAANDNAGARHAVELIANDDAMANANDDIU",
    "DADRAANDNAGARHAVELI": "DADRAANDNAGARHAVELIANDDAMANANDDIU",
    "ORISSA": "ODISHA",
    "PONDICHERRY": "PUDUCHERRY",
    "UTTARANCHAL": "UTTARAKHAND",
}

DISTRICT_ALIASES = {
    "ANDHRAPRADESH": {"KADAPA": "YSR"},
    "GUJARAT": {"ARAVALLI": "ARVALLI"},
    "HARYANA": {"GURGAON": "GURUGRAM", "MEWAT": "NUH"},
    "JAMMUANDKASHMIR": {"BADGAM": "BUDGAM", "RAJAURI": "RAJOURI"},
    "KARNATAKA": {
        "BAGALKOT": "BAGALKOTE",
        "BANGALORERURAL": "BENGALURURURAL",
        "BANGALOREURBAN": "BENGALURUURBAN",
        "BELGAUM": "BELAGAVI",
        "BELLARY": "BALLARI",
        "BIJAPUR": "VIJAYAPURA",
        "CHAMARAJANAGAR": "CHAMARAJANAGARA",
        "CHIKBALLAPUR": "CHIKKABALLAPURA",
        "CHIKMAGALUR": "CHIKKAMAGALURU",
        "DAKSHINKANNAD": "DAKSHINAKANNADA",
        "GULBARGA": "KALABURAGI",
        "MYSORE": "MYSURU",
        "SHIMOGA": "SHIVAMOGGA",
        "TUMKUR": "TUMAKURU",
        "UTTARKANNAD": "UTTARAKANNADA",
    },
    "MADHYAPRADESH": {
        "HOSHANGABAD": "NARMADAPURAM",
        "KHANDWA": "KHANDWAEASTNIMAR",
        "KHARGONE": "KHARGONWESTNIMAR",
    },
    "NAGALAND": {"NUILAND": "NIULAND"},
    "PUNJAB": {
        "FIROZEPUR": "FEROZEPUR",
        "MUKTSAR": "SRIMUKTSARSAHIB",
        "NAWANSHAHR": "SHAHIDBHAGATSINGHNAGAR",
    },
    "SIKKIM": {"GEYZING": "GYALSHING"},
    "TAMILNADU": {"THENKASI": "TENKASI", "THOOTHUKUDI": "TUTICORIN"},
    "TELANGANA": {
        "BHADRADRI": "BHADRADRIKOTHAGUDEM",
        "JAYASHANKAR": "JAYASHANKARBHUPALAPALLY",
        "JOGULAMBA": "JOGULAMBAGADWAL",
        "KOMARAMBHEEMASIFABAD": "KUMURAMBHEEMASIFABAD",
        "MAHBUBNAGAR": "MAHABUBNAGAR",
        "MEDCHAL": "MEDCHALMALKAJGIRI",
        "NARAYANAPET": "NARAYANPET",
        "RAJANNA": "RAJANNASIRCILLA",
        "RANGAREDDI": "RANGAREDDY",
        # Warangal Urban was renamed Hanumakonda when the district was split.
        "WARANGALURBAN": "HANUMAKONDA",
        "YADADRI": "YADADRIBHUVANAGIRI",
    },
    "UTTARPRADESH": {
        "ALLAHABAD": "PRAYAGRAJ",
        "FAIZABAD": "AYODHYA",
        "SANTRAVIDASNAGAR": "BHADOHI",
    },
}


def normalise(name):
    """Case/punctuation-insensitive key: 'Dakshin kannad' -> 'DAKSHINKANNAD'."""
    text = (name or "").upper().replace("&", " AND ")
    text = re.sub(r"[^A-Z0-9]+", " ", text).strip()
    return text.replace(" ", "")


def soil_key(state, district):
    """Normalised (state, district) lookup key, with renames applied."""
    state_key = normalise(state)
    state_key = STATE_ALIASES.get(state_key, state_key)
    district_key = normalise(district)
    district_key = DISTRICT_ALIASES.get(state_key, {}).get(district_key, district_key)
    return state_key, district_key


def nutrient_params(macro_only=False):
    return list(MACRO_PARAMS) if macro_only else list(MACRO_PARAMS) + list(MICRO_PARAMS)


def nutrient_columns(params):
    columns = list(NUTRIENT_LEAD_COLUMNS)
    for _key, label, categories in params:
        for category in categories:
            columns.append("Soil_%s_%s_pct" % (label, category))
        columns.append("Soil_%s_Samples" % label)
    return columns


def blank_nutrient_row(params):
    return [""] * len(nutrient_columns(params))


def build_nutrient_index(cycle, scheme_key, params, delay=0.4, quiet=False):
    """{(state_key, district_key): [soil values]} for every district with data."""
    scheme_id, scheme_name = SCHEMES[scheme_key]
    client = SoilHealthClient(delay=delay, verbose=not quiet)

    index = {}
    for state in client.get_states():
        if not state.get("_id"):
            continue
        state_name = state.get("name", "")
        try:
            records = client.get_nutrient_rows(cycle, state["_id"], scheme_id=scheme_id)
        except RuntimeError as exc:
            sys.stderr.write("  ! soil: %s failed (%s)\n" % (state_name, exc))
            continue

        for record in records:
            district = (record.get("district") or {}).get("name", "")
            if not district:
                continue
            results = record.get("results") or {}
            values = [record.get("cycle", cycle), scheme_name, district]
            for key, _label, categories in params:
                percent, total, _counts = percentages(results.get(key), categories)
                values.extend(percent[category] for category in categories)
                values.append(total)
            index[soil_key(state_name, district)] = values

        if not quiet:
            print("  soil  %-34s %3d districts" % (state_name, len(records)))
    return index


# ---------------------------------------------------------------------------
# HTML table -> grid
# ---------------------------------------------------------------------------


class TableGrid(HTMLParser):
    """Parse the first <table> into a rectangular grid, honouring col/rowspan.

    The DES report uses rowspan to avoid repeating the state and district names,
    and a three-deep header (crop / season / metric), so a naive cell-per-row read
    misaligns the columns.
    """

    def __init__(self):
        HTMLParser.__init__(self)
        self.grid = []
        self._in_table = False
        self._depth = 0
        self._row = None
        self._cell = None
        self._pending = {}  # column index -> (text, rows_remaining)
        self._done = False

    # -- helpers -----------------------------------------------------------

    def _place_carryover(self):
        """Fill forward from the current write position with cells spanning down."""
        while len(self._row) in self._pending:
            column = len(self._row)
            text, remaining = self._pending[column]
            self._row.append(text)
            if remaining <= 1:
                del self._pending[column]
            else:
                self._pending[column] = (text, remaining - 1)

    # -- parser hooks ------------------------------------------------------

    def handle_starttag(self, tag, attrs):
        if self._done:
            return
        attributes = dict(attrs)
        if tag == "table":
            self._depth += 1
            if self._depth == 1:
                self._in_table = True
        elif tag == "tr" and self._in_table:
            self._row = []
            self._place_carryover()
        elif tag in ("td", "th") and self._in_table and self._row is not None:
            self._cell = {
                "text": [],
                "colspan": int(attributes.get("colspan") or 1),
                "rowspan": int(attributes.get("rowspan") or 1),
            }

    def handle_data(self, data):
        if self._cell is not None:
            self._cell["text"].append(data)

    def handle_endtag(self, tag):
        if self._done:
            return
        if tag in ("td", "th") and self._cell is not None:
            text = re.sub(r"\s+", " ", "".join(self._cell["text"])).strip()
            for _ in range(self._cell["colspan"]):
                index = len(self._row)
                self._row.append(text)
                if self._cell["rowspan"] > 1:
                    self._pending[index] = (text, self._cell["rowspan"] - 1)
            self._cell = None
            # A cell may have been followed by carried-over spans.
            self._place_carryover()
        elif tag == "tr" and self._row is not None:
            self.grid.append(self._row)
            self._row = None
        elif tag == "table":
            self._depth -= 1
            if self._depth == 0 and self._in_table:
                self._in_table = False
                self._done = True


def parse_report(html):
    """Turn one report response into tidy rows."""
    html = re.sub(r"<!--.*?-->", "", html, flags=re.S)
    parser = TableGrid()
    parser.feed(html)
    grid = [row for row in parser.grid if row]

    if len(grid) < 4:
        return []

    crops, seasons, metrics = grid[0], grid[1], grid[2]
    body = grid[3:]

    # Map each data column to (crop, season, metric, unit). Headers look like
    # "Area (Hectare)" / "Production (Tonnes)"; cotton and jute use "(Bales)",
    # so the unit is read per column rather than assumed.
    columns = []
    for index in range(LEAD_COLUMNS, len(crops)):
        crop = crops[index]
        season = seasons[index] if index < len(seasons) else ""
        header = metrics[index] if index < len(metrics) else ""
        match = re.match(r"\s*(Area|Production|Yield)\s*(?:\(([^)]*)\))?", header, re.I)
        if not crop or not match:
            continue
        metric = match.group(1).title()
        unit = (match.group(2) or "").strip()
        columns.append((index, crop, season, metric, unit))

    rows = []
    for line in body:
        if len(line) <= LEAD_COLUMNS:
            continue
        state = strip_index(line[0])
        district = strip_index(line[1])
        year = line[2].replace(" ", "")
        if not state or not district:
            continue

        # Collect the three metrics for each (crop, season) pair.
        bucket = {}
        for index, crop, season, metric, unit in columns:
            if index >= len(line):
                continue
            entry = bucket.setdefault((crop, season), {})
            entry[metric] = clean_number(line[index])
            entry[metric + "_unit"] = unit

        for (crop, season), values in sorted(bucket.items()):
            area = values.get("Area", "")
            production = values.get("Production", "")
            yield_ = values.get("Yield", "")
            if area == "" and production == "" and yield_ == "":
                continue  # crop not grown in this district that season
            rows.append(
                [
                    state,
                    district,
                    year,
                    crop,
                    season,
                    area,
                    production,
                    yield_,
                    values.get("Area_unit", ""),
                    values.get("Production_unit", ""),
                    values.get("Yield_unit", ""),
                ]
            )
    return rows


def strip_index(text):
    """'1. Maharashtra' -> 'Maharashtra'."""
    return re.sub(r"^\s*\d+\.\s*", "", (text or "")).strip()


def clean_number(text):
    text = (text or "").strip().replace(",", "")
    if text in ("", "-", "NA", "N.A.", "NULL"):
        return ""
    try:
        return float(text)
    except ValueError:
        return ""


# ---------------------------------------------------------------------------
# Client
# ---------------------------------------------------------------------------


class DesClient(object):
    def __init__(self, timeout=240, retries=4, delay=1.0):
        self.session = requests.Session()
        self.session.headers.update(HEADERS)
        # The portal serves an incomplete TLS chain; requests cannot verify it.
        self.session.verify = False
        self.timeout = timeout
        self.retries = retries
        self.delay = delay
        self.token = None
        self.states = []

    def bootstrap(self):
        response = self.session.get(REPORT_PAGE, timeout=self.timeout)
        response.raise_for_status()
        html = response.text

        match = re.search(r'name="_token"\s+value="([^"]+)"', html) or re.search(
            r'rltoken\s*=\s*[\'"]([^\'"]+)', html
        )
        if not match:
            raise SystemExit("Could not find the CSRF token on the DES report page.")
        self.token = match.group(1)

        block = re.search(r'id="fltrstates".*?</select>', html, re.S)
        if not block:
            raise SystemExit("Could not find the state list on the DES report page.")
        options = re.findall(r'<option value="(\d+)"[^>]*>([^<]*)</option>', block.group(0))
        self.states = [(code, name.strip()) for code, name in options if name.strip()]

        years = re.search(r'id="fltrstartyear".*?</select>', html, re.S)
        self.years = []
        if years:
            self.years = [
                code
                for code, _label in re.findall(
                    r'<option value="(\d+)"[^>]*>([^<]*)</option>', years.group(0)
                )
            ]
        return self.states

    def fetch_state(self, state_code, start_year, end_year):
        payload = [
            ("reportformat", "horizontal_crop_vertical_year"),
            ("fltrstates[]", str(state_code)),
            ("fltrcrops[]", ""),
            ("fltrseason[]", ""),
            ("fltrstartyear", str(start_year)),
            ("fltrendyear", str(end_year)),
            ("fltrrptformat", "scrview"),
            ("_token", self.token),
        ]
        last_error = None
        for attempt in range(1, self.retries + 1):
            try:
                response = self.session.post(REPORT_API, data=payload, timeout=self.timeout)
                if response.status_code >= 500:
                    raise requests.HTTPError("HTTP %s" % response.status_code)
                response.raise_for_status()
                if "<table" not in response.text.lower():
                    return []  # no data for this state/year
                time.sleep(self.delay)
                return parse_report(response.text)
            except Exception as exc:  # noqa: BLE001 - retry transient failures
                last_error = exc
                if attempt == self.retries:
                    break
                time.sleep(2 ** attempt)
        raise RuntimeError("request failed after %d attempts: %s" % (self.retries, last_error))


# ---------------------------------------------------------------------------
# Orchestration
# ---------------------------------------------------------------------------


def scrape(args):
    client = DesClient(delay=args.delay, retries=args.retries)
    print("Loading DES report page ...")
    states = client.bootstrap()
    print("  %d states/UTs listed; portal years %s-%s"
          % (len(states), min(client.years or ["?"]), max(client.years or ["?"])))

    if client.years:
        newest = max(int(y) for y in client.years)
        if int(args.end_year) > newest:
            raise SystemExit(
                "The portal's latest district-level year is %d-%02d. "
                "There is no district-level crop data for later years."
                % (newest, (newest + 1) % 100)
            )

    if args.state.strip().lower() not in ("all", "india"):
        wanted = args.state.strip().upper()
        states = [(c, n) for c, n in states if n.strip().upper() == wanted]
        if not states:
            raise SystemExit("State %r not found. Use 'all' for the whole country." % args.state)

    if not os.path.isdir(args.out_dir):
        os.makedirs(args.out_dir)

    slug = "india" if args.state.strip().lower() in ("all", "india") else args.state.lower().replace(" ", "_")
    label = ("%s-%s" % (args.start_year, str(int(args.end_year) + 1)[-2:])
             if args.start_year == args.end_year
             else "%s_to_%s" % (args.start_year, args.end_year))
    out_path = os.path.join(args.out_dir, "%s_crops_apy_%s.csv" % (slug, label))

    blocks = prepare_blocks(args)

    total = 0
    empty = []
    failed = []

    with open(out_path, "w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.writer(handle)
        writer.writerow(CSV_COLUMNS + [c for block in blocks for c in block["columns"]])

        for index, (code, name) in enumerate(states, 1):
            try:
                rows = client.fetch_state(code, args.start_year, args.end_year)
            except RuntimeError as exc:
                sys.stderr.write("  ! %s: %s\n" % (name, exc))
                failed.append(name)
                continue

            if not rows:
                empty.append(name)
                print("  [%2d/%2d] %-34s no data" % (index, len(states), name))
                continue

            # The soil map is sampled per district, so it can only be filled in
            # once the state's districts are known.
            fill_blocks(blocks, sorted({(r[0], r[1]) for r in rows}), args)
            rows = attach_soil(rows, blocks)

            writer.writerows(rows)
            handle.flush()
            total += len(rows)
            districts = len(set(r[1] for r in rows))
            crops = len(set(r[3] for r in rows))
            print("  [%2d/%2d] %-34s %6d rows  %3d districts  %2d crops"
                  % (index, len(states), name, len(rows), districts, crops))

    print("\n--- Summary ---")
    print("Rows written : %d  -> %s" % (total, out_path))
    if empty:
        print("No data (%d): %s" % (len(empty), ", ".join(empty)))
    if failed:
        print("Failed (%d): %s" % (len(failed), ", ".join(failed)))
    report_soil_coverage(blocks)


def prepare_blocks(args):
    """One entry per soil block the flags ask for, each with its own columns."""
    blocks = []
    if not args.no_soil_type:
        blocks.append({
            "name": "Soil type",
            "kind": "type",
            "columns": SOIL_TYPE_COLUMNS,
            "index": {},
            "missing": set(),
        })
    if args.with_nutrients:
        params = nutrient_params(args.soil_macro_only)
        print("Loading soil nutrient profiles (cycle %s) ..." % args.soil_cycle)
        index = build_nutrient_index(
            args.soil_cycle, args.soil_scheme, params, delay=args.soil_delay, quiet=args.quiet
        )
        print("  %d districts with nutrient data" % len(index))
        blocks.append({
            "name": "Soil nutrients",
            "kind": "nutrient",
            "columns": nutrient_columns(params),
            "index": index,
            "missing": set(),
        })
    return blocks


def fill_blocks(blocks, pairs, args):
    """Resolve any districts a block does not yet cover."""
    for block in blocks:
        if block["kind"] == "type":
            block["index"].update(build_soil_type_index(pairs, args, quiet=args.quiet))


def attach_soil(rows, blocks):
    """Append each block's columns to every crop row (blank where unknown)."""
    out = []
    for row in rows:
        extra = []
        for block in blocks:
            values = block["index"].get(soil_key(row[0], row[1]))
            if values is None:
                block["missing"].add((row[0], row[1]))
                values = [""] * len(block["columns"])
            extra.extend(values)
        out.append(list(row) + extra)
    return out


def report_soil_coverage(blocks):
    for block in blocks:
        missing = block["missing"]
        if not missing:
            print("%-14s: every district matched" % block["name"])
            continue
        print("%-14s: %d district(s) with no data (blank columns):"
              % (block["name"], len(missing)))
        for state, district in sorted(missing)[:40]:
            print("  - %s / %s" % (state, district))
        if len(missing) > 40:
            print("  ... and %d more" % (len(missing) - 40))


def enrich(args):
    """Add the soil columns to an existing crop CSV, without re-scraping DES."""
    with open(args.enrich, newline="", encoding="utf-8-sig") as handle:
        rows = list(csv.reader(handle))
    if not rows:
        raise SystemExit("%s is empty." % args.enrich)

    header = [column for column in rows[0] if not column.startswith("Soil_")]
    keep = [index for index, column in enumerate(rows[0]) if not column.startswith("Soil_")]
    for required in ("State", "District"):
        if required not in header:
            raise SystemExit("%s has no %r column - is it a crop CSV?" % (args.enrich, required))
    state_at, district_at = header.index("State"), header.index("District")

    body = [[line[index] for index in keep] for line in rows[1:] if len(line) >= len(rows[0])]
    blocks = prepare_blocks(args)
    fill_blocks(blocks, sorted({(line[state_at], line[district_at]) for line in body}), args)

    merged = []
    for line in body:
        extra = []
        for block in blocks:
            values = block["index"].get(soil_key(line[state_at], line[district_at]))
            if values is None:
                block["missing"].add((line[state_at], line[district_at]))
                values = [""] * len(block["columns"])
            extra.extend(values)
        merged.append(line + extra)

    out_path = args.out or "%s%s.csv" % (os.path.splitext(args.enrich)[0], default_suffix(args))
    directory = os.path.dirname(os.path.abspath(out_path))
    if directory and not os.path.isdir(directory):
        os.makedirs(directory)
    with open(out_path, "w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.writer(handle)
        writer.writerow(header + [c for block in blocks for c in block["columns"]])
        writer.writerows(merged)

    print("\n--- Summary ---")
    print("Rows written : %d  -> %s" % (len(merged), out_path))
    report_soil_coverage(blocks)


def default_suffix(args):
    if args.no_soil_type:
        return "_with_soil_nutrients"
    return "_with_soil" if args.with_nutrients else "_with_soil_type"


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Scrape district-level crop Area/Production/Yield from DES.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument("--state", default="all", help="state name, or 'all' (default: all)")
    parser.add_argument("--start-year", default="2022",
                        help="start crop year, e.g. 2022 means 2022-23 (default: 2022)")
    parser.add_argument("--end-year", default="2022",
                        help="end crop year (default: 2022)")
    parser.add_argument("--out-dir", default="output", help="output directory (default: output)")
    parser.add_argument("--delay", type=float, default=1.0, help="seconds between requests (default: 1.0)")
    parser.add_argument("--retries", type=int, default=4, help="retry attempts per request (default: 4)")

    kind = parser.add_argument_group("soil type (NBSS&LUP 1:1M soil map)")
    kind.add_argument("--no-soil-type", action="store_true",
                      help="do not join the district soil type onto each row")
    kind.add_argument("--soil-type-samples", type=int, default=9,
                      help="points sampled per district, squared off into a grid (default: 9)")
    kind.add_argument("--soil-type-spacing", type=float, default=0.15,
                      help="degrees between sampled points (default: 0.15, about 16 km)")
    kind.add_argument("--soil-type-workers", type=int, default=4,
                      help="parallel districts while sampling the map (default: 4)")
    kind.add_argument("--soil-type-delay", type=float, default=0.0,
                      help="seconds between soil map requests (default: 0.0)")
    kind.add_argument("--soil-type-cache", default="output/district_soil_types.json",
                      help="sampled soil types cache (default: output/district_soil_types.json)")
    kind.add_argument("--coords", default="output/district_coords.json",
                      help="district centroid cache (default: output/district_coords.json)")

    soil = parser.add_argument_group("soil nutrients (Soil Health Card)")
    soil.add_argument("--with-nutrients", action="store_true",
                      help="also join the district's N/P/K/OC, pH, EC and micro nutrient results")
    soil.add_argument("--soil-cycle", default="2025-26",
                      help="Soil Health Card cycle to join (default: 2025-26)")
    soil.add_argument("--soil-scheme", default="shc", choices=["shc", "nmnf"],
                      help="shc = Soil Health Card RKVY, nmnf = Natural Farming (default: shc)")
    soil.add_argument("--soil-macro-only", action="store_true",
                      help="join only N/P/K/OC, skipping pH, EC and the micro nutrients")
    soil.add_argument("--soil-delay", type=float, default=0.4,
                      help="seconds between nutrient dashboard requests (default: 0.4)")

    output = parser.add_argument_group("output")
    output.add_argument("--enrich", metavar="CSV",
                        help="add the soil columns to an existing crop CSV instead of scraping DES")
    output.add_argument("--out",
                        help="output path for --enrich (default: <input>_with_soil_type.csv)")
    output.add_argument("--quiet", action="store_true",
                        help="suppress the per-district soil progress lines")
    return parser.parse_args(argv)


if __name__ == "__main__":
    try:
        arguments = parse_args()
        if arguments.enrich:
            enrich(arguments)
        else:
            scrape(arguments)
    except KeyboardInterrupt:
        sys.stderr.write("\nInterrupted.\n")
        sys.exit(130)
