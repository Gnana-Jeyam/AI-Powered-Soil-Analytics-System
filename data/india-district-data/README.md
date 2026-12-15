# India District Data Scrapers

Four scrapers, all keyed on (State, District) — and on (State, District, Taluka) where
they go that deep — so their outputs join:

| Script | What it produces | Levels |
|---|---|---|
| [`scraper.py`](scraper.py) | soil nutrient percentages (N, P, K, OC, pH, EC, micro) | state / district / taluka |
| [`weather_scraper.py`](weather_scraper.py) | daily weather (temp, humidity, rainfall, wind) | district / taluka |
| [`soil_type_scraper.py`](soil_type_scraper.py) | soil type — black, red, alluvial, laterite … | district / taluka |
| [`fertilizer_scraper.py`](fertilizer_scraper.py) | crop-wise fertilizer recommendations, organic and inorganic | district × crop |
| [`crop_scraper.py`](crop_scraper.py) | crop area / production / yield by season, with soil type | district only |

**Granularity and vintage differ by source, and no scraper can change that.** Soil
nutrients and soil type go down to taluka; weather is a ~55 km grid sampled at taluka
centroids; crop statistics are published at district level only, and the newest
published year is 2022-23. See each section for the specifics.

---

# 1. Soil Health Nutrient Dashboard Scraper

Extracts macro-nutrient soil test results for every **district** and **taluka** of a
state from https://soilhealth.dac.gov.in/nutrient-dashboard and writes them to CSV
as **percentages**.

## How it works

The dashboard is a React SPA — there is no HTML to parse. It talks to a public
GraphQL backend at `https://soilhealth4.dac.gov.in`, and this scraper calls the same
three operations the page itself uses:

| Operation | Purpose |
|---|---|
| `getState` | resolve state name → id |
| `getdistrictAndSubdistrictBystate` | official district list (for coverage reporting) |
| `getNutrientDashboardForPortal` | the nutrient results themselves |

`getNutrientDashboardForPortal` returns **district**-level rows when given only a
`state`, and **taluka (block)**-level rows when also given a `district`. So the whole
state costs one call plus one per district (~35 calls), rather than clicking through
the UI.

The API returns raw **sample counts** per category. The scraper converts them to
percentages of the tested samples for that parameter, so each parameter's categories
sum to 100%.

## Macro nutrients

Matching the dashboard's own *Macro-Nutrient* tab:

| Parameter | Categories |
|---|---|
| Nitrogen (N) | Low / Medium / High |
| Phosphorus (P) | Low / Medium / High |
| Potassium (K) | Low / Medium / High |
| Organic Carbon (OC) | Low / Medium / High |

`--include-micro` adds pH (Acidic/Neutral/Alkaline), EC (Saline/NonSaline) and the
micro nutrients S, Fe, Zn, Cu, B, Mn (Sufficient/Deficient).

## Usage

```bash
pip install requests          # only dependency

python3 scraper.py                                  # Maharashtra, 2025-26, macro nutrients
python3 scraper.py --state all --quiet              # the whole of India
python3 scraper.py --include-micro --include-counts # add micro nutrients + raw counts
python3 scraper.py --cycle 2024-25                  # a different year
python3 scraper.py --scheme all                     # both schemes, as separate rows
python3 scraper.py --state KARNATAKA --save-raw     # another state + raw JSON dump
```

`--state all` walks every state in the country (~780 requests, roughly 15 minutes at
the default delay). A state or district that fails is logged and skipped rather than
aborting the run.

### Options

| Flag | Default | Meaning |
|---|---|---|
| `--state` | `MAHARASHTRA` | state name, or `all` for the whole of India (invalid names print the valid list) |
| `--cycle` | `2025-26` | year; portal offers `2023-24` … `2026-27` |
| `--scheme` | `shc` | `shc` (Soil Health Card RKVY), `nmnf` (Natural Farming), or `all` |
| `--out-dir` | `output` | output directory |
| `--include-micro` | off | also emit pH, EC and micro nutrients |
| `--include-counts` | off | emit raw sample counts alongside percentages |
| `--save-raw` | off | dump raw API records to JSON |
| `--align-talukas` | off | rewrite taluka names to the portal's subdistrict registry spelling |
| `--quiet` | off | suppress the per-district progress lines |

**`--align-talukas` matters if you plan to join the taluka CSV to anything.** The
nutrient dashboard reports block names in its own style — abbreviated (`CHANDUR RIL`),
transliterated differently (`AMBAJOGAI` vs `Ambejogai`), or under the pre-rename name
(`OSMANABAD`) — while `weather_scraper.py` and `soil_type_scraper.py` key on the
portal's *subdistrict registry*, which spells them differently again. The two
collections share no ids, so the flag matches on names: exact, then abbreviation
expansion and token reordering, then a fuzzy pass, with a small hand-written table for
pairs no rule should guess. For Maharashtra 2025-26 it aligns all 351 talukas.
| `--delay` | `0.4` | seconds between requests |
| `--timeout` / `--retries` | `120` / `4` | per-request timeout and retry attempts (exponential backoff) |

## Output

Three CSVs per run — state, district and taluka level:

```
output/maharashtra_macronutrients_2025-26_states.csv        1 row
output/maharashtra_macronutrients_2025-26_districts.csv    34 rows
output/maharashtra_macronutrients_2025-26_talukas.csv     351 rows
```

`--state all` writes the same three files under an `india_` prefix.

Columns (district file; the state file drops `District`, the taluka file adds `Taluka`):

```
State, District, Cycle, Scheme,
Nitrogen_N_Low_pct, Nitrogen_N_Medium_pct, Nitrogen_N_High_pct, Nitrogen_N_Samples,
Phosphorus_P_...,  Potassium_K_...,  OrganicCarbon_OC_...
```

The state file is **derived**, not fetched — the API has no state-level endpoint, so
the scraper sums the district sample counts (districts partition a state) and
recomputes percentages. It is therefore sample-weighted, not an average of district
percentages.

`*_Samples` is the number of soil samples tested for that parameter — useful for
weighting, and for spotting talukas with thin sample counts. Files are written as
UTF-8 with BOM so Excel opens them cleanly.

## Notes on the data

- **All-India 2025-26 coverage** (Soil Health Card scheme): 32 states, 744 districts,
  6,597 talukas, 8.36 million soil samples. Delhi and Dadra & Nagar Haveli / Daman &
  Diu return nothing for this cycle. 33 districts have no data — mostly fully urban
  ones (Chennai, Hyderabad, Kolkata, Mumbai, Mumbai Suburban), newly-created districts
  not yet reporting (Rajasthan's Anoopgarh/Dudu/Sanchor/Shahpura, Arunachal's
  Bichom/Keyi Panyor), and all of Manipur except two districts.
- **Maharashtra 2025-26:** 34 of 36 districts, 351 talukas.
- **Two schemes report separately.** For 2025-26 both *Soil Health Card RKVY* (34
  districts) and *NMNF* (26 districts) have data. The dashboard shows one at a time
  and defaults to Soil Health Card, which is why that is the scraper default. With
  `--scheme all` a district appears once per scheme — do not sum the percentage
  columns across schemes; use `--include-counts` and re-derive if you need a merged
  figure.
- **Sample counts differ slightly between parameters** within the same region (e.g.
  41981 for N vs 41980 for P) because a few samples lack a reading for a given
  parameter. Percentages are computed per parameter against its own total.
- **A blank percentage means zero samples for that parameter**, not zero percent — the
  `*_Samples` column will read `0`. This is rare (~2.8% of taluka cells nationally) and
  concentrated in Nitrogen for Rajasthan, Punjab and Haryana. Filter on `*_Samples > 0`
  before averaging.
- District names follow the portal's current naming: `AHILYANAGAR` (Ahmednagar),
  `Chhatrapati Sambhajinagar` (Aurangabad), `DHARASHIV` (Osmanabad).
- The portal refreshes its aggregates periodically; the `updatedAt` /
  `lastProcessedAt` fields are preserved in `--save-raw` output.

---

# 2. District / Taluka Daily Weather Scraper

`weather_scraper.py` produces one row per district per day, or per taluka per day
with `--level taluka`:

```
Date, District, State, Max_temperature, Min_temperature, Humidity, Rainfall, Wind_speed
Date, Taluka, District, State, Max_temperature, ...          # --level taluka
```

| Column | Unit | Source field |
|---|---|---|
| `Max_temperature` | °C | `T2M_MAX` — max temperature at 2 m |
| `Min_temperature` | °C | `T2M_MIN` — min temperature at 2 m |
| `Humidity` | % | `RH2M` — mean relative humidity at 2 m |
| `Rainfall` | mm/day | `PRECTOTCORR` — bias-corrected precipitation |
| `Wind_speed` | m/s | `WS2M` at 2 m (`--wind-height 10` switches to `WS10M`) |

## Where the data comes from — and why not IMD

**Weather values: [NASA POWER](https://power.larc.nasa.gov/)** — an official NASA
Langley Research Center service, free, no API key, daily resolution, global coverage
back to 1981. Values are MERRA-2 satellite/reanalysis output, not ground-station
readings.

**I checked the Indian government sources first. None of them can deliver these five
fields as daily district-level data for a full year without paying:**

| Source | Why it doesn't work |
|---|---|
| [api.imd.gov.in](https://api.imd.gov.in/public/api_reference.html) | Requires an API key (`{"error":"API key missing"}`). District endpoints serve **nowcast / warnings / 5-day forecast**, not a year of history. |
| [IMD gridded archive](https://www.imdpune.gov.in/cmpg/Griddata/Rainfall_25_NetCDF.html) | Free and authoritative, but only **rainfall + max/min temperature** — no humidity, no wind. Rainfall is 0.25°, temperature only 1°, and the archive ends at **2024**. |
| [IMD Data Supply Portal](https://dsp.imdpune.gov.in/) / [CDSP](https://cdsp.imdpune.gov.in/) | Has all five parameters at station level — but it is a **paid requisition** with an application form, not a public API. |
| [IMD agromet district bulletins](https://mausam.imd.gov.in/responsive/agromet_adv_ser_district_past_en.php) | Carry all five fields per district, but as **PDF bulletins issued twice weekly**. A year of all-India coverage is ~78,000 PDFs, and the observed block is weekly summaries rather than a clean daily series. |
| [data.gov.in](https://www.data.gov.in/catalog/rainfall) | District-level daily weather for 2025-26 is not published; the weather catalogues are rainfall normals, gridded files, or single-state datasets. |

**If you need IMD station observations specifically, they must be purchased** through
the Data Supply Portal — no scraper can produce them. NASA POWER is the closest freely
available official-government substitute, and is widely used in Indian agronomic
research for exactly this purpose.

**Registry**: the Soil Health portal (Dept. of Agriculture & Farmers Welfare), so
`(State, District)` — and `(State, District, Taluka)` at `--level taluka`, which reads
the same query's subdistrict list — matches the nutrient and soil-type CSVs exactly.

**Coordinates**: OpenStreetMap Nominatim, one representative point per place, cached to
`output/district_coords.json` (or `output/taluka_coords.json`) after the first run.

**A caveat specific to `--level taluka`.** NASA POWER's grid is ~0.5° (~55 km) and a
Maharashtra taluka averages ~30 km across, so neighbouring talukas frequently fall in
the same grid cell and share a nearly identical series. Taluka rows are correctly
*labelled* and give you a finer join key, but they are not 355 independent weather
stations — the underlying resolution is coarser than the administrative unit. Treat
taluka weather as district weather interpolated to a finer centroid, not as new
observation detail.

## Usage

```bash
python3 weather_scraper.py                            # all India, Apr 2025 - Mar 2026
python3 weather_scraper.py --state MAHARASHTRA        # one state
python3 weather_scraper.py --state MAHARASHTRA --level taluka    # one row per taluka per day
python3 weather_scraper.py --start 2025-01-01 --end 2025-12-31   # calendar year
python3 weather_scraper.py --wind-height 10           # 10 m wind instead of 2 m
```

| Flag | Default | Meaning |
|---|---|---|
| `--state` | `all` | state name, or `all` |
| `--level` | `district` | `district` or `taluka` (block) |
| `--start` / `--end` | `2025-04-01` / `2026-03-31` | agricultural year 2025-26 |
| `--wind-height` | `2` | 2 m (agronomic, used in FAO Penman-Monteith) or 10 m (met standard) |
| `--cache` | `output/<level>_coords.json` | centroid cache; delete to re-geocode |
| `--delay` | `0.3` | seconds between POWER calls |
| `--resume` | off | append to an existing CSV, skipping places already written |
| `--quiet` | off | suppress per-place progress lines |

**"Year 2025-26" is read as the agricultural/fiscal year, April 2025 – March 2026**, to
match the soil health cycle. Use `--start`/`--end` for a calendar year instead.

## Notes

- The CSV is streamed to disk district by district, so an interrupted run leaves a
  valid partial file rather than nothing.
- Geocoding is the slow part on a first run (Nominatim's policy caps it at 1 req/sec).
  It is cached, so re-runs for other date ranges skip straight to the weather fetch.
- An empty weather cell means NASA POWER returned its `-999` fill value.
- Rainfall is a daily total; humidity and wind are daily means.


---

# 3. Soil Type Scraper (district / taluka)

`soil_type_scraper.py` produces one row per district, or per taluka with
`--level taluka`:

```
State, District[, Taluka], Soil_Type, Soil_Type_Share_pct, Soil_Type_Secondary,
Soil_Order, Soil_Taxonomy, Soil_Texture, Soil_Depth, Soil_Drainage, Soil_pH_Class,
Soil_Parent_Material, Soil_Points_Sampled, Latitude, Longitude
```

Same source and same classifier as the soil columns in `crop_scraper.py` — the
ICAR-NBSS&LUP 1:1M soil map via the BHOOMI geoportal, with
`crop_scraper.indian_soil_type()` as the single shared definition of the Indian soil
groups. This script exists to emit soil type as a dataset in its own right, and to
reach taluka level, which the crop scraper cannot (crop statistics stop at district).

Talukas are roughly a tenth of a district's area, so the sampling grid tightens from
0.15° (~16 km) to 0.06° (~7 km) at `--level taluka`. Registry and centroids come from
the same places `weather_scraper.py` uses, so the outputs join.

```bash
python3 soil_type_scraper.py --state MAHARASHTRA --level taluka
python3 soil_type_scraper.py --state MAHARASHTRA
python3 soil_type_scraper.py                      # all India, district level
```

| Flag | Default | Meaning |
|---|---|---|
| `--state` / `--level` | `all` / `district` | state name or `all`; `district` or `taluka` |
| `--samples` | `9` | points per place, squared into a grid |
| `--spacing` | `0.15` district, `0.06` taluka | degrees between sampled points |
| `--workers` | `4` | places sampled in parallel |
| `--results-cache` | `output/taluka_soil_types.json` | sampled types; re-runs skip what is cached |

---

# 4. Fertilizer Recommendation Scraper

`fertilizer_scraper.py` produces one row per fertilizer, per crop, per district:

```
State, District, Crop, Crop_Variety, Crop_Irrigation, Crop_Season, Crop_Local_Name,
Soil_Class, Soil_N_kg_per_ha, Soil_P_kg_per_ha, Soil_K_kg_per_ha, Soil_OC_pct,
Category, Option, Fertilizer, Quantity, Unit, N_kg_per_ha, P2O5_kg_per_ha, K2O_kg_per_ha
```

Source: the **[Soil Health Card fertilizer recommendation
service](https://soilhealth.dac.gov.in/fertilizer-recommendation)** — `getRecommendations`
on the same GraphQL backend `scraper.py` uses. `Category` is `Inorganic`, `Organic` or
`Natural farming`, so all three practices live in one file and split on one column.

**A recommendation is a function, not a table.** The dose depends on the soil test
values you feed in, and on the district. Each crop is therefore queried at three soil
fertility levels — Low, Medium, High, using a representative value inside each Soil
Health Card rating band — and the inputs travel in the `Soil_*` columns so a row is
self-describing. Organic and natural-farming recommendations do not vary with the soil
test and are emitted once per crop with `Soil_Class` blank.

**N/P/K are derived, and cross-checked.** The portal returns fertilizer products, not
nutrient doses, so N / P₂O₅ / K₂O are computed from standard grades (Urea 46% N, DAP
18-46-0, SSP 0-16-0, MOP 0-0-60). The portal publishes two interchangeable combinations
per crop — one DAP-based, one SSP-based — which must supply identical nutrients, so the
scraper derives both and reports any disagreement instead of picking one. Across
Maharashtra they agree everywhere except sesame, whose second combination omits its
phosphorus source: a gap in the published data, surfaced rather than patched.

Two API quirks the scraper has to handle, both of which corrupt the output silently if
missed: responses come back in **their own order**, not the order crops were requested,
and crops sharing a recommendation are returned as **one entry with their names
comma-joined** — while a crop name can itself contain a comma inside its bracket
(`ऊस (suru purv,khodwa)`). Matching is by name, splitting only on commas outside
brackets.

```bash
python3 fertilizer_scraper.py                          # Maharashtra, all districts
python3 fertilizer_scraper.py --state KARNATAKA
python3 fertilizer_scraper.py --district PUNE --soil-class Medium
```

| Flag | Default | Meaning |
|---|---|---|
| `--state` / `--district` | `MAHARASHTRA` / all | state, and optionally a single district |
| `--soil-class` | all three | restrict to `Low`, `Medium` or `High` |
| `--skip-natural` | off | skip the natural-farming recommendations |
| `--delay` / `--retries` | `0.2` / `4` | politeness delay and retry attempts |

---

# 5. District Crop Statistics Scraper (APY)

`crop_scraper.py` produces one row per (state, district, year, crop, season), with
that district's soil type joined onto every row:

```
State, District, Year, Crop, Season, Area, Production, Yield, Area_unit, Production_unit, Yield_unit,
Soil_Type, Soil_Type_Share_pct, Soil_Type_Secondary, Soil_Order, Soil_Taxonomy, Soil_Texture,
Soil_Depth, Soil_Drainage, Soil_pH_Class, Soil_Parent_Material, Soil_Points_Sampled
```

Source: **[Directorate of Economics & Statistics (DES)](https://data.desagri.gov.in/website/crops-apy-report-web)**,
Department of Agriculture & Farmers Welfare — the official Area/Production/Yield
(APY) series, and the canonical district x season x crop dataset for India.

The page is a jQuery form posting to `/report/crop/horizontal_crop_vertical_year`.
One request returns a whole state as a wide crop x season x metric table; the scraper
reshapes it to tidy rows. All-India costs 38 requests.

## READ THIS: there is no 2025-26 crop data

**The DES APY series runs 1997-98 to 2022-23. District-level crop statistics for
2025-26 do not exist in any public government source**, and no scraper can produce
them. District figures are compiled by state statistics offices and published several
years in arrears — 2022-23 is the newest published year.

For recent years the government publishes only **Advance Estimates**, which are
national and state level, cover major crops only, and carry **no district breakdown**.
(For example, 2025-26 kharif foodgrain output was announced as 173.33 million tonnes —
a single national figure.)

The scraper refuses a year beyond the published range rather than inventing one:

```
$ python3 crop_scraper.py --start-year 2025 --end-year 2025
The portal's latest district-level year is 2022-23. There is no district-level
crop data for later years.
```

## Crop coverage

56 crops appear in the 2022-23 all-India extract, spanning:

| Group | Examples |
|---|---|
| Cereals & millets | Rice, Wheat, Maize, Jowar, Bajra, Ragi, Barley, Small millets |
| Pulses / dals | Arhar (Tur), Moong, Urad, Gram, Masoor, Moth, Khesari, Horse-gram, Cowpea, Peas & beans |
| Oilseeds | Groundnut, Soyabean, Rapeseed & Mustard, Sesamum, Sunflower, Castor, Linseed, Niger, Safflower |
| Fibres | Cotton (lint), Jute, Mesta, Sannhamp |
| Spices & condiments | Black pepper, Dry chillies, Ginger, Turmeric, Coriander, Garlic, Cardamom |
| Fruits & plantation | Banana, Coconut, Cashewnut, Arecanut |
| Tubers & vegetables | Potato, Onion, Sweet potato, Tapioca |
| Other | Sugarcane, Tobacco, Guar seed |

Seasons: **Kharif, Rabi, Summer, Autumn, Winter, Whole Year**.

Note that APY is the *field crop* series. Full horticulture coverage — mango, apple,
grapes, citrus and most vegetables — is a separate National Horticulture Board
collection and is **not** in this dataset.

## Soil type on every row

Source: the **ICAR-NBSS&LUP 1:1 million soil map of India**, served as WMS by the
[BHOOMI geoportal](https://bhoomigeoportal-nbsslup.in/). This is the national soil
survey — the map the textbook black/red/laterite picture of India is drawn from.

The layer is polygons of USDA Soil Taxonomy units carrying parent material, texture,
depth, drainage, pH class, salinity and soil temperature regime. For each district the
scraper samples a 3x3 grid of points (±0.15°, about 16 km) around the district
centroid via `GetFeatureInfo`, drops points that fell into a neighbouring state,
translates each map unit to the conventional Indian soil group, and keeps the modal
group:

| Column | Meaning |
|---|---|
| `Soil_Type` | dominant Indian soil group — Black (Regur), Red & Yellow, Alluvial, Laterite, Arid / Desert, Mountain / Forest, Saline / Alkaline, Peaty / Marshy |
| `Soil_Type_Share_pct` | share of sampled points backing it — a mixed district reads 55, a uniform one 100 |
| `Soil_Type_Secondary` | runner-up group, blank when the district is uniform |
| `Soil_Order`, `Soil_Taxonomy` | USDA order and full unit, e.g. Vertisols / Chromic Haplusterts |
| `Soil_Texture`, `Soil_Depth`, `Soil_Drainage`, `Soil_pH_Class`, `Soil_Parent_Material` | the NBSS attributes of the dominant unit |
| `Soil_Points_Sampled` | how many of the sampled points the answer rests on |

Two mechanics worth knowing. The layer's own style draws outlines only, and
GetFeatureInfo hit-tests what a style actually paints, so the scraper sends an
`SLD_BODY` that fills the polygons — without it every interior point returns nothing.
And rock outcrops, glaciers and water bodies are map units that fill *every* attribute
with their own name; those are swapped for the associated soil in `Taxa_SD`, or
excluded from the vote when there is none.

**The group is derived, not published.** The map is USDA taxonomy; black/red/laterite
is an older, different classification, and `indian_soil_type()` in the scraper is the
correspondence — Vertisols and vertic subgroups to black, Ultisols and Oxisols to
laterite, Alfisols to red, alluvial parent material to alluvial, and so on, with
parent material breaking ties for the Inceptisols and Entisols that taxonomy alone
does not separate. Where the map records no lateritic marker the Konkan and Goa
plateaus read as red or black rather than the laterite of the school atlas. Every raw
NBSS attribute travels alongside, so the translation can be checked or redone.

Results are cached in `output/district_soil_types.json`, so re-runs cost nothing.

## Soil nutrients (optional)

`--with-nutrients` additionally joins the district's Soil Health Card results from the
nutrient dashboard (the same API `scraper.py` uses): N, P, K and OC as Low/Medium/High
shares, pH, EC, and S/Fe/Zn/Cu/B/Mn as sufficient/deficient — 44 further columns, each
`_pct` group summing to 100 with a `_Samples` count behind it.

Both blocks are **district-level**: their values repeat across every crop row of a
district, and the soil cycle (2025-26) is not the crop year (2022-23), so they describe
the district rather than the individual crop. DES district names also lag the soil
portals' (Mysore/Mysuru, Allahabad/Prayagraj, Gurgaon/Gurugram), so both joins
normalise names through a shared rename table.

## Usage

```bash
python3 crop_scraper.py                                  # all India, 2022-23 + soil type
python3 crop_scraper.py --state MAHARASHTRA
python3 crop_scraper.py --start-year 2018 --end-year 2022  # a multi-year pull
python3 crop_scraper.py --enrich output/india_crops_apy_2025-26.csv  # soil only, no re-scrape
python3 crop_scraper.py --enrich output/india_crops_apy_2025-26.csv --with-nutrients
```

| Flag | Default | Meaning |
|---|---|---|
| `--state` | `all` | state name, or `all` |
| `--start-year` / `--end-year` | `2022` / `2022` | crop year start; 2022 means 2022-23 |
| `--out-dir` | `output` | output directory |
| `--delay` / `--retries` | `1.0` / `4` | politeness delay and retry attempts |
| `--no-soil-type` | off | drop the soil type columns |
| `--soil-type-samples` | `9` | points sampled per district, squared into a grid |
| `--soil-type-spacing` | `0.15` | degrees between sampled points (~16 km) |
| `--soil-type-workers` | `4` | districts sampled in parallel |
| `--soil-type-cache` / `--coords` | `output/…json` | sampled soil types, district centroids |
| `--with-nutrients` | off | also join the Soil Health Card nutrient results |
| `--soil-cycle` / `--soil-scheme` | `2025-26` / `shc` | nutrient cycle and scheme (`shc`, `nmnf`) |
| `--soil-macro-only` | off | nutrients: only N/P/K/OC, skipping pH, EC and micro |
| `--enrich CSV` / `--out` | — | add soil columns to an existing crop CSV instead of scraping DES |

## Notes on the data

- **2022-23 all-India extract:** 18,711 rows, 34 states, 738 districts, 56 crops.
- Every row satisfies `Yield == Production / Area` (checked across all 18,711 rows),
  so the three measures are internally consistent.
- Four UTs return nothing for 2022-23: Delhi, Lakshadweep, and the legacy
  Dadra & Nagar Haveli / Daman & Diu entries (their data appears under the merged
  "The Dadra & Nagar Haveli and Daman and Diu" entry instead).
- A district/crop/season combination is simply absent when that crop is not grown
  there — rows are not padded with zeros.
- Units come from the portal: area in hectares, production in tonnes, yield in
  tonnes/hectare. **Cotton and jute are conventionally reported in bales** (170 kg and
  180 kg respectively) in the underlying series; treat their production figures with
  that in mind.
- District naming follows DES, which differs slightly from the Soil Health portal in
  places. Join on a normalised (upper-cased, punctuation-stripped) district name.
- **Soil type coverage:** all 738 districts resolve to a soil type — the NBSS map is a
  complete national coverage, so there are no blanks. Across the 738: Alluvial 222,
  Red & Yellow 215, Black (Regur) 135, Mountain / Forest 81, Laterite 50,
  Arid / Desert 23, Saline / Alkaline 12. Per state it reproduces the expected picture —
  Maharashtra 23 of 34 districts black, all 14 Kerala districts laterite, Punjab,
  Haryana, UP, Bihar and the Brahmaputra valley alluvial, Himachal mountain soils.
- **Nutrient coverage** (`--with-nutrients`): 724 of the 738 districts match a Soil
  Health Card profile for cycle 2025-26, so 18,614 of 18,711 rows (99.5%) carry
  nutrient values. The 14 without are districts the dashboard has no 2025-26 data for —
  Chandigarh, seven Manipur districts (only Imphal East/West are published), Mahe and
  Yanam, Chennai, and the three Dadra & Nagar Haveli and Daman & Diu units. Their
  columns are left blank rather than imputed.

---

# 3. District Crop Statistics Scraper

`crop_scraper.py` produces one tidy row per (state, district, year, crop, season):

```
State, District, Year, Crop, Season, Area, Production, Yield, Area_unit, Production_unit, Yield_unit
```

**Source: [data.desagri.gov.in](https://data.desagri.gov.in/website/crops-apy-report-web)** — the
Area/Production/Yield (APY) reporting portal of the **Directorate of Economics &
Statistics, Ministry of Agriculture & Farmers Welfare**. This is the official
publisher of India's district-level crop statistics.

## There is no 2025-26 district-level crop data

The portal's year range is **1997-98 through 2022-23**, and that is the ceiling for
every official source. District-level Area/Production/Yield is compiled by state
statistics offices and published with a multi-year lag.

For 2025-26 only **all-India and state-level Advance Estimates** exist (the 1st
Advance Estimates for Kharif 2025-26 were released in November 2025). They carry no
district breakdown and cover only major crops. The scraper refuses a `--end-year`
beyond the portal's ceiling rather than silently returning something else.

## Usage

```bash
python3 crop_scraper.py                              # all India, 2022-23
python3 crop_scraper.py --state MAHARASHTRA
python3 crop_scraper.py --start-year 2018 --end-year 2022   # multi-year series
```

| Flag | Default | Meaning |
|---|---|---|
| `--state` | `all` | state name, or `all` |
| `--start-year` / `--end-year` | `2022` / `2022` | crop year start; `2022` means 2022-23 |
| `--out-dir` | `output` | output directory |
| `--delay` | `1.0` | seconds between requests |
| `--retries` | `4` | retry attempts per request |

## How it works

The portal is a jQuery/DataTables app that POSTs to
`/report/crop/horizontal_crop_vertical_year` with a Laravel CSRF token, and returns an
HTML table. The scraper fetches the report page once for the token and state list,
then issues one POST per state (38 requests for the whole country).

The response table is genuinely awkward: a three-deep header (crop → season →
metric) using `colspan`, and `rowspan` on the state and district cells so names are
not repeated. A naive row-by-row read misaligns every column, so the scraper rebuilds
the table into a rectangular grid honouring both span types before reshaping the wide
table into tidy long rows.

## Notes on the data

- **2022-23 coverage:** 34 states/UTs, **738 districts**, **56 crops**, 18,711 rows.
  Delhi, Lakshadweep, Dadra & Nagar Haveli and Daman & Diu return nothing.
- **Seasons:** Kharif, Rabi, Summer, Autumn, Winter, Whole Year.
- **Units are per row, and they are not all tonnes.** `Production_unit` is `Tonnes`
  for most crops, **`Bales`** for Cotton(lint), Jute and Mesta (170 kg and 180 kg
  bales respectively), and **`Nuts`** for coconut. Never sum production across crops
  without checking this column.
- **Internal consistency:** Yield equals Production/Area for every row, within the
  portal's 2-decimal rounding (checked across all 18,532 rows with non-zero area).
- A (crop, season) pair is emitted only where the district actually reports it, so
  the file is sparse by design rather than padded with zeros.
- The portal serves an **incomplete TLS certificate chain**, so the scraper sets
  `verify=False`. This is a defect on the government host, not a redirect or proxy.
- District names here come from DES and differ slightly from the Soil Health portal's
  (e.g. `Leh ladakh`, `Spsr nellore`). Normalise before joining to the other CSVs.
