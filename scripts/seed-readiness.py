"""Generate restricted staging SQL from an independently validated private handover.

Pipe stdout into a trusted staging database client. This tool neither connects to
a database nor publishes a form. Legal or exposure holds disable whole forms.
"""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import cairosvg

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory", type=Path)
parser.add_argument("--reviewed-eligible", action="store_true",
                    help="Enable forms without currency flags, only for restricted staging")
args = parser.parse_args()
root = args.directory.resolve()
app = Path(__file__).resolve().parents[1]
if app in root.parents or app == root:
    raise SystemExit("Extract restricted assessment files outside the repository.")

validation = subprocess.run([sys.executable, "validate.py"], cwd=root, capture_output=True)
if validation.returncode:
    raise SystemExit("Private validation failed. Inspect locally before importing.")

def read(name):
    return json.loads((root / (name + ".json")).read_text())

def literal(value):
    return "NULL" if value is None else "'" + value.replace("'", "''") + "'"

def digest(value):
    return hashlib.sha256(value).hexdigest()

def normalized(text):
    return " ".join("".join(c.lower() if c.isalnum() else " " for c in text).split())

held = {i for check in read("currency")["rechecks"] for i in check["ids"]}
forms = read("forms")
items = {q["id"]: q for q in read("questions")}
alt = read("alt")
assets = read("asset-manifest")
public_items = sum([json.loads((app / "content" / f"{name}.json").read_text())
                    for name in ("questions", "archive")], [])
public_ids = {q["id"] for q in public_items}
public_stems = {normalized(q["prompt"]) for q in public_items}
public_options = {tuple(sorted(normalized(v) for v in q["options"].values())) for q in public_items}
public_assets = {p.stem for p in (app / "public/art").glob("*.svg")}
public_digests = {digest(p.read_bytes()) for p in (app / "public/art").glob("*.svg")}
release = digest((root / "SHA256SUMS").read_bytes())
assert not items.keys() & public_ids and not assets.keys() & public_assets, "Reserved ID collision"
assert not any(normalized(q["prompt"]) in public_stems or
               tuple(sorted(normalized(v) for v in q["options"].values())) in public_options
               for q in items.values()), "Reserved text collision"

statements = ["begin;"]
for form in forms:
    lineage = form["id"]
    form_items = form["signs"] + form["rules"]
    enabled = args.reviewed_eligible and not held.intersection(form_items)
    release_value, lineage_value = literal(release), literal(lineage)
    flag = str(enabled).lower()
    statements.append(
        f"insert into readiness.forms(release,lineage,enabled) values "
        f"({release_value},{lineage_value},{flag}) on conflict(release,lineage) do nothing;"
    )
    for ordinal, item_id in enumerate(form_items, 1):
        q = items[item_id]
        asset = q["asset"]
        image = None
        if asset:
            file = (root / assets[asset]["file"]).resolve()
            assert root in file.parents
            svg = file.read_bytes()
            assert digest(svg) == assets[asset]["sha256"] and digest(svg) not in public_digests
            image = base64.b64encode(cairosvg.svg2png(bytestring=svg, output_width=720)).decode()
        values = ",".join(literal(v) for v in (
            q["id"], q["section"], q["prompt"], json.dumps(q["options"], ensure_ascii=False),
            q["correct"], image, alt.get(asset), digest(json.dumps(q,sort_keys=True).encode())
        ))
        statements.append(
            "insert into readiness.items(form,ordinal,version,logical_id,section,prompt,options,correct,image,alt,digest) "
            f"values ((select id from readiness.forms where release={release_value} and lineage={lineage_value}),"
            f"{ordinal},{q['version']},{values}) on conflict(form,ordinal) do nothing;"
        )
statements.append("commit;")
print("\n".join(statements))
