"""Prepare an offline name catalog from the official NLM RxTerms ZIP.

Usage: python scripts/import-rxterms.py <zip-path> <release-yyyymm>
The output contains names/routes and synonyms, not dosing recommendations.
"""
import csv
import hashlib
import io
import json
from pathlib import Path
import sys
import zipfile

archive = Path(sys.argv[1])
release = sys.argv[2]
with zipfile.ZipFile(archive) as source:
    rows = csv.DictReader(io.StringIO(source.read(f'RxTerms{release}.txt').decode('utf-8-sig')), delimiter='|')
    names = {}
    for row in rows:
        label = row['DISPLAY_NAME'].strip()
        if row['SUPPRESS_FOR'] or row['IS_RETIRED'] or not label or len(label) > 500:
            continue
        item = names.setdefault(label, {'label': label, 'aliases': set(), 'detail': row['ROUTE']})
        item['aliases'].update(s.strip() for s in row['DISPLAY_NAME_SYNONYM'].split(';') if s.strip())

# Search aliases are translations of ingredient names, not substitutes for brands.
arabic = {
    'acetaminophen': ['باراسيتامول', 'أسيتامينوفين', 'paracetamol'],
    'ibuprofen': ['إيبوبروفين'], 'diclofenac': ['ديكلوفيناك'],
    'amoxicillin': ['أموكسيسيلين'], 'azithromycin': ['أزيثروميسين'],
    'metformin': ['ميتفورمين'], 'amlodipine': ['أملوديبين'],
    'omeprazole': ['أوميبرازول'], 'pantoprazole': ['بانتوبرازول'],
    'cetirizine': ['سيتريزين'], 'loratadine': ['لوراتادين'],
    'atorvastatin': ['أتورفاستاتين'], 'rosuvastatin': ['روزوفاستاتين'],
    'bisoprolol': ['بيسوبرولول'], 'salbutamol': ['سالبوتامول'],
    'albuterol': ['سالبوتامول', 'salbutamol'], 'aspirin': ['أسبرين'],
    'levothyroxine': ['ليفوثيروكسين'], 'insulin': ['إنسولين'],
    'prednisone': ['بريدنيزون'], 'prednisolone': ['بريدنيزولون'],
    'ferrous sulfate': ['كبريتات الحديد'], 'calcium': ['كالسيوم'],
    'vitamin d': ['فيتامين د'], 'cholecalciferol': ['كوليكالسيفيرول', 'فيتامين د'],
    'cyanocobalamin': ['سيانوكوبالامين', 'فيتامين ب12'],
    'metronidazole': ['ميترونيدازول'], 'clopidogrel': ['كلوبيدوجريل'],
    'furosemide': ['فوروسيميد'], 'losartan': ['لوسارتان'],
    'valsartan': ['فالسارتان'], 'candesartan': ['كانديسارتان'],
    'carvedilol': ['كارفيديلول'], 'warfarin': ['وارفارين'],
    'apixaban': ['أبيكسابان'], 'rivaroxaban': ['ريفاروكسابان'],
    'doxycycline': ['دوكسيسيكلين'], 'clindamycin': ['كلينداميسين'],
    'ceftriaxone': ['سيفترياكسون'], 'cefixime': ['سيفيكسيم'],
    'ciprofloxacin': ['سيبروفلوكساسين'], 'levofloxacin': ['ليفوفلوكساسين'],
    'fluconazole': ['فلوكونازول'], 'acyclovir': ['أسيكلوفير'],
    'montelukast': ['مونتيلوكاست'], 'budesonide': ['بوديزونيد'],
    'fluticasone': ['فلوتيكازون'], 'domperidone': ['دومبيريدون'],
    'ondansetron': ['أوندانسيترون'], 'lactulose': ['لاكتولوز'],
    'loperamide': ['لوبيراميد'], 'tamsulosin': ['تامسولوسين'],
    'finasteride': ['فيناستيرايد'], 'gabapentin': ['جابابنتين'],
    'pregabalin': ['بريجابالين'], 'sertraline': ['سيرترالين'],
    'escitalopram': ['إسيتالوبرام'], 'allopurinol': ['ألوبورينول'],
    'colchicine': ['كولشيسين'], 'hydroxychloroquine': ['هيدروكسي كلوروكين'],
}
common = ['acetaminophen', 'ibuprofen', 'amoxicillin', 'metformin', 'amlodipine', 'omeprazole', 'cetirizine', 'atorvastatin']
brand_arabic = {
    'panadol': ['بنادول', 'بانادول'], 'augmentin': ['أوجمنتين', 'اوجمنتين'],
    'cataflam': ['كتافلام', 'كاتافلام'], 'voltaren': ['فولتارين'],
    'glucophage': ['جلوكوفاج', 'غلوكوفاج'], 'nexium': ['نيكسيوم'],
    'zyrtec': ['زيرتك'], 'claritin': ['كلاريتين'],
    'zithromax': ['زيثروماكس'], 'ventolin': ['فنتولين', 'فينتولين'],
    'lasix': ['لازيكس'], 'plavix': ['بلافيكس'], 'crestor': ['كريستور'],
    'lipitor': ['ليبيتور'], 'tenormin': ['تينورمين'], 'zovirax': ['زوفيراكس'],
}
entries = []
for label, item in sorted(names.items(), key=lambda pair: pair[0].lower()):
    key = hashlib.sha256(f'medications:{label}'.encode()).hexdigest()
    identifier = f'{key[:8]}-{key[8:12]}-{key[12:16]}-{key[16:20]}-{key[20:32]}'
    ingredient = label.split(' (', 1)[0].lower()
    item['aliases'].update(brand_arabic.get(ingredient, []))
    for name, aliases in arabic.items():
        if name in ingredient:
            item['aliases'].update(aliases)
    entries.append({
        'id': identifier, 'category': 'medications', 'label': label,
        'aliases': sorted(item['aliases']), 'detail': item['detail'],
        'active': True, 'pinned': ingredient in common and item['detail'].lower() == 'oral pill',
        'source': 'builtin', 'updatedAt': f'{release[:4]}-{release[4:]}-01T00:00:00.000Z',
    })
output = Path('public/catalogs')
output.mkdir(parents=True, exist_ok=True)
(output/'medications.json').write_text(json.dumps({
    'version': 1, 'source': 'NLM RxTerms', 'release': release,
    'url': 'https://lhncbc.nlm.nih.gov/MOR/RxTerms/',
    'downloadUrl': f'https://data.lhncbc.nlm.nih.gov/public/rxterms/release/RxTerms{release}.zip',
    'archiveSha256': hashlib.sha256(archive.read_bytes()).hexdigest(),
    'scope': 'U.S. drug name/route terminology; not an Egyptian market inventory or prescribing guidance.',
    'entries': entries,
}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(f'Prepared {len(entries)} distinct active medication names/routes.')
