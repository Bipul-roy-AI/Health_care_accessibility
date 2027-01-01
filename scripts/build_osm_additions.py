"""Hospitals and clinics in OpenStreetMap that were not found in the DGHS registry.

Reads data/osm/hospital-candidates.csv (HOT export of OpenStreetMap, snapshot 2026-12-01, ODbL 1.0), in which each
candidate carries a review decision ("include" or "exclude") and a reason. Edit that column and run this script again to
change what the Access page shows. Writes data/osm/additions.json.

DGHS counts, rates, inequality, travel time and floods never use these points. The script only reports how many more
people would be within 5 km of a hospital if every included point were a working hospital.

    python3 scripts/build_osm_additions.py      # needs numpy, scipy, geopandas
"""
import csv
import json
import warnings
from collections import Counter
from pathlib import Path

import geopandas as gpd
import numpy as np
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
UTM = 32646


def xy(lon, lat):
    s = gpd.GeoSeries(gpd.points_from_xy(lon, lat), crs=4326).to_crs(UTM)
    return np.column_stack([s.x, s.y])


def population_grid():
    """1 km cells with union population spread evenly, from the published union file and boundaries."""
    union = json.loads((ROOT / "data/access/areas-union.json").read_text(encoding="utf-8"))
    col = {c: i for i, c in enumerate(union["columns"])}
    pop = {r[col["pcode"]]: r[col["population"]] for r in union["rows"]}
    shapes = gpd.read_file(ROOT / "data/boundaries/bangladesh-unions.topojson").set_crs(4326, allow_override=True).to_crs(UTM)
    shapes["geometry"] = shapes.make_valid()
    x0, y0, x1, y1 = shapes.total_bounds
    gx, gy = np.meshgrid(np.arange(x0 + 500, x1, 1000), np.arange(y0 + 500, y1, 1000))
    cells = gpd.GeoDataFrame(geometry=gpd.points_from_xy(gx.ravel(), gy.ravel()), crs=UTM)
    cells = gpd.sjoin(cells, shapes[["pcode", "geometry"]], predicate="within")
    cells = cells[~cells.index.duplicated()]
    small = shapes[~shapes.pcode.isin(cells.pcode)]
    codes = np.concatenate([cells.pcode.values, small.pcode.values])
    points = np.concatenate([np.column_stack([cells.geometry.x, cells.geometry.y]),
                             np.column_stack([small.representative_point().x, small.representative_point().y])])
    count = Counter(codes)
    weight = np.array([pop[c] / count[c] for c in codes])
    return points, weight, np.array([c[:6] for c in codes])


def main():
    warnings.filterwarnings("ignore")
    with (ROOT / "data/osm/hospital-candidates.csv").open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    if len({r["osm_id"] for r in rows}) != len(rows) or {r["review"] for r in rows} - {"include", "exclude"}:
        raise SystemExit("Candidate file has repeated ids or an unknown review value")
    keep = [r for r in rows if r["review"] == "include"]
    dghs = json.loads((ROOT / "data/access/points.json").read_text(encoding="utf-8"))
    bit = dghs["bits"]["any_hospital"]
    hospitals = [(p[0], p[1]) for p in dghs["rows"] if p[2] & bit]
    grid, weight, district = population_grid()
    before = cKDTree(xy(*zip(*hospitals))).query(grid)[0] <= 5000
    after = before | (cKDTree(xy([float(r["lon"]) for r in keep], [float(r["lat"]) for r in keep])).query(grid)[0] <= 5000)
    share = lambda m, s=slice(None): float(100 * (weight[s] * m[s]).sum() / weight[s].sum())  # noqa: E731
    names = {a["pcode"]: a["name"] for a in json.loads((ROOT / "data/access/areas-district.json").read_text(encoding="utf-8"))["areas"]}
    points_in = Counter(r["district"] for r in keep)
    gains = []
    for code, name in sorted(names.items()):
        s = district == code
        gains.append({"pcode": code, "name": name, "added": points_in.get(name, 0), "before": round(share(before, s), 1), "after": round(share(after, s), 1),
                      "gain": round(share(after, s) - share(before, s), 1)})
    result = {
        "source": "OpenStreetMap contributors, HOT health facilities export for Bangladesh, snapshot 2026-12-01", "licence": "ODbL 1.0",
        "candidates": len(rows), "included": len(keep), "excluded": dict(Counter(r["reason"] for r in rows if r["review"] == "exclude").most_common()),
        "within5": {"before": round(share(before), 1), "after": round(share(after), 1), "gain": round(share(after) - share(before), 1),
                    "people": int(round((weight * (after & ~before)).sum(), -4))},
        "districts": gains,
        "columns": ["lon", "lat", "name", "osm_id", "tag", "district"],
        "rows": [[round(float(r["lon"]), 5), round(float(r["lat"]), 5), r["name"], r["osm_id"], r["osm_tag"], r["district"]] for r in keep],
    }
    (ROOT / "data/osm/additions.json").write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print({k: result[k] for k in ("candidates", "included", "excluded", "within5")})
    print(sorted(gains, key=lambda g: -g["gain"])[:10])


if __name__ == "__main__":
    main()
