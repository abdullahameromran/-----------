"""Build public/catalogs/medications-eg.json from scripts/catalogs/medications-eg.tsv.

Usage: python scripts/build-eg-catalog.py
Ids are stable (derived from the label), so clinics that pinned or edited an entry keep it after a rebuild.
"""
import hashlib
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
source = root / "scripts" / "catalogs" / "medications-eg.tsv"
target = root / "public" / "catalogs" / "medications-eg.json"

FORMS = {
    "Tab": "أقراص", "Chewable Tab": "أقراص للمضغ", "Cap": "كبسول", "Syrup": "شراب", "Susp": "معلق",
    "Drops": "نقط", "Amp": "حقن", "Vial": "فيال حقن", "Cream": "كريم", "Ointment": "مرهم", "Gel": "جل",
    "Inhaler": "بخاخ", "Nasal Spray": "بخاخ أنف", "Nasal Drops": "نقط أنف", "Eye Drops": "قطرة عين",
    "Sachets": "أكياس", "Pen": "قلم", "FlexPen": "قلم", "Granules": "فوار", "Solution": "محلول",
    "Respules": "أمبولات استنشاق", "Diskus": "بخاخ", "Turbuhaler": "بخاخ", "Liquid": "شراب",
}


def form_of(label: str) -> str:
    for key in sorted(FORMS, key=len, reverse=True):
        if key in label:
            return FORMS[key]
    return ""


def stable_id(label: str) -> str:
    digest = hashlib.sha256(("wisal-eg:" + label.lower()).encode("utf-8")).hexdigest()
    return f"{digest[:8]}-{digest[8:12]}-{digest[12:16]}-{digest[16:20]}-{digest[20:32]}"


entries, seen = [], set()
for number, line in enumerate(source.read_text(encoding="utf-8").splitlines(), 1):
    if not line.strip() or line.startswith("#"):
        continue
    parts = line.split("\t")
    if len(parts) != 4 or not all(part.strip() for part in parts):
        sys.exit(f"{source.name}:{number}: expected 4 tab-separated columns")
    label, arabic, generic, group = (part.strip() for part in parts)
    if label.lower() in seen:
        sys.exit(f"{source.name}:{number}: duplicate label {label}")
    seen.add(label.lower())
    form = form_of(label)
    entries.append({
        "id": stable_id(label),
        "category": "medications",
        "label": label,
        "aliases": [arabic, generic],
        "detail": " · ".join(filter(None, [generic, form, group])),
        "active": True,
        "pinned": False,
        "source": "builtin",
        "market": "eg",
        "updatedAt": "2026-11-29T00:00:00.000Z",
    })

target.write_text(json.dumps({
    "version": 1,
    "source": "Wisal curated Egyptian-market trade names",
    "scope": "Common brand names with active ingredients for prescribing search. Not an official EDA register, prices or prescribing guidance.",
    "entries": entries,
}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"{len(entries)} Egyptian trade names -> {target.relative_to(root)}")
