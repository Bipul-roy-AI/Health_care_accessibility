"""Figure data for the research article (research.html): map shapes as SVG paths and the values drawn in each figure.

Reads the published results in data/ and writes data/research/figures.json. The registry totals are copied from
data/statistics/summary.json when this script runs, so the article describes one fixed snapshot and the nightly registry
update does not change it. Maps use Web Mercator, like the flood images, scaled to 1,000 units of width.

    python3 scripts/build_research_figures.py      # needs numpy, geopandas, shapely 2.1 or later
"""
import json
from pathlib import Path

import geopandas as gpd
import numpy as np
import shapely

ROOT = Path(__file__).resolve().parents[1]
WIDTH = 1000
load = lambda p: json.loads((ROOT / "data" / p).read_text(encoding="utf-8"))


def main():
    ups = gpd.read_file(ROOT / "data/boundaries/bangladesh-upazilas.geojson").to_crs(3857)
    ups["geometry"] = shapely.coverage_simplify(shapely.make_valid(ups.geometry.values), 700)
    x0, y0, x1, y1 = ups.total_bounds
    k = WIDTH / (x1 - x0)
    height = round((y1 - y0) * k)
    px = lambda x, y: (round((x - x0) * k), round((y1 - y) * k))

    def path(geom, min_area=6e5):
        out = []
        for poly in getattr(geom, "geoms", [geom]):
            if poly.geom_type != "Polygon" or (poly.area < min_area and len(getattr(geom, "geoms", [1])) > 1):
                continue
            for ring in [poly.exterior, *poly.interiors]:
                pts, last = [], None
                for x, y in ring.coords:
                    p = px(x, y)
                    if p != last:
                        pts.append(p)
                        last = p
                if len(pts) > 3:
                    d, (cx, cy) = f"M{pts[0][0]} {pts[0][1]}l", pts[0]
                    steps = []
                    for x, y in pts[1:-1]:
                        steps.append(f"{x - cx} {y - cy}")
                        cx, cy = x, y
                    out.append(d + " ".join(steps) + "z")
        return "".join(out)

    def dissolve(codes):
        # Closing by 300 m removes slivers left where the published polygons do not quite touch.
        merged = ups.assign(key=codes).dissolve("key").geometry
        return merged.buffer(300).buffer(-300)

    A = {lv: {a["pcode"]: a for a in load(f"access/areas-{lv}.json")["areas"]} for lv in ("division", "district", "upazila")}
    up_codes = sorted(A["upazila"])
    shapes = ups.set_index("pcode").geometry
    dis = dissolve(ups["pcode"].map(lambda p: A["upazila"][p]["parent"]))
    div = dissolve(ups["pcode"].map(lambda p: A["district"][A["upazila"][p]["parent"]]["parent"]))
    dis_codes, div_codes = sorted(A["district"]), sorted(A["division"])

    travel, floods, equity = load("access/travel.json"), load("access/floods.json"), load("access/equity-score.json")
    atlas = {a["pcode"]: a for a in load("atlas/areas-district.json")["areas"]}
    osm, stats, sources = load("osm/additions.json"), load("statistics/summary.json"), load("statistics/sources.json")
    summary, distance, quality = load("access/summary.json"), load("atlas/distance.json"), load("atlas/location-quality.json")
    baseline, overlays = load("accessibility/baseline/manifest.json"), load("floods/overlays.json")

    def per(level, table, codes):
        index = {p: i for i, p in enumerate(table[level]["pcodes"])}
        return lambda values: [values[index[p]] for p in codes]

    def level_values(level, codes):
        a = [A[level][p] for p in codes]
        t, f = per(level, travel["per_area"], codes), per(level, floods["per_area"], codes)
        tr, fl = travel["per_area"][level]["travel"], floods["per_area"][level]
        pop = np.array([v["population"] for v in a], float)
        lost = lambda e, c: [round(100 * v / p, 1) if p else None for v, p in zip(f(fl[e][c]), pop)]
        out = {
            "name": [v["name"] for v in a], "population": [v["population"] for v in a], "density": [v["density"] for v in a],
            "public5": [v["within"]["public_hospital"]["5"] for v in a], "any5": [v["within"]["any_hospital"]["5"] for v in a],
            "primary2": [v["within"]["primary_care"]["2"] for v in a], "blood20": [v["within"]["blood_bank"]["20"] for v in a],
            "min_any": t(tr["any_hospital"]["mean_min"]), "min_public": t(tr["public_hospital"]["mean_min"]),
            "min_primary": t(tr["primary_care"]["mean_min"]), "min_blood": t(tr["blood_bank"]["mean_min"]),
            "years_flooded": f(fl["years_flooded_mean"]), "cc": [v.get("union_people_per_cc") for v in a],
            **{f"lost_{e}": lost(e, "lost_hospital") for e in ("f2019_07", "f2020_07", "f2022_06", "f2024_08")},
            **{key: [round(per_head * count(v) / v["population"], 4) if v["population"] else None for v in a] for key, per_head, count in (
                ("rate_any", 1e5, lambda v: v["counts"]["any_hospital"]), ("rate_public", 1e5, lambda v: v["counts"]["public_hospital"]),
                ("rate_primary", 1e5, lambda v: v["counts"]["primary_care"]), ("beds_public", 1e4, lambda v: v["beds"].get("public", 0)))},
        }
        return out, a

    upv, upa = level_values("upazila", up_codes)
    upv["district"] = [v["district"] for v in upa]
    for m in ("within5_public_hospital", "within5_any_hospital", "rate_any_hospital", "rate_primary_care"):
        upv["lisa_" + m] = [v["lisa"][m] for v in upa]
    for s in ("literacy7", "female_literacy7", "internet5", "mobile15_female", "basic_sanitation", "ethnic_pct"):
        upv[s] = [v["socio"][s] for v in upa]
    div_v, _ = level_values("division", div_codes)
    dv, _ = level_values("district", dis_codes)
    dv["division"] = [A["district"][p]["parent_name"] for p in dis_codes]
    eq = {d["pcode"]: d["any_hospital"] for d in equity["districts"]}
    for key in ("lq", "gini", "score", "lisa", "type"):
        dv[key] = [eq[p][key] for p in dis_codes]
    dv["flagged"] = [round(100 * atlas[p]["registry"]["flagged"] / atlas[p]["registry"]["published"], 1) for p in dis_codes]
    gain = {d["pcode"]: d for d in osm["districts"]}
    dv["osm_gain"] = [gain[p]["gain"] for p in dis_codes]


    def dots(rows, step=2):
        pts = gpd.GeoSeries(gpd.points_from_xy([r[0] for r in rows], [r[1] for r in rows]), crs=4326).to_crs(3857)
        seen = sorted({(round((p.x - x0) * k / step) * step, round((y1 - p.y) * k / step) * step) for p in pts})
        return "".join(f"M{x} {y}h0" for x, y in seen)

    points = load("access/points.json")
    bit = points["bits"]
    pick = lambda want, without=0: [r for r in points["rows"] if r[2] & want and not r[2] & without]

    def image(layer):
        (s, w), (n, e) = overlays["layers"][layer]["bounds"]
        c = gpd.GeoSeries(gpd.points_from_xy([w, e], [s, n]), crs=4326).to_crs(3857)
        return [round(float(v), 1) for v in ((c[0].x - x0) * k, (y1 - c[1].y) * k, (c[1].x - c[0].x) * k, (c[1].y - c[0].y) * k)]

    group = lambda g: {"count": stats["groups"][g]["national"]["count"], "ownership": stats["groups"][g]["national"]["ownership"]}
    types = sorted(stats["groups"]["all"]["national"]["types"].items(), key=lambda v: -v[1])
    km100 = 100000 * k / float(np.cos(np.radians(23.7)))  # 100 km on the ground at the middle of the map
    result = {
        "generatedAt": summary["generatedAt"], "registryAt": stats["datasetUpdatedAt"], "width": WIDTH, "height": height, "km100": round(km100, 1),
        "upazila": {"codes": up_codes, "d": [path(shapes[p]) for p in up_codes], **upv},
        "district": {"codes": dis_codes, "d": [path(dis[p]) for p in dis_codes], **dv},
        "division": {"codes": div_codes, "d": [path(div[p]) for p in div_codes],
                     "label": [list(px(div[p].representative_point().x, div[p].representative_point().y)) for p in div_codes], **div_v,
                     "hospitals": [A["division"][p]["counts"]["any_hospital"] for p in div_codes]},
        "points": {"hospital": dots(pick(bit["any_hospital"], bit["public_hospital"])), "public": dots(pick(bit["public_hospital"])), "primary": dots(pick(bit["primary_care"])),
                   "osm": dots([r[:2] for r in osm["rows"]], 1)},
        "images": {e: image(e) for e in ("frequency", *(v["id"] for v in floods["events"]))},
        "image_legend": {"frequency": overlays["legend"]["frequency"], "event": overlays["legend"]["event"]},
        "curves": {"people": {c: summary["national"]["access"][c]["curve"] for c in ("public_hospital", "any_hospital", "primary_care", "blood_bank")},
                   "land": {c: distance["national"][c]["curve"] for c in ("public_hospital", "any_hospital", "primary_care")},
                   "travel": {c: travel["national"][c]["curve"] for c in ("public_hospital", "any_hospital", "primary_care", "blood_bank")}},
        "lorenz": {lv: {c: v["lorenz"] for c, v in m.items() if c != "rate_community_clinic"} for lv, m in summary["inequality"].items()},
        "gini": {lv: {c: v["gini"] for c, v in m.items()} for lv, m in summary["inequality"].items()},
        "correlations": {y: {x: c["rho"] for x, c in row.items()} for y, row in summary["correlations"].items()},
        "floods": {"years": [[y["year"], y["flooded_km2"], y["people_in_flooded_cells"], y["people_losing_access"]["any_hospital"], y["people_losing_access"]["primary_care"]] for y in floods["years"]],
                   "events": [{"id": e["id"], "when": e["when"], "km2": e["flooded_km2"], "people": e["people_in_flooded_cells"], "hospital": e["people_losing_access"]["any_hospital"],
                               "primary": e["people_losing_access"]["primary_care"]} for e in floods["events"]]},
        "system": {"health": sources["health"], "groups": {g: group(g) for g in ("hospitals", "publicHospitals", "privateClinics", "bloodBanks", "diagnostics", "communityClinics", "all")},
                   "types": types[:10], "type_count": len(types), "registry": stats["registryTotal"], "active": stats["activeTotal"],
                   "tiers": [[r["tier"], r["active"], r["eligible_coordinates"]] for r in baseline["national"]]},
        "quality": {"usable": quality["usable"], "flagged": quality["flagged"], **quality["coordinate_status"]},
    }
    out = ROOT / "data/research"
    out.mkdir(exist_ok=True)
    (out / "figures.json").write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return {k2: len(json.dumps(v)) for k2, v in result.items()}


if __name__ == "__main__":
    main()
