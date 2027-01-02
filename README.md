# ShasthoPath · স্বাস্থ্যপথ

A free map and directory for finding healthcare institutions across Bangladesh.

**[Open the website](https://bipul-roy-ai.github.io/Health_care_accessibility/)** ·
**[Research article](https://bipul-roy-ai.github.io/Health_care_accessibility/research.html)** ·
**[Emergency & helplines](https://bipul-roy-ai.github.io/Health_care_accessibility/helplines.html)**

## What you can find

- Search institutions by name, DGHS code, district or other recorded details.
- View map points and institution information: type, ownership, address, contact
  details, beds and services where recorded, with a link to the official profile.
- Explore all eight divisions with administrative boundaries, boundary-checked points,
  a point legend and division-by-division institution counts.
- Choose a starting point and a facility to see a driving route, road distance,
  estimated time and directions.
- Switch between street and free light-style maps, and show open road/building layers.
- Find national emergency and helpline contacts with tap-to-call links and source references.
- Read the study as one **research article**: provision, distance, travel time, floods, inequality, clusters, a pilot hospital equity score, social indicators, clinic planning norms and data quality, with 10 grouped figures, 11 tables, equations and references. Every figure downloads as PNG or SVG, and the page prints to PDF.
- Use the interactive maps behind the article in its appendix: areas and floods, the registry map, statistics by division, and the availability maps with CSV downloads.
- Use every page in English or Bangla, and in light or dark mode.

## Research article

[**Geographic access to health care in Bangladesh: provision, distance, travel time, floods and equity from division to union**](https://bipul-roy-ai.github.io/Health_care_accessibility/research.html) replaces the former Map, Statistics, Availability and Access pages. It is a working paper and has not been peer reviewed. Old links open the matching section.

![Opening of the research article](docs/images/article-top.png)

**Distance and travel time.** People near each type of facility, and the average time to reach it.

![Figure 4 of the article: access to the nearest facility](docs/images/article-distance.png)

**Floods.** Flood frequency, eight named floods and yearly losses.

![Figure 5 of the article: floods, 2000 to 2025](docs/images/article-floods.png)

**Hospital equity score (pilot).** Scarcity and unevenness of hospitals by district, after the Care Resource Equity Score (CaRES).

![Figure 8 of the article: hospital equity score](docs/images/article-equity.png)

## Information and sources

Statistics use the adjusted **2022 census population** as a baseline. Facility availability is not the same as travel-time access or quality of care. See [sources, definitions and reproducibility](docs/STATISTICS.md).

The initial DGHS directory contains **39,442 institutions** (39,438 active; four are
inactive, and the live Statistics and Access pages count active records) and **62 public report
fields** per record. **28,464** records currently pass the Bangladesh national-boundary check.
**915** outside-boundary coordinates are withheld from maps and routes; their
original values and all institution records remain available for review. Another
10,061 records have missing coordinates and 2 have invalid coordinates. Complete detailed-profile
snapshots are being added in daily batches.

Institution records come from the **[DGHS Facility Registry](https://hrm.dghs.gov.bd/index.php/public/facility-registry)**.
Nearby community-mapped facilities, roads, buildings and basemaps use
**[OpenStreetMap](https://www.openstreetmap.org/copyright)**. Division boundaries
come from **geoBoundaries (CC0)**. The national boundary is from
**OpenStreetMap (ODbL)** and includes offshore islands. Driving routes use **OSRM**.

**[All extracted data and source information are in this repository](data/README.md).**
The site shows snapshot dates and distinguishes missing information. Check current
services and entrances with the institution before travelling.

## Light and dark mode

Every page has a light/dark button next to the language button. The site follows the device setting until a visitor chooses, and the choice is remembered (`theme.js`). Dark colours come from `dark.css`, which `scripts/build_dark_css.py` generates from the other stylesheets (CI checks it is up to date). Charts switch through CSS variables, and downloaded figures keep the light colours.

## DGHS accessibility study

The [research article](research.html) combines the **BBS Population and Housing Census 2022** (union/ward tables, adjusted to the BBS post-enumeration-check division totals) with the DGHS registry. From division to union it shows the share of people within 2, 5, 10 and 20 km (straight line) of government hospitals, any hospital, primary care, upazila health complexes and blood banks; facilities and beds per person; a pilot hospital equity score by district; population-weighted Gini coefficients and Lorenz curves; Moran's I and local cluster (LISA) maps; correlations with census literacy, sanitation, internet use and indigenous population; and community clinics and union centres against the government's planning norms. It also models **travel time** (Malaria Atlas Project 2019 friction surface, least-time routes, boats on rivers and the estuary) and **flood-disrupted access** from satellite flood maps for 2000–2025 (Global Flood Database 2000–2018, Sentinel-1 2019–2025, eight named floods), produced by the Earth Engine script `scripts/gee/bangladesh_access_inputs.js`. The flood maps overlay the satellite flood maps themselves, DGHS facilities whose sites are under water, and OpenStreetMap main roads and railways with the stretches under water (`scripts/build_flood_overlays.py`). The map has a basemap switcher, boundary outlines and an optional facility overlay. See [methods](docs/ACCESS_STUDY.md).

**Results at a glance** (model results from the November 2026 build; see the methods for assumptions):

| Measure | Result |
|---|---|
| People within 5 km (straight line) of a government hospital | 40.7% (69.1 million) |
| Median travel time to any hospital, by vehicle | 7.2 minutes; 98.9% within an hour |
| People within 60 minutes of a listed blood bank, by vehicle | 58.6% |
| Median walking time to primary care | 17.0 minutes; 92.9% within an hour |
| People whose 1 km cell flooded in at least 1 / 5 / 10 of the 26 yearly maps, 2000–2025 | 34.7% / 12.8% / 6.7% |
| June–August 2020 flood: people losing a hospital within 60 minutes (stress test) | 8.4 million |

Flood losses assume people wade at about 1.5 km/h through flooded cells, with no boats or raised roads, so they show where the network is fragile rather than counting people cut off. The two satellite eras (MODIS 2000–2018, Sentinel-1 2019–2025) are not directly comparable.

The [offline analysis pipeline](docs/ACCESSIBILITY.md) prepares least-cost travel-time surfaces, reachable-facility counts, capacity-constrained population allocation, referral paths, administrative coverage tables/maps and candidate-site optimization. It has synthetic validation. Bangladesh travel-time coverage from this pipeline (its own transport inputs) has not been computed; the article's travel-time results use the Malaria Atlas Project friction surface instead. New health inputs must be DGHS-sourced. The approved population source is BBS. Actual spatial population inputs are still needed, and OSM/open transport support is approved, with provenance and speed assumptions recorded; the actual study layers and boundary files are still required. Community clinics and other tiers remain separate, with division/district/upazila filters.

The supplied boundaries now provide 64 districts and 544 ADM3 upazila/thana areas, with country/division derivatives. The archive named `Bd_union.zip` is not a union layer; true ADM4 boundaries are still needed. See [boundary validation](docs/BOUNDARY_INPUTS.md). Aligned BBS target population/travel grids and DGHS persons-per-period capacity are also still needed for the corresponding analyses. Bed counts cannot be substituted. Missing union-level facility coordinates are a major bias risk. See [input templates and limitations](docs/ACCESSIBILITY.md).

## Future work

- Identify potential locations for new healthcare centres using population needs,
  existing services and travel times.
- Highlight underserved settlements and compare access across rural and urban areas.
- Improve missing or inaccurate coordinates and verify facility entrances.
- Add richer capacity, specialty and accessibility information as it becomes available.

Population-based site recommendations are planned; the current website does not
calculate or approve proposed healthcare locations.

[Development, testing and daily data updates](DEVELOPMENT.md)

## Availability baseline

The DGHS/BBS availability baseline (10 administrative-area maps, six care tiers, area CSV downloads) is tool A4 in the article's appendix. It uses saved results without fetching the current registry. See [baseline methods](docs/AVAILABILITY_BASELINE.md).

## Distance and location quality

The former Distance page is now part of the [research article](research.html) (`atlas.html` redirects there). The area map in its appendix has a **Basis** switch: *People* (default, BBS Census 2022) or *Land*, which shows the original area-based measures from the 1 km grid (median km and share of land within a distance, facilities per km²). Figure 4j compares the two: for example, 40.7% of people but 24.9% of land lie within 5 km of a government hospital.

The atlas build also audits facility coordinates: a point is used only if it lies within 1 km of its recorded district and is not shared with facilities recorded in other areas. Flagged points (listed in `data/atlas/flagged-locations.csv`) are hidden on every map and excluded from distances, but stay in all counts. The audit is summarised in section 3.7 of the article. See [distance methods](docs/DISTANCE_ATLAS.md) and [access methods](docs/ACCESS_STUDY.md).

## Languages

Every page has an English / বাংলা switch. The choice is remembered across pages (`i18n.js`). Bangla text sits beside the English in `data-bn` attributes; corrections are welcome. DGHS facility, type and upazila/union names stay as published by DGHS and BBS.
