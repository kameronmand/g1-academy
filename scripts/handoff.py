"""Build an allowlisted content-only package from a validated checkout."""
from pathlib import Path
import json
import subprocess
import sys
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
out = root / 'test-results' / 'handoff'
out.mkdir(exist_ok=True, parents=True)
report = subprocess.check_output(['node', 'scripts/validate.mjs'], cwd=root, text=True)
coverage, _ = json.JSONDecoder().raw_decode(report)
content = root / 'content'
bundle = {'instructions': (content / 'HANDOFF.md').read_text(encoding='utf8'), 'coverage': coverage}
for name in ['schema','topics','concepts','sources','alt','questions','archive']:
    bundle[name] = json.loads((content / (name+'.json')).read_text(encoding='utf8'))
bundle['svg'] = {name: (root/'public/art'/f'{name}.svg').read_text(encoding='utf8') for name in bundle['alt']}
stringify = lambda value: json.dumps(value, ensure_ascii=False, indent=2) + '\n'
reference = root / 'QUESTION_BANK_HANDOVER.json'
snapshot = stringify(bundle)
if sys.argv[1:] == ['--check']:
    if not reference.is_file() or reference.read_text(encoding='utf8') != snapshot:
        raise SystemExit('Question handover is stale. Run npm run handoff and commit the updated reference.')
    print('Question handover matches the validated bank.')
    sys.exit(0)
if sys.argv[1:]:
    raise SystemExit('Usage: python3 scripts/handoff.py [--check]')
reference.write_text(snapshot, encoding='utf8')
(out / 'G1-ChatGPT.json').write_text(snapshot, encoding='utf8')
with ZipFile(out/'G1-content-kit.zip', 'w', ZIP_DEFLATED) as z:
    z.writestr('README.md', bundle['instructions'])
    z.writestr('coverage.json', stringify(coverage))
    for name in ['schema','topics','concepts','sources','alt','questions','archive','versions','release','version-crosswalk','metadata-overrides-by-version','selector-metadata-by-version']:
        z.write(content/(name+'.json'), 'content/'+name+'.json')
    for name in ['AUDIT.md','HANDOFF.md']:
        z.write(content/name, 'content/'+name)
    for name in bundle['alt']:
        z.write(root/'public/art'/f'{name}.svg', 'public/art/'+name+'.svg')
    for name in ['bank','validate','stage','release-rules']:
        z.write(root/'scripts'/f'{name}.mjs','scripts/'+name+'.mjs')
    for name in ['package.json','package-lock.json']:
        z.write(root/'scripts/kit'/name,name)
print('Content-only kit and ChatGPT JSON saved in',out)
