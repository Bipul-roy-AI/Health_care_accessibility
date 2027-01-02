"""Build research.html, the research article, from scripts/research_text.py and the published result files.

Numbers in the text and tables are read from the data files and written in English and Bangla, so the article cannot
drift from the results. Standard library only.

    python3 scripts/build_research.py            # write research.html
    python3 scripts/build_research.py --check    # fail if research.html is out of date
"""
import argparse
import html
import json
import re
from collections import Counter
from datetime import datetime
from pathlib import Path

import research_text as text

ROOT = Path(__file__).resolve().parents[1]
load = lambda p: json.loads((ROOT / "data" / p).read_text(encoding="utf-8"))
DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")
MONTHS = "জানুয়ারি ফেব্রুয়ারি মার্চ এপ্রিল মে জুন জুলাই আগস্ট সেপ্টেম্বর অক্টোবর নভেম্বর ডিসেম্বর".split()
bn_digits = lambda s: str(s).translate(DIGITS)
NAMES_BN = {a or b: c for a, b, c in re.findall(r"""(?:"([^"]+)"|(?<![\w'])(\w+)): '([^']+)'""", (ROOT / "names-bn.js").read_text(encoding="utf-8"))}


class Num:
    """A number shown with a fixed number of decimals; Bangla uses lakh grouping, as toLocaleString('bn-BD') does."""

    def __init__(self, value, digits=0):
        self.en = f"{value:,.{digits}f}"
        whole, _, frac = f"{abs(value):.{digits}f}".partition(".")
        head, tail = whole[:-3], whole[-3:]
        groups = [tail]
        while head:
            groups.insert(0, head[-2:])
            head = head[:-2]
        self.bn = bn_digits(("-" if value < 0 else "") + ",".join(groups) + ("." + frac if frac else ""))


class Name:
    def __init__(self, english):
        self.en, self.bn = english, NAMES_BN.get(english, english)
        w = self.bn  # Bangla locative: ঢাকা -> ঢাকায়, রাজশাহী -> রাজশাহীতে, সিলেট -> সিলেটে
        self.at = w + ("-এ" if not re.search(r"[\u0980-\u09FF]$", w) else "য়" if w.endswith("া") else "তে" if re.search(r"[িীুূেৈোৌ]$", w) else "ে")


class Pair:
    def __init__(self, en, bn):
        self.en, self.bn = en, bn


def date(iso):
    d = datetime.fromisoformat(iso)
    return Pair(f"{d.day} {d:%B} {d.year}", f"{bn_digits(d.day)} {MONTHS[d.month - 1]} {bn_digits(d.year)}")


S, T, F, E = load("access/summary.json"), load("access/travel.json"), load("access/floods.json"), load("access/equity-score.json")
FIG, Q, DIST, OSM = load("research/figures.json"), load("atlas/location-quality.json"), load("atlas/distance.json"), load("osm/additions.json")
OVER, BASE, SRC = load("floods/overlays.json"), load("accessibility/baseline/manifest.json"), load("statistics/sources.json")
DIV, DIS, UPZ = (load(f"access/areas-{k}.json")["areas"] for k in ("division", "district", "upazila"))
ACC, NAT = S["national"]["access"], S["national"]
RATE = lambda count, people, per=1e5: per * count / people


def values():
    v, n = {}, Num
    people = NAT["population"]
    hosp, pub = (sum(d["counts"][k] for d in DIV) for k in ("any_hospital", "public_hospital"))
    sysd, health, match = FIG["system"], FIG["system"]["health"], S["matching"]
    by = {d["name"]: d for d in DIS}
    upz = {(u["district"], u["name"]): u for u in UPZ}
    low_high = lambda rows, key: (min(rows, key=key), max(rows, key=key))

    def span(prefix, rows, key, digits):
        lo, hi = low_high(rows, key)
        v.update({f"{prefix}_lo": n(key(lo), digits), f"{prefix}_lo_n": Name(lo["name"]), f"{prefix}_hi": n(key(hi), digits), f"{prefix}_hi_n": Name(hi["name"])})

    v.update(pop=n(people), registry=n(sysd["registry"]), active=n(sysd["active"]), hosp=n(hosp), pub=n(pub), bb=n(sysd["groups"]["bloodBanks"]["count"]))
    span("den", DIS, lambda d: d["density"], 0)
    v.update(n_pub=n(ACC["public_hospital"]["points"]), n_oth=n(ACC["any_hospital"]["points"] - ACC["public_hospital"]["points"]), n_pri=n(ACC["primary_care"]["points"]))
    factors = S["adjustment"]["division_factors"].values()
    cu, us = match["census_upazilas"], match["union_population_share"]
    v.update(f_lo=n(min(factors), 3), f_hi=n(max(factors), 3), m_exact=n(cu["exact"]), m_spell=n(cu["spelling"]), m_other=n(cu["parent"] + cu["rename"] + cu["approximate"]),
             u_named=n(us["census"] + us["census+"] + us["paurashava"], 1), u_est=n(us["estimated"], 1))
    # System
    beds = health["functionalBedsUnderDGHS"] + health["privateRegisteredHospitalBeds"]
    own = sysd["groups"]["hospitals"]
    fill = lambda k: 100 * health[k]["existing"] / health[k]["sanctioned"]
    tiers = {r["tier"]: r for r in BASE["national"]}
    v.update(h_gov=n(health["governmentHospitalsUnderDGHS"]), h_priv=n(health["privateRegisteredHospitalsClinics"]), h_diag=n(health["privateRegisteredDiagnosticCentres"]),
             beds_priv=n(health["privateRegisteredHospitalBeds"]), beds_all=n(beds), beds_share=n(100 * health["privateRegisteredHospitalBeds"] / beds, 1), beds_rate=n(1e4 * beds / people, 1),
             doc_fill=n(fill("doctorsUnderDGHS"), 1), tech_fill=n(fill("medicalTechnologistsUnderDGHS"), 1), own_miss=n(100 * own["ownership"]["Not reported"] / own["count"], 1),
             cc_share=n(100 * tiers["community"]["active"] / sum(r["active"] for r in tiers.values()), 1))
    # Provision
    v["rate_any"] = n(RATE(hosp, people), 2)
    rate = lambda k: (lambda d: RATE(d["counts"][k], d["population"]))
    span("ra", DIS, rate("any_hospital"), 2)
    span("rc", DIS, rate("primary_care"), 2)
    two = sorted(DIS, key=rate("public_hospital"))[:2]
    v.update(rp_lo=n(rate("public_hospital")(two[0]), 2), rp_lo_n=Name(two[0]["name"]), rp_lo2=n(rate("public_hospital")(two[1]), 2), rp_lo2_n=Name(two[1]["name"]))
    dv = {d["name"]: d for d in DIV}
    share = lambda names, f: 100 * sum(f(dv[x]) for x in names) / sum(map(f, DIV))
    low = ("Sylhet", "Mymensingh", "Rangpur")
    v.update(sh_dhk_p=n(share(["Dhaka"], lambda d: d["population"]), 1), sh_dhk_h=n(share(["Dhaka"], lambda d: d["counts"]["any_hospital"]), 1),
             sh_low_p=n(share(low, lambda d: d["population"]), 1), sh_low_h=n(share(low, lambda d: d["counts"]["any_hospital"]), 1))
    # Distance
    w = lambda k, r: n(ACC[k]["within"][r], 1)
    v.update(pub5=w("public_hospital", "5"), any5=w("any_hospital", "5"), pri2=w("primary_care", "2"), pri5=w("primary_care", "5"), blood20=w("blood_bank", "20"),
             pub5m=n(ACC["public_hospital"]["people_within"]["5"] / 1e6, 1), any5m=n(ACC["any_hospital"]["people_within"]["5"] / 1e6, 1),
             md_p=n(ACC["public_hospital"]["median_km"], 1), md_l=n(DIST["national"]["public_hospital"]["median_km"], 1))
    near = sorted(DIS, key=lambda d: d["within"]["any_hospital"]["5"])
    expected = ["Rangamati", "Bandarban", "Khagrachari", "Netrakona", "Sunamganj"]
    assert [d["name"] for d in near[:5]] == expected and near[-1]["name"] == "Dhaka", "the districts named in the distance section have changed"
    v.update({f"a5_{i + 1}": n(d["within"]["any_hospital"]["5"], 1) for i, d in enumerate(near[:5])}, a5_hi=n(near[-1]["within"]["any_hospital"]["5"], 1))
    # Travel
    tn = T["national"]
    up_i = {p: i for i, p in enumerate(T["per_area"]["upazila"]["pcodes"])}
    u60 = lambda d, u: n(T["per_area"]["upazila"]["travel"]["any_hospital"]["within"]["60"][up_i[upz[d, u]["pcode"]]], 1)
    v.update(any60=n(tn["any_hospital"]["within"]["60"], 1), t_any=n(tn["any_hospital"]["median_min"], 1), t_pub=n(tn["public_hospital"]["median_min"], 1), t_pri=n(tn["primary_care"]["median_min"], 1),
             pri60=n(tn["primary_care"]["within"]["60"], 1), bb60=n(tn["blood_bank"]["within"]["60"], 1), barkal60=u60("Rangamati", "Barkal"), u60_2=u60("Rangamati", "Belai Chhari"),
             u60_3=u60("Rangamati", "Baghai Chhari"), u60_6=u60("Bandarban", "Thanchi"), u60_m=u60("Kishoreganj", "Mithamain"))
    # Floods
    ev, fq = {e["id"]: e for e in F["events"]}, F["frequency"]["people_flooded_ge"]
    fi = {lv: {p: i for i, p in enumerate(F["per_area"][lv]["pcodes"])} for lv in ("district", "upazila")}
    lost = lambda e, a, lv="district": n(100 * F["per_area"][lv][e]["lost_hospital"][fi[lv][a["pcode"]]] / a["population"], 1)
    years = lambda a, lv: n(F["per_area"][lv]["years_flooded_mean"][fi[lv][a["pcode"]]], 1)
    e20, road = ev["f2020_07"], OVER["layers"]["f2020_07"]["roads_flooded_km"]
    assert max(F["years"], key=lambda y: y["flooded_km2"])["year"] == 2007
    v.update(fl1=n(fq["1"], 1), fl5=n(fq["5"], 1), fl10=n(fq["10"], 1), yf_sun=years(by["Sunamganj"], "district"), yf_kha=years(upz["Netrakona", "Khaliajuri"], "upazila"),
             e20_km=n(e20["flooded_km2"]), e20_p=n(e20["people_in_flooded_cells"] / 1e6, 1), e20_h=n(e20["facilities_flooded"]["any_hospital"]),
             lost20m=n(e20["people_losing_access"]["any_hospital"] / 1e6, 1), lost20p=n(e20["people_losing_access"]["primary_care"] / 1e6, 1), road20=n(sum(road[k] for k in "123")), rail20=n(road["4"]),
             l20_j=lost("f2020_07", by["Jamalpur"]), l20_h=lost("f2020_07", by["Habiganj"]), l20_m=lost("f2020_07", by["Manikganj"]), l20_a=lost("f2020_07", upz["Naogaon", "Atrai"], "upazila"),
             l22_h=lost("f2022_06", by["Habiganj"]), l22_s=lost("f2022_06", by["Sylhet"]), e24_h=n(ev["f2024_08"]["facilities_flooded"]["any_hospital"]), e22_h=n(ev["f2022_06"]["facilities_flooded"]["any_hospital"]))
    # Inequality and clusters
    g = S["inequality"]["upazila"]
    v.update(g_any=n(g["rate_any_hospital"]["gini"], 2), g_pri=n(g["rate_primary_care"]["gini"], 2), g_pub=n(g["rate_public_hospital"]["gini"], 2), g_bed=n(g["beds_public"]["gini"], 2), q_any=n(g["rate_any_hospital"]["q5_q1"], 1))
    m = S["moran"]["within5_any_hospital"]
    v.update(mi_any=n(m["I"], 2), ll_any=n(m["counts"]["LL"]))
    # Equity score
    eq = sorted(E["districts"], key=lambda d: -d["any_hospital"]["score"])
    assert [d["name"] for d in eq[:3]] == ["Mymensingh", "Habiganj", "Sunamganj"], "the districts named in the equity section have changed"
    h = {d["name"]: d["any_hospital"] for d in eq}
    uneven = sorted(h, key=lambda k: -h[k]["gini"])
    assert uneven[:2] == ["Rangpur", "Mymensingh"] and min(h, key=lambda k: h[k]["lq"]) == "Sunamganj" and h["Gaibandha"]["type"] == "even_scarcity"
    es = E["summary"]["any_hospital"]
    high = [Name(d["name"]) for d in eq if d["any_hospital"]["lisa"] == "HH"]
    assert len(high) == 12
    mym = [u for u in UPZ if u["district"] == "Mymensingh"]
    v.update(s1=n(h["Mymensingh"]["score"], 2), s2=n(h["Habiganj"]["score"], 2), s3=n(h["Sunamganj"]["score"], 2), lq1=n(h["Mymensingh"]["lq"], 2), gi1=n(h["Mymensingh"]["gini"], 2), lq3=n(h["Sunamganj"]["lq"], 2),
             gi3=n(h["Sunamganj"]["gini"], 2), girp=n(h["Rangpur"]["gini"], 2), eq_i=n(es["moran"]["I"], 2), ty_u=n(es["types"]["uneven_scarcity"]), ty_e=n(es["types"]["even_scarcity"]),
             ty_c=n(es["types"]["concentrated"]), ty_q=n(es["types"]["equitable"]), eq_ch=n(es["more_uneven_than_chance"]), eq_keep=n(es["sensitivity"]["union_gini"]["top10_kept"]), eq_rho=n(es["sensitivity"]["union_gini"]["rho"], 2),
             eq_hh=Pair(", ".join(x.en for x in high[:-1]) + " and " + high[-1].en, ", ".join(x.bn for x in high[:-1]) + " ও " + high[-1].bn), gini50=n(sum(x["gini"] > 0.5 for x in h.values())),
             mym_sadar=n(100 * next(u for u in mym if u["name"] == "Mymensingh Sadar")["counts"]["any_hospital"] / sum(u["counts"]["any_hospital"] for u in mym)))
    # Social, primary care, data quality, OpenStreetMap
    c = S["correlations"]
    v.update(c_int=n(c["within5_any_hospital"]["internet5"]["rho"], 2), c_lit=n(c["within5_any_hospital"]["literacy7"]["rho"], 2), c_pri=Pair(f"−{abs(c['rate_primary_care']['internet5']['rho']):.2f}", "−" + bn_digits(f"{abs(c['rate_primary_care']['internet5']['rho']):.2f}")))
    clinics = [u["union_people_per_cc"] for u in UPZ if u["union_people_per_cc"]]
    span("cc", DIV, lambda d: d["union_people_per_cc"], 0)
    v.update(cc_n=n(NAT["union_people_per_cc"]), cc_over=n(sum(x > 9000 for x in clinics)), cc_ups=n(len(clinics)), cc_out=n(sum(x > 25000 for x in clinics)))
    st, fr = Q["coordinate_status"], Q["flag_reasons"]
    worst = max(range(64), key=lambda i: FIG["district"]["flagged"][i])
    v.update(q_use=n(Q["usable"]), q_use_p=n(100 * Q["usable"] / Q["active_records"], 1), q_mis=n(st["missing"]), q_publ=n(Q["published"]), q_flag=n(Q["flagged"]), q_flag_p=n(100 * Q["flagged"] / Q["published"], 1),
             q_out=n(fr["outside recorded district"]), q_shared=n(fr["coordinate shared with facilities in other areas"]), q_hi=n(FIG["district"]["flagged"][worst], 1), q_hi_n=Name(FIG["district"]["name"][worst]),
             q_union=n(100 * tiers["union"]["eligible_coordinates"] / tiers["union"]["active"], 1), q_mis_h=n(hosp - Q["hospitals"]["usable"]))
    top = sorted(OSM["districts"], key=lambda d: -d["gain"])
    v.update(osm_c=n(OSM["candidates"]), osm_i=n(OSM["included"]), osm_g=n(OSM["within5"]["gain"], 1), osm_m=n(OSM["within5"]["people"] / 1e6, 1), osm_1=n(top[0]["gain"], 1), osm_1_n=Name(top[0]["name"]), osm_2=n(top[1]["gain"], 1), osm_2_n=Name(top[1]["name"]))
    v.update(d_access=date(S["generatedAt"]), d_reg=date(FIG["registryAt"]))
    return v


# ---------- Tables: caption, head, rows, source file. Cells are Num, Name, Pair or a plain string. ----------
TOTAL = Pair("Bangladesh", "বাংলাদেশ")
CLASS = {"public_hospital": Pair("Government hospitals", "সরকারি হাসপাতাল"), "any_hospital": Pair("Any hospital", "যেকোনো হাসপাতাল"), "primary_care": Pair("Primary care", "প্রাথমিক সেবা"),
         "uhc": Pair("Upazila health complexes", "উপজেলা স্বাস্থ্য কমপ্লেক্স"), "blood_bank": Pair("Blood banks", "ব্লাড ব্যাংক")}
MEASURE = {"rate_public_hospital": Pair("Government hospitals", "সরকারি হাসপাতাল"), "rate_any_hospital": Pair("All hospitals", "সব হাসপাতাল"), "rate_primary_care": Pair("Primary care", "প্রাথমিক সেবা"),
           "rate_community_clinic": Pair("Community clinics", "কমিউনিটি ক্লিনিক"), "beds_public": Pair("Government beds", "সরকারি শয্যা")}
P = Pair


def tables():
    n, out = Num, {}
    by_pop = sorted(DIV, key=lambda d: -d["population"])
    both = lambda a, b: P(f"{n(a, 1).en} / {n(b, 1).en}", f"{n(a, 1).bn} / {n(b, 1).bn}")
    out["data"] = (P("Data used in the study.", "গবেষণায় ব্যবহৃত তথ্য।"), [P("Data", "তথ্য"), P("Source", "উৎস"), P("Date", "সময়"), P("Used for", "ব্যবহার")], [
        [P("Health facilities", "স্বাস্থ্য প্রতিষ্ঠান"), P('<a href="https://facilityregistry.dghs.gov.bd/" target="_blank" rel="noopener noreferrer">DGHS facility registry</a>', '<a href="https://facilityregistry.dghs.gov.bd/" target="_blank" rel="noopener noreferrer">DGHS প্রতিষ্ঠান রেজিস্ট্রি</a>'), P("November 2026", "নভেম্বর ২০২৬"), P("Counts, locations, ownership, approved beds", "সংখ্যা, অবস্থান, মালিকানা, অনুমোদিত শয্যা")],
        [P("Population and social indicators", "জনসংখ্যা ও সামাজিক সূচক"), P('BBS Population and Housing Census 2022, <a href="https://github.com/unicefbd/bangladesh-population-housing-census-2022" target="_blank" rel="noopener noreferrer">tables via UNICEF Bangladesh</a>', 'বিবিএস জনশুমারি ও গৃহগণনা ২০২২, <a href="https://github.com/unicefbd/bangladesh-population-housing-census-2022" target="_blank" rel="noopener noreferrer">ইউনিসেফ বাংলাদেশের মাধ্যমে</a>'), "2022", P("All per-person results; correlations", "জনপ্রতি সব হিসাব; সহসম্পর্ক")],
        [P("Beds, staff, adjusted population", "শয্যা, জনবল, সমন্বিত জনসংখ্যা"), P("Bangladesh Statistical Yearbook 2025 [[ref:bbs]]", "বাংলাদেশ পরিসংখ্যান বর্ষগ্রন্থ ২০২৫ [[ref:bbs]]"), "2022, 2025", P("National indicators; undercount adjustment", "জাতীয় সূচক; কম গণনার সমন্বয়")],
        [P("Boundaries", "সীমানা"), P("geoBoundaries, from BBS and OCHA [[ref:runfola]]", "geoBoundaries, বিবিএস ও OCHA থেকে [[ref:runfola]]"), "2015", P("Maps, areas, neighbours", "মানচিত্র, এলাকা, প্রতিবেশী")],
        [P("Travel friction", "যাতায়াতের ঘর্ষণ"), P("Malaria Atlas Project [[ref:weiss]]", "ম্যালেরিয়া অ্যাটলাস প্রজেক্ট [[ref:weiss]]"), "2019", P("Travel time, 1 km", "যাতায়াতের সময়, ১ কিমি")],
        [P("Floods", "বন্যা"), P("Global Flood Database [[ref:tellman]]; Sentinel-1 [[ref:torres]]", "গ্লোবাল ফ্লাড ডেটাবেস [[ref:tellman]]; সেন্টিনেল-১ [[ref:torres]]"), "2000–2025", P("Flood frequency and lost access", "বন্যার পৌনঃপুনিকতা ও হারানো সুযোগ")],
        [P("Roads, railways, extra hospitals", "সড়ক, রেলপথ, অতিরিক্ত হাসপাতাল"), P("© OpenStreetMap contributors (ODbL), via Geofabrik and HOT", "© OpenStreetMap contributors (ODbL), Geofabrik ও HOT থেকে"), "2026", P("Flooded roads; sensitivity check", "প্লাবিত সড়ক; সংবেদনশীলতা যাচাই")]], None)
    tier = {"community": P("Community clinics", "কমিউনিটি ক্লিনিক"), "union": P("Union-level facilities", "ইউনিয়ন-স্তরের প্রতিষ্ঠান"), "upazila": P("Upazila health complexes", "উপজেলা স্বাস্থ্য কমপ্লেক্স"), "urban_primary": P("Urban primary care centres", "নগর প্রাথমিক স্বাস্থ্যকেন্দ্র"),
            "secondary": P("District and general hospitals", "জেলা ও জেনারেল হাসপাতাল"), "tertiary": P("Tertiary facilities", "টারশিয়ারি প্রতিষ্ঠান")}
    out["tiers"] = (P("Public care tiers: active listings, rate and published coordinates inside Bangladesh.", "সরকারি সেবা-স্তর: সক্রিয় তালিকা, হার ও দেশের ভেতরে প্রকাশিত স্থানাঙ্ক।"), [P("Care tier", "সেবা-স্তর"), P("Active listings", "সক্রিয় তালিকা"), P("Per 100,000 people", "প্রতি লাখ মানুষে"), P("With coordinate", "স্থানাঙ্ক আছে"), P("% with coordinate", "স্থানাঙ্ক আছে, %")],
                    [[tier[r["tier"]], n(r["active"]), n(r["active_per_100000_bbs_residents"], 2), n(r["eligible_coordinates"]), n(100 * r["eligible_coordinates"] / r["active"], 1)] for r in BASE["national"]], "data/accessibility/baseline/national_availability.csv")
    total = lambda f: sum(map(f, DIV))
    row = lambda name, d: [name, n(d["population"]), n(d["h"]), n(RATE(d["h"], d["population"]), 2), n(d["p"]), n(RATE(d["p"], d["population"]), 2), n(RATE(d["c"], d["population"]), 1), n(RATE(d["b"], d["population"], 1e4), 1)]
    pack = lambda d: {"population": d["population"], "h": d["counts"]["any_hospital"], "p": d["counts"]["public_hospital"], "c": d["counts"]["primary_care"], "b": d["beds"]["public"]}
    packed = [pack(d) for d in DIV]
    out["provision"] = (P("Population and provision by division. Primary care is per 100,000 people and government beds (approved) per 10,000.", "বিভাগ অনুযায়ী জনসংখ্যা ও প্রতিষ্ঠান। প্রাথমিক সেবা প্রতি ১,০০,০০০ জনে এবং সরকারি (অনুমোদিত) শয্যা প্রতি ১০,০০০ জনে।"),
                        [P("Division", "বিভাগ"), P("Population 2022", "জনসংখ্যা ২০২২"), P("Hospitals", "হাসপাতাল"), P("Per 100,000", "প্রতি লাখে"), P("Government hospitals", "সরকারি হাসপাতাল"), P("Per 100,000", "প্রতি লাখে"), P("Primary care rate", "প্রাথমিক সেবার হার"), P("Government bed rate", "সরকারি শয্যার হার")],
                        [row(Name(d["name"]), pack(d)) for d in by_pop] + [row(TOTAL, {k: sum(d[k] for d in packed) for k in packed[0]})], "data/access/areas-division.json")
    land = DIST["national"]
    out["distance"] = (P("Straight-line distance to the nearest facility. Shares are % of people / % of land.", "নিকটতম প্রতিষ্ঠানের সরলরৈখিক দূরত্ব। অংশ: মানুষের % / ভূমির %।"),
                       [P("Facilities", "প্রতিষ্ঠান"), P("Mapped points", "মানচিত্রে বিন্দু"), P("Median km, people", "মধ্যমা কিমি, মানুষ"), P("≤ 2 km", "≤ ২ কিমি"), P("≤ 5 km", "≤ ৫ কিমি"), P("≤ 10 km", "≤ ১০ কিমি"), P("≤ 20 km", "≤ ২০ কিমি")],
                       [[CLASS[k], n(ACC[k]["points"]), n(ACC[k]["median_km"], 1)] + [both(ACC[k]["within"][r], land[k]["within_km"][r]) if k in land else n(ACC[k]["within"][r], 1) for r in ("2", "5", "10", "20")] for k in CLASS], "data/access/summary.json")
    out["travel"] = (P("Modelled travel time to the nearest facility: % of people within each limit.", "নিকটতম প্রতিষ্ঠানে আনুমানিক যাতায়াতের সময়: প্রতিটি সীমার মধ্যে মানুষের %।"), [P("Facilities", "প্রতিষ্ঠান"), P("Travel", "যাতায়াত"), P("Median minutes", "মধ্যমা মিনিট"), P("≤ 30 min", "≤ ৩০ মিনিট"), P("≤ 60 min", "≤ ৬০ মিনিট"), P("≤ 120 min", "≤ ১২০ মিনিট")],
                     [[CLASS[k], P("motorised", "যান্ত্রিক") if T["national"][k]["mode"] == "motorized" else P("walking", "হেঁটে"), n(T["national"][k]["median_min"], 1)] + [n(T["national"][k]["within"][t], 1) for t in ("30", "60", "120")] for k in CLASS], "data/access/travel.json")
    when = {"f2019_07": "জুলাই–আগস্ট ২০১৯", "f2020_07": "জুন–আগস্ট ২০২০", "f2022_05": "মে ২০২২", "f2022_06": "জুন ২০২২", "f2024_06": "জুন ২০২৪", "f2024_08": "আগস্ট ২০২৪", "f2024_10": "অক্টোবর ২০২৪", "f2025_06": "মে–জুন ২০২৫"}
    place = {"f2019_07": ("North", "উত্তরাঞ্চল"), "f2020_07": ("North, north-east, south-east", "উত্তর, উত্তর-পূর্ব, দক্ষিণ-পূর্ব"), "f2022_05": ("Sylhet, first flood", "সিলেট, প্রথম বন্যা"), "f2022_06": ("Sylhet division", "সিলেট বিভাগ"), "f2024_06": ("Sylhet and haor", "সিলেট ও হাওর"),
             "f2024_08": ("East", "পূর্বাঞ্চল"), "f2024_10": ("Sherpur, Mymensingh, Netrakona", "শেরপুর, ময়মনসিংহ, নেত্রকোনা"), "f2025_06": ("Sylhet, Netrakona, Noakhali, Bhola, hill districts", "সিলেট, নেত্রকোনা, নোয়াখালী, ভোলা, পার্বত্য জেলা")}
    mil = lambda x: n(x / 1e6, 2)
    out["floods"] = (P("Named floods, 2019–2025. People are in millions; losses refer to 60 minutes, motorised for hospitals and on foot for primary care. Flooded sites are read from the 100 m event maps; the 200 m map in the appendix differs by up to six hospitals.", "নামকৃত বন্যা, ২০১৯–২০২৫। মানুষ মিলিয়নে; ক্ষতি ৬০ মিনিটের হিসাবে, হাসপাতালে যান্ত্রিক যানে ও প্রাথমিক সেবায় হেঁটে। প্লাবিত স্থান ১০০ মি মানচিত্র থেকে নেওয়া; পরিশিষ্টের ২০০ মি মানচিত্রে সর্বোচ্চ ছয়টি হাসপাতালের পার্থক্য আছে।"),
                     [P("Flood", "বন্যা"), P("Main area", "প্রধান এলাকা"), P("Flooded, km²", "প্লাবিত, বর্গকিমি"), P("People in flooded cells", "প্লাবিত ঘরে মানুষ"), P("Hospitals flooded", "প্লাবিত হাসপাতাল"), P("Primary care flooded", "প্লাবিত প্রাথমিক সেবা"), P("Lose hospital", "হাসপাতাল হারান"), P("Lose primary care", "প্রাথমিক সেবা হারান")],
                     [[P(f'<a href="{html.escape(e["source"])}" target="_blank" rel="noopener noreferrer">{e["when"]}</a>', f'<a href="{html.escape(e["source"])}" target="_blank" rel="noopener noreferrer">{when[e["id"]]}</a>'), P(*place[e["id"]]), n(e["flooded_km2"]), mil(e["people_in_flooded_cells"]), n(e["facilities_flooded"]["any_hospital"]), n(e["facilities_flooded"]["primary_care"]),
                       mil(e["people_losing_access"]["any_hospital"]), mil(e["people_losing_access"]["primary_care"])] for e in F["events"]], "data/access/floods.json")
    q = S["inequality"]
    out["gini"] = (P("Gini coefficient of provision per person, and the rate for the best-served fifth of people divided by the rate for the worst-served fifth (Q5/Q1).", "জনপ্রতি প্রতিষ্ঠানের জিনি সহগ এবং সবচেয়ে বেশি ও কম সেবাপ্রাপ্ত এক-পঞ্চমাংশ মানুষের হারের অনুপাত (Q5/Q1)।"),
                   [P("Measure", "পরিমাপ"), P("Gini, districts", "জিনি, জেলা"), P("Q5/Q1, districts", "Q5/Q1, জেলা"), P("Gini, upazilas", "জিনি, উপজেলা"), P("Q5/Q1, upazilas", "Q5/Q1, উপজেলা")],
                   [[MEASURE[k], n(q["district"][k]["gini"], 2), n(q["district"][k]["q5_q1"], 1), n(q["upazila"][k]["gini"], 2), n(q["upazila"][k]["q5_q1"], 1)] for k in MEASURE], "data/access/summary.json")
    lab = {"within5_public_hospital": P("People within 5 km of a government hospital", "সরকারি হাসপাতালের ৫ কিমির মধ্যে মানুষ"), "within5_any_hospital": P("People within 5 km of any hospital", "যেকোনো হাসপাতালের ৫ কিমির মধ্যে মানুষ"), "rate_any_hospital": P("Hospitals per person", "জনপ্রতি হাসপাতাল"), "rate_primary_care": P("Primary care per person", "জনপ্রতি প্রাথমিক সেবা")}
    out["moran"] = (P("Spatial autocorrelation across 544 upazilas. The last four columns count upazilas in each type of local cluster.", "৫৪৪ উপজেলায় স্থানিক স্বসম্পর্ক। শেষ চার কলামে প্রতিটি ধরনের স্থানীয় গুচ্ছে উপজেলার সংখ্যা।"),
                    [P("Measure", "পরিমাপ"), P("Moran's I", "মোরানের I"), P("p", "p"), P("High–high", "উচ্চ-উচ্চ"), P("Low–low", "নিম্ন-নিম্ন"), P("High–low", "উচ্চ-নিম্ন"), P("Low–high", "নিম্ন-উচ্চ")],
                    [[lab[k], n(m["I"], 2), P("0.001", "০.০০১") if m["p"] <= 0.001 else n(m["p"], 3)] + [n(m["counts"].get(c, 0)) for c in ("HH", "LL", "HL", "LH")] for k, m in S["moran"].items()], "data/access/summary.json")
    kind = {"uneven_scarcity": P("Uneven scarcity", "অসম ঘাটতি"), "even_scarcity": P("Even scarcity", "সমান ঘাটতি"), "concentrated": P("Concentrated", "কেন্দ্রীভূত"), "equitable": P("Equitable coverage", "সুষম প্রাপ্যতা")}
    eq = sorted(E["districts"], key=lambda d: -d["any_hospital"]["score"])[:10]
    out["equity"] = (P("The ten districts with the highest hospital equity scores (scarcest and most uneven).", "সর্বোচ্চ হাসপাতাল সমতা স্কোরের দশ জেলা (সবচেয়ে কম ও অসম)।"), [P("District", "জেলা"), P("Hospitals", "হাসপাতাল"), P("Rate relative to Bangladesh (LQ)", "বাংলাদেশের তুলনায় হার (LQ)"), P("Gini between upazilas", "উপজেলার মধ্যে জিনি"), P("Gini expected by chance", "দৈবে প্রত্যাশিত জিনি"), P("Score", "স্কোর"), P("Type", "ধরন")],
                     [[Name(d["name"]), n(d["any_hospital"]["count"]), n(d["any_hospital"]["lq"], 2), n(d["any_hospital"]["gini"], 2), n(d["any_hospital"]["gini_chance"], 2), n(d["any_hospital"]["score"], 2), kind[d["any_hospital"]["type"]]] for d in eq], "data/access/equity-score.csv")
    parent = {d["pcode"]: d["parent"] for d in DIS}
    unions = Counter()
    for u in UPZ:
        unions[parent[u["parent"]]] += u["unions_census"]
    prim = lambda name, un, c, people, per: [name, n(un), n(c["union_facility"]), n(c["uhc"]), n(c["community_clinic"]), n(people), n(per)]
    sums = {k: total(lambda d, k=k: d["counts"][k]) for k in ("union_facility", "uhc", "community_clinic")}
    out["primary"] = (P("Public primary care by division. Union residents live outside paurashavas and city corporations.", "বিভাগ অনুযায়ী সরকারি প্রাথমিক সেবা। ইউনিয়নবাসী পৌরসভা ও সিটি কর্পোরেশনের বাইরে থাকেন।"), [P("Division", "বিভাগ"), P("Unions (census)", "ইউনিয়ন (জনশুমারি)"), P("Union-level centres", "ইউনিয়ন-স্তরের কেন্দ্র"), P("Upazila health complexes", "উপজেলা স্বাস্থ্য কমপ্লেক্স"), P("Community clinics", "কমিউনিটি ক্লিনিক"), P("Union residents", "ইউনিয়নবাসী"), P("Residents per clinic", "প্রতি ক্লিনিকে বাসিন্দা")],
                      [prim(Name(d["name"]), unions[d["pcode"]], d["counts"], d["union_population"], d["union_people_per_cc"]) for d in by_pop] + [prim(TOTAL, NAT["unions_census"], sums, NAT["union_population"], NAT["union_people_per_cc"])], "data/access/areas-division.json")
    return out


# ---------- Equations (MathML) ----------
mi, mo, mn = (lambda s: f"<mi>{s}</mi>"), (lambda s: f"<mo>{s}</mo>"), (lambda s: f"<mn>{s}</mn>")
sub = lambda a, b: f"<msub>{a}<mrow>{b}</mrow></msub>"
frac = lambda a, b: f"<mfrac><mrow>{a}</mrow><mrow>{b}</mrow></mfrac>"
total = lambda under: f"<munder><mo>∑</mo><mrow>{under}</mrow></munder>"
fn = lambda s: f'<mi mathvariant="normal">{s}</mi>'
eq_ = mo("=")
EQ = {
    "pec": sub(mi("P"), mi("a")) + eq_ + sub(mi("N"), mi("a")) + mo("×") + sub(mi("f"), mi("d")),
    "within": sub(mi("A"), mi("k")) + mo("(") + mi("r") + mo(")") + eq_ + frac(total(mi("i")) + sub(mi("p"), mi("i")) + mo("·") + mn("1") + mo("[") + sub(mi("d"), mi("i") + mi("k")) + mo("≤") + mi("r") + mo("]"), total(mi("i")) + sub(mi("p"), mi("i"))),
    "time": sub(mi("t"), mi("i") + mi("k")) + eq_ + f"<munder>{fn('min')}<mi>π</mi></munder>" + total(mi("c") + mo("∈") + mi("π")) + sub(mi("φ"), mi("c")) + sub(mi("ℓ"), mi("c")),
    "loss": sub(mi("L"), mi("k")) + eq_ + total(mi("i")) + sub(mi("p"), mi("i")) + mo("·") + mn("1") + mo("[") + f"<msubsup>{mi('t')}<mrow>{mi('i')}{mi('k')}</mrow><mn>0</mn></msubsup>" + mo("≤") + mi("τ") + mo("&lt;") + f"<msubsup>{mi('t')}<mrow>{mi('i')}{mi('k')}</mrow><mi>F</mi></msubsup>" + mo("]"),
    "gini": mi("G") + eq_ + mn("1") + mo("−") + total(mi("j")) + mo("(") + sub(mi("X"), mi("j")) + mo("−") + sub(mi("X"), mi("j") + mo("−") + mn("1")) + mo(")") + mo("(") + sub(mi("Y"), mi("j")) + mo("+") + sub(mi("Y"), mi("j") + mo("−") + mn("1")) + mo(")"),
    "moran": mi("I") + eq_ + frac(total(mi("a")) + sub(mi("z"), mi("a")) + total(mi("b")) + sub(mi("w"), mi("a") + mi("b")) + sub(mi("z"), mi("b")), total(mi("a")) + f"<msubsup>{mi('z')}{mi('a')}<mn>2</mn></msubsup>") + mo(",") + '<mspace width="1.5em"/>' +
             sub(mi("I"), mi("a")) + eq_ + frac(sub(mi("z"), mi("a")), sub(mi("m"), mn("2"))) + total(mi("b")) + sub(mi("w"), mi("a") + mi("b")) + sub(mi("z"), mi("b")),
    "score": sub(fn("LQ"), mi("d")) + eq_ + frac(sub(mi("h"), mi("d")) + mo("/") + sub(mi("P"), mi("d")), mi("h") + mo("/") + mi("P")) + mo(",") + '<mspace width="1.5em"/>' + sub(mi("S"), mi("d")) + eq_ + fn("z") + mo("(") + sub(mi("G"), mi("d")) + mo(")") + mo("−") + fn("z") + mo("(") + sub(fn("LQ"), mi("d")) + mo(")"),
}
FILES = [("data/access/areas-district.json", "District results (JSON)", "জেলার ফলাফল (JSON)"), ("data/access/areas-upazila.json", "Upazila results (JSON)", "উপজেলার ফলাফল (JSON)"), ("data/access/areas-union.json", "Union results (JSON)", "ইউনিয়নের ফলাফল (JSON)"),
         ("data/access/travel.json", "Travel time (JSON)", "যাতায়াতের সময় (JSON)"), ("data/access/floods.json", "Floods and lost access (JSON)", "বন্যা ও হারানো সুযোগ (JSON)"), ("data/access/equity-score.csv", "Hospital equity score (CSV)", "হাসপাতাল সমতা স্কোর (CSV)"),
         ("data/atlas/flagged-locations.csv", "Flagged locations (CSV)", "চিহ্নিত অবস্থান (CSV)"), ("data/osm/hospital-candidates.csv", "OpenStreetMap candidates with decisions (CSV, ODbL)", "OpenStreetMap প্রার্থী ও সিদ্ধান্ত (CSV, ODbL)"), ("data/access/census-upazila-crosswalk.csv", "Census to boundary crosswalk (CSV)", "জনশুমারি ও সীমানার মিল (CSV)")]


def build():
    v, tabs = values(), tables()
    number = {"fig": {}, "tab": {}, "eq": {}, "sec": {}}
    h2 = h3 = 0
    for block in text.BODY:
        if block[0] == "h2":
            h2, h3 = h2 + 1, 0
            number["sec"][block[1]] = str(h2)
        elif block[0] == "h3":
            h3 += 1
            number["sec"][block[1]] = f"{h2}.{h3}"
        elif block[0] in ("fig", "eq"):
            number[block[0]][block[1]] = str(len(number[block[0]]) + 1)
        elif block[0] == "table":
            number["tab"][block[1]] = str(len(number["tab"]) + 1)
    words = {"fig": ("Figure {}", "চিত্র {}"), "tab": ("Table {}", "সারণি {}"), "eq": ("equation ({})", "সমীকরণ ({})"), "sec": ("section {}", "অনুচ্ছেদ {}")}
    used = set()

    def fill(s, lang):
        def val(m):
            item = v[m[1].rstrip("@")]
            return item.at if m[1].endswith("@") and lang == "bn" else getattr(item, lang)

        def ref(m):
            kind, keys = m[1], m[2].split("|")
            if kind == "ref":
                used.update(keys)
                return "(" + "; ".join(f'<a href="#ref-{k}">{text.REFS[k][0]}</a>' for k in keys) + ")"
            label = words[kind][lang == "bn"].format(number[kind][keys[0]] if lang == "en" else bn_digits(number[kind][keys[0]]))
            return f'<a href="#{keys[0] if kind == "sec" else kind + "-" + keys[0]}">{label}</a>'
        return re.sub(r"\[\[(\w+):([^\]]+)\]\]", ref, re.sub(r"\{([a-z]\w*@?)\}", val, s))

    def two(pair):
        en, bn = (pair.en, pair.bn) if isinstance(pair, (Pair, Num, Name)) else pair if isinstance(pair, tuple) else (pair, bn_digits(pair))
        return fill(en, "en"), fill(bn, "bn")

    def tag(name, pair, attrs=""):
        en, bn = two(pair)
        return f'<{name}{" " + attrs if attrs else ""}>{en}</{name}>' if en == bn else f'<{name}{" " + attrs if attrs else ""} data-bn="{html.escape(bn)}">{en}</{name}>'

    num = lambda s: f'<span class="num" data-bn="{bn_digits(s)}">{s}</span>'
    out, toc = [], []
    for block in text.BODY:
        kind = block[0]
        if kind in ("h2", "h3"):
            no = number["sec"][block[1]]
            out.append(f'<{kind} id="{block[1]}">{num(no)} {tag("span", block[2])}</{kind}>')
            if kind == "h2" or block[1].startswith("r-"):
                toc.append(f'<li class="{kind}"><a href="#{block[1]}">{num(no)} {tag("span", block[2])}</a></li>')
        elif kind == "p":
            out.append(tag("p", block[1]))
        elif kind in ("ul", "ol"):
            out.append(f"<{kind}>" + "".join(tag("li", item) for item in block[1]) + f"</{kind}>")
        elif kind == "eq":
            out.append(f'<div class="equation" id="eq-{block[1]}"><math display="block" xmlns="http://www.w3.org/1998/Math/MathML"><mrow>{EQ[block[1]]}</mrow></math><span data-bn="({bn_digits(number["eq"][block[1]])})">({number["eq"][block[1]]})</span></div>')
        elif kind == "fig":
            _, key, plate, caption, source = block
            no = number["fig"][key]
            (ce, cb), (se, sb) = two(caption), two(source)
            title = lambda c: re.sub(r"^(.+?[.।])(\s|$)", r"\1</strong> ", c, count=1)
            en, bn = f"<strong>Figure {no}. {title(ce)}<small>Data: {se}</small>", f"<strong>চিত্র {bn_digits(no)}। {title(cb)}<small>তথ্য: {sb}</small>"
            out.append(f'<figure id="fig-{key}" class="plate" data-plate="{plate}" data-number="{no}"><div class="plate-body"></div><figcaption id="cap-{key}" data-bn="{html.escape(bn)}">{en}</figcaption>'
                       f'<div class="plate-tools"><button type="button" data-save="png" aria-label="Download figure {no} as PNG">PNG</button><button type="button" data-save="svg" aria-label="Download figure {no} as SVG">SVG</button></div></figure>')
        elif kind == "table":
            caption, head, rows, source = tabs[block[1]]
            no = number["tab"][block[1]]
            (ce, cb) = two(caption)
            body = "".join("<tr>" + "".join(tag("td" if i else "th", cell, "" if i else 'scope="row"') for i, cell in enumerate(row)) + "</tr>" for row in rows)
            wide = " text-table" if block[1] == "data" else ""
            out.append(f'<div class="paper-table{wide}" id="tab-{block[1]}" tabindex="0"><table><caption data-bn="{html.escape(f"<strong>সারণি {bn_digits(no)}।</strong> {cb}")}"><strong>Table {no}.</strong> {ce}</caption><thead><tr>' + "".join(tag("th", c, 'scope="col"') for c in head) + f"</tr></thead><tbody>{body}</tbody></table></div>"
                       + (f'<p class="table-file"><a href="./{source}" download data-bn="তথ্য ডাউনলোড">Download data</a></p>' if source else ""))
        elif kind == "files":
            out.append('<ul class="files">' + "".join(f'<li><a href="./{p}" download data-bn="{b}">{e}</a></li>' for p, e, b in FILES) + "</ul>")
    abstract = "".join(f"<p>{tag('strong', h)} {tag('span', body)}</p>" for h, body in text.ABSTRACT)
    unused = set(text.REFS) - used
    if unused:
        raise SystemExit(f"References never cited: {sorted(unused)}")
    refs = "".join(f'<li id="ref-{k}">{r[1].replace(" & ", " &amp; ")} <a href="{html.escape(r[2].format(bbs=SRC["url"]))}" target="_blank" rel="noopener noreferrer">{html.escape(r[2]) if "doi.org" in r[2] else "Link"}</a></li>' for k, r in sorted(text.REFS.items(), key=lambda x: re.sub(r"<[^>]+>", "", x[1][1]).casefold()))
    page = (ROOT / "scripts/research_template.html").read_text(encoding="utf-8")
    cite = f"Roy, B. (2027). <em>{text.TITLE[0]}</em> (Version 1.0) [Working paper]. ShasthoPath. https://bipul-roy-ai.github.io/Health_care_accessibility/research.html"
    parts = {"TITLE": tag("h1", text.TITLE), "TITLE_TEXT": html.escape(text.TITLE[0]), "AUTHOR": tag("span", text.AUTHOR), "STATUS": tag("p", text.STATUS, 'class="paper-status"'), "ABSTRACT": abstract, "KEYWORDS": tag("span", text.KEYWORDS), "TOC": "".join(toc),
             "BODY": "\n".join(out), "REFS": refs, "CITE": cite, "APPENDIX": (ROOT / "scripts/research_appendix.html").read_text(encoding="utf-8").strip()}
    return re.sub(r"<!--([A-Z_]+)-->", lambda m: parts[m[1]], page)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--check", action="store_true")
    page, target = build(), ROOT / "research.html"
    if args.parse_args().check:
        if not target.is_file() or target.read_text(encoding="utf-8") != page:
            raise SystemExit("research.html is out of date: run python3 scripts/build_research.py")
    else:
        target.write_text(page, encoding="utf-8")
        print(f"research.html: {len(page):,} characters")
