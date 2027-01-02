"""Hospital equity score by district: scarcity and within-district unevenness of DGHS listings.

The idea follows the Care Resource Equity Score (CaRES) of Ahn (https://github.com/YoonjungAhn/Care-Resource-Equity-Score-CaRES),
written for care workers in US counties: score = z(Gini) - z(location quotient). This is an independent implementation
for Bangladesh; no CaRES code is used.

For each of the 64 districts:
  LQ     listings per person divided by the national rate (below 1 = scarcer than the country)
  Gini   population-weighted Gini coefficient of listings per person between the district's upazilas
  score  z(Gini) - z(LQ) across districts; higher = scarcer and more uneven
Clusters use the study's own Moran and LISA functions. The sensitivity block recomputes the score in other ways.

    python3 scripts/build_equity_score.py      # needs numpy, scipy, geopandas; writes data/access/equity-score.json and .csv
"""
import csv
import importlib.util
import json
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
from scipy.stats import spearmanr

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
spec = importlib.util.spec_from_file_location("build_access", ROOT / "scripts/build_access.py")
access = importlib.util.module_from_spec(spec)
spec.loader.exec_module(access)

SEED, DRAWS = 20221, 999
CLASSES = ("any_hospital", "public_hospital", "primary_care")


def load(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def gini(count, people):
    """Population-weighted Gini of count per person; None when there is nothing to distribute."""
    count, people = np.asarray(count, float), np.asarray(people, float)
    if count.sum() == 0 or len(count) < 2:
        return float("nan")
    order = np.argsort(count / people, kind="stable")
    x = np.r_[0, np.cumsum(people[order]) / people.sum()]
    y = np.r_[0, np.cumsum(count[order]) / count.sum()]
    return float(1 - np.sum(np.diff(x) * (y[1:] + y[:-1])))


def z(values):
    values = np.asarray(values, float)
    return (values - values.mean()) / values.std(ddof=1)


def main():
    districts, upazilas = load("data/access/areas-district.json"), load("data/access/areas-upazila.json")
    union = load("data/access/areas-union.json")
    col = {c: i for i, c in enumerate(union["columns"])}
    rows = sorted(districts["areas"], key=lambda d: d["pcode"])
    inside = {d["pcode"]: [u for u in upazilas["areas"] if u["parent"] == d["pcode"]] for d in rows}
    unions = {d["pcode"]: [r for r in union["rows"] if r[col["pcode"]].startswith(d["pcode"])] for d in rows}
    people = np.array([d["population"] for d in rows], float)
    shapes = gpd.read_file(ROOT / "data/boundaries/bangladesh-districts.geojson").set_index("pcode")
    nbrs = access.neighbours([shapes.geometry[d["pcode"]] for d in rows])

    out = {d["pcode"]: {"pcode": d["pcode"], "name": d["name"], "division": d["parent_name"], "population": d["population"]} for d in rows}
    summary = {}
    for k, key in enumerate(CLASSES):
        count = np.array([d["counts"][key] for d in rows], float)
        lq = (count / people) / (count.sum() / people.sum())
        g = np.array([gini([u["counts"][key] for u in inside[d["pcode"]]], [u["population"] for u in inside[d["pcode"]]]) for d in rows])
        score = z(g) - z(lq)
        rng = np.random.default_rng([SEED, k])
        expected, p = [], []
        for d, observed in zip(rows, g):
            pop = np.array([u["population"] for u in inside[d["pcode"]]], float)
            total = sum(u["counts"][key] for u in inside[d["pcode"]])
            sims = np.array([gini(c, pop) for c in rng.multinomial(total, pop / pop.sum(), DRAWS)])
            expected.append(sims.mean())
            p.append((1 + int((sims >= observed - 1e-12).sum())) / (DRAWS + 1))
        moran, label = access.moran(score, nbrs, np.random.default_rng(SEED))
        half = float(np.median(g))
        kind = [("equitable" if b < half else "concentrated") if a >= 1 else ("even_scarcity" if b < half else "uneven_scarcity") for a, b in zip(lq, g)]
        for i, d in enumerate(rows):
            out[d["pcode"]][key] = {"count": int(count[i]), "lq": round(float(lq[i]), 3), "gini": round(float(g[i]), 3), "gini_chance": round(expected[i], 3),
                                    "p_uneven": round(p[i], 3), "score": round(float(score[i]), 2), "type": kind[i], "lisa": label[i]}
        top = set(np.argsort(-score)[:10])
        summary[key] = {"gini_median": round(half, 3), "gini_chance_median": round(float(np.median(expected)), 3), "more_uneven_than_chance": int(sum(v < 0.05 for v in p)),
                        "types": {t: kind.count(t) for t in ("equitable", "concentrated", "even_scarcity", "uneven_scarcity")}, "moran": moran}
        if key == "any_hospital":
            at = "any_hospital"
            gu = np.array([gini([r[col[at]] for r in unions[d["pcode"]]], [max(r[col["population"]], 1) for r in unions[d["pcode"]]]) for d in rows])
            other = {"union_gini": z(gu) - z(lq), "log_lq": z(g) - z(np.log(lq)), "gini_minus_chance": z(g - np.array(expected)) - z(lq)}
            summary[key]["sensitivity"] = {name: {"rho": round(float(spearmanr(v, score)[0]), 2), "top10_kept": len(top & set(np.argsort(-v)[:10]))} for name, v in other.items()}
            near = np.array([d["within"]["any_hospital"]["5"] for d in rows], float)
            summary[key]["rho_within5"] = round(float(spearmanr(score, near)[0]), 2)
            summary[key]["rho_lq_gini"] = round(float(spearmanr(lq, g)[0]), 2)
            for i, d in enumerate(rows):
                out[d["pcode"]][key]["score_union"] = round(float(other["union_gini"][i]), 2)
    result = {"generatedAt": districts["generatedAt"], "method": "z(Gini across upazilas) - z(location quotient), after CaRES (Ahn)", "permutations": access.PERMUTATIONS,
              "draws": DRAWS, "summary": summary, "districts": list(out.values())}
    (ROOT / "data/access/equity-score.json").write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    with (ROOT / "data/access/equity-score.csv").open("w", newline="", encoding="utf-8") as handle:
        w = csv.writer(handle, lineterminator="\n")
        fields = ("count", "lq", "gini", "gini_chance", "p_uneven", "score", "type", "lisa")
        w.writerow(["pcode", "district", "division", "population"] + [f"{k}_{f}" for k in CLASSES for f in fields])
        for d in out.values():
            w.writerow([d["pcode"], d["name"], d["division"], d["population"]] + [d[k][f] for k in CLASSES for f in fields])
    return result


if __name__ == "__main__":
    main()
