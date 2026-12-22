"""Build an allowlisted content-only package from a validated checkout."""
from pathlib import Path
import json
import subprocess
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
(out / 'G1-ChatGPT.json').write_text(stringify(bundle), encoding='utf8')
with ZipFile(out/'G1-content-kit.zip', 'w', ZIP_DEFLATED) as z:
    z.writestr('README.md', bundle['instructions'])
    z.writestr('coverage.json', stringify(coverage))
    for name in ['schema','topics','concepts','sources','alt','questions','archive','versions']:
        z.write(content/(name+'.json'), 'content/'+name+'.json')
    for name in ['AUDIT.md','HANDOFF.md']:
        z.write(content/name, 'content/'+name)
    for name in bundle['alt']:
        z.write(root/'public/art'/f'{name}.svg', 'public/art/'+name+'.svg')
    for name in ['bank','validate','stage']:
        z.write(root/'scripts'/f'{name}.mjs','scripts/'+name+'.mjs')
    for name in ['package.json','package-lock.json']:
        z.write(root/'scripts/kit'/name,name)
print('Content-only kit and ChatGPT JSON saved in',out)
