"""The research article must match the data files, and the equity score must follow from the published counts."""
import json
import statistics
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
load = lambda p: json.loads((ROOT / "data" / p).read_text(encoding="utf-8"))


class ResearchArticle(unittest.TestCase):
    def test_page_is_current(self):
        run = subprocess.run([sys.executable, "scripts/build_research.py", "--check"], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(run.returncode, 0, run.stderr)

    def test_equity_score_from_counts(self):
        districts = {d["pcode"]: d for d in load("access/areas-district.json")["areas"]}
        inside = {p: [u for u in load("access/areas-upazila.json")["areas"] if u["parent"] == p] for p in districts}
        rows = load("access/equity-score.json")["districts"]
        self.assertEqual(len(rows), 64)
        people, total = sum(d["population"] for d in districts.values()), sum(d["counts"]["any_hospital"] for d in districts.values())

        def gini(units):
            units = sorted(units, key=lambda u: u[0] / u[1])
            c, p, x, y, area = sum(u[0] for u in units), sum(u[1] for u in units), 0, 0, 0
            for count, pop in units:
                area += (pop / p) * (2 * y + count / c)
                x, y = x + pop / p, y + count / c
            return 1 - area

        lq = [districts[r["pcode"]]["counts"]["any_hospital"] / districts[r["pcode"]]["population"] / (total / people) for r in rows]
        g = [gini([(u["counts"]["any_hospital"], u["population"]) for u in inside[r["pcode"]]]) for r in rows]
        z = lambda v: [(i - statistics.mean(v)) / statistics.stdev(v) for i in v]
        for r, a, b in zip(rows, z(g), z(lq)):
            self.assertAlmostEqual(r["any_hospital"]["score"], a - b, delta=0.006, msg=r["name"])

    def test_figures_use_the_published_results(self):
        fig, areas = load("research/figures.json"), {a["pcode"]: a for a in load("access/areas-upazila.json")["areas"]}
        self.assertEqual(len(fig["upazila"]["codes"]), 544)
        self.assertTrue(all(fig["upazila"]["d"]) and all(fig["district"]["d"]))
        for code, value in zip(fig["upazila"]["codes"], fig["upazila"]["any5"]):
            self.assertEqual(value, areas[code]["within"]["any_hospital"]["5"])


if __name__ == "__main__":
    unittest.main()
