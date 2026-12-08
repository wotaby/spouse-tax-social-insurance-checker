#!/usr/bin/env python3
"""BL-072 verify_mvp: T01-T06 + static + UI smoke. Exit 0 on all pass."""
import json, os, re, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, "app.js")
fails = []
def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else " :: " + str(detail)))
    if not cond: fails.append(name)
def node(expr):
    code = "const m=require(%s);console.log(JSON.stringify(%s))" % (json.dumps(APP), expr)
    o = subprocess.run(["node", "-e", code], capture_output=True, text=True)
    if o.returncode: raise RuntimeError(o.stderr)
    return json.loads(o.stdout)
def run(**kw):
    return node("m.compute(%s).result" % json.dumps(kw))

# T01
r = run(spouseIncome=1290000, hours=18, large="yes", allowance=10000, allowanceCap=1360000)
check("T01 status", r["social"]["status"] == "no3"); check("T01 spouse net", r["spouseNet"] == 1273000, r["spouseNet"])
check("T01 spouse resident tax", r["spouseResidentTax"] == 17000); check("T01 ded", r["deductionIT"] == 380000 and r["deductionRes"] == 330000)
check("T01 allowance", r["allowance"] == 120000); check("T01 household", round(r["household"]) == 5356397, r["household"])
# T02
r = run(spouseIncome=1000000, hours=20, large="yes", allowance=10000, allowanceCap=1360000)
check("T02 employer", r["social"]["status"] == "employer"); check("T02 social", r["social"]["amount"] == 147400)
check("T02 spouse net", r["spouseNet"] == 852600); check("T02 household", round(r["household"]) == 4935997, r["household"])
# T03
r = run(spouseIncome=1350000, hours=18, large="no", allowance=0)
check("T03 no1", r["social"]["status"] == "no1"); check("T03 social", r["social"]["amount"] == 335040)
check("T03 spouse net", r["spouseNet"] == 1009960, r["spouseNet"]); check("T03 resident", r["spouseResidentTax"] == 5000)
check("T03 household", round(r["household"]) == 4973357, r["household"])
# T04
r = run(spouseIncome=1690000, hours=25, large="yes", allowance=0)
check("T04 social", r["social"]["amount"] == 249106); check("T04 ded", r["deductionIT"] == 380000 and r["deductionRes"] == 330000)
check("T04 spouse net", r["spouseNet"] == 1408805, r["spouseNet"]); check("T04 household", round(r["household"]) == 5372202, r["household"])
# T05
r = run(spouseIncome=2100000, hours=30, large="yes", allowance=0)
check("T05 ded zero", r["deductionIT"] == 0 and r["deductionRes"] == 0); check("T05 social", r["social"]["amount"] == 309540)
check("T05 taxes", r["spouseIncomeTax"] == 5104 and r["spouseResidentTax"] == 67046, (r["spouseIncomeTax"], r["spouseResidentTax"]))
check("T05 spouse net", r["spouseNet"] == 1718310); check("T05 household", round(r["household"]) == 5619354, r["household"])
# T06
r = run(selfIncome=12000000, spouseIncome=1000000, hours=15, large="no", allowance=0)
check("T06 ded zero", r["deductionIT"] == 0 and r["deductionRes"] == 0); check("T06 spouse net", r["spouseNet"] == 1000000)
check("T06 household", round(r["household"]) == 9294550, r["household"])
c = node("m.compute({selfIncome:12000000,spouseIncome:1000000,hours:15,large:'no',allowance:0})")
check("T06 alert", any(a["id"] == "self1000" for a in c["alerts"]))
# alerts / zones / sanitize
c = node("m.compute({})")
check("default alerts newlines", any(a["id"] == "newlines" for a in c["alerts"]))
check("compare table 5 points", [t["gross"] for t in c["table"]] == [1000000, 1290000, 1350000, 1690000, 2100000])
check("loss zone detected (default)", c["zones"]["lossStart"] is not None and c["zones"]["lossStart"] <= 1360000, c["zones"])
c = node("m.compute({spouseIncome:-5,selfIncome:'abc',hours:'',kokuho:-1,allowance:null})")
check("sanitize no NaN", "NaN" not in json.dumps(c) and "null" not in json.dumps(c["result"]["household"]), c["result"]["household"])
c = node("m.compute({spouseIncome:1100000,hours:20,large:'yes',student:'yes'})")
check("student exempt", c["result"]["social"]["status"] == "no3")
# static
html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
js = open(APP, encoding="utf-8").read(); css = open(os.path.join(ROOT, "style.css"), encoding="utf-8").read()
check("static no henachokoo", "henachokoo" not in (html + js + css).lower())
check("static no external assets", not re.search(r'(src|href)="https?://', html))
check("static localStorage key", "spouse_tax_social_insurance_checker_v1" in js)
check("static reset/copy", 'id="reset"' in html and 'id="copy"' in html)
check("static disclaimer & badge", "免責" in html and "参考目安（2026年12月時点・令和8年度改正基準）" in html)
check("static viewport", "viewport" in html)
ids = set(re.findall(r'id="([^"]+)"', html))
need = set(json.loads(subprocess.run(["node", "-e", "console.log(JSON.stringify(Object.keys(require(%s).DEFAULTS)))" % json.dumps(APP)], capture_output=True, text=True).stdout))
need |= {"summary", "compare", "zone", "alerts", "checklist", "copy", "reset", "spouseSlider"}
check("UI smoke ids", need <= ids, need - ids)
check("UI checklist", "チェックリスト" in node("m.checklistText()"))
print("RESULT:", "FAIL %d" % len(fails) if fails else "ALL PASS")
sys.exit(1 if fails else 0)
