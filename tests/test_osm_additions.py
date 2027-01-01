"""The OpenStreetMap additions stay consistent with the review file and apart from the DGHS data."""
import csv
import json
import unittest
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class OsmAdditionsTest(unittest.TestCase):
    def setUp(self):
        with (ROOT / "data/osm/hospital-candidates.csv").open(encoding="utf-8") as f:
            self.rows = list(csv.DictReader(f))
        self.out = json.loads((ROOT / "data/osm/additions.json").read_text(encoding="utf-8"))

    def test_layer_matches_review(self):
        keep = {r["osm_id"] for r in self.rows if r["review"] == "include"}
        self.assertEqual({r[3] for r in self.out["rows"]}, keep)
        self.assertEqual(self.out["candidates"], len(self.rows))
        self.assertTrue(all(r["reason"] for r in self.rows if r["review"] == "exclude"))
        self.assertEqual(sum(d["added"] for d in self.out["districts"]), len(keep))
        self.assertEqual(self.out["excluded"], dict(Counter(r["reason"] for r in self.rows if r["review"] == "exclude")))

    def test_not_merged_into_dghs(self):
        points = (ROOT / "data/access/points-names.json").read_text(encoding="utf-8")
        self.assertNotIn("openstreetmap", points.lower())


if __name__ == "__main__":
    unittest.main()
