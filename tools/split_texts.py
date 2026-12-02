"""Split the journey's big text files into small ones, so a reader's browser fetches
only the entries of that reader's own numbers (some 300 KB instead of about 10 MB,
which stalled phones while the figure of stars was forming).

  texts/rw/<g>/<id>.json        -> texts/rw-split/<g>/<id>/<key>.json   (one text)
  texts/rw/<g>/career.json      -> texts/rw-split/<g>/career/<T-M>.json + career-accents.json
  texts/rw/*/<id>.json names    -> texts/rw-split/index.json            (chapter and tail names)
  texts/pairs-ctx/<file>.json   -> texts/pairs-ctx-split/<file>/<a>.json (pairs whose key starts a-)
  texts/famous-by-tail.json     -> texts/famous-tail-split/<code>.json  (no stories) + famous-photos.json

The whole files stay: the PDF tools read them. Run after out/claude/rewrite/load_site.py.
"""
import collections, glob, json, os, shutil

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'matrix', 'texts')


def load(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))


out = os.path.join(ROOT, 'rw-split')
shutil.rmtree(out, ignore_errors=True)
index = {'names': {}, 'tailNames': {}}
count = 0
for g in ('male', 'female'):
    for path in glob.glob(os.path.join(ROOT, 'rw', g, '*.json')):
        cid = os.path.basename(path)[:-5]
        d = load(path)
        if cid == 'career':
            for pair, entry in d['pairs'].items():
                save(os.path.join(out, g, 'career', f'{pair}.json'), entry); count += 1
            save(os.path.join(out, g, 'career-accents.json'), d['accents'])
            continue
        if d.get('name'):
            index['names'][cid] = d['name']
        index['tailNames'].update(d.get('names', {}))
        for key, text in d['texts'].items():
            save(os.path.join(out, g, cid, f'{key}.json'), text); count += 1
save(os.path.join(out, 'index.json'), index)

pout = os.path.join(ROOT, 'pairs-ctx-split')
shutil.rmtree(pout, ignore_errors=True)
pcount = 0
for path in glob.glob(os.path.join(ROOT, 'pairs-ctx', '*.json')):
    name = os.path.basename(path)[:-5]
    if name == 'index':
        continue
    groups = collections.defaultdict(dict)
    for key, entry in load(path)['pairs'].items():
        groups[key.split('-')[0]][key] = entry
    for first, pairs in groups.items():
        save(os.path.join(pout, name, f'{first}.json'), pairs); pcount += 1
# famous people of one karmic tail, without the long stories; `photo` only where the
# picture is public domain on Wikimedia Commons (checked 2026-12-02) and sits in assets/famous
PHOTOS = set(f[:-5] for f in os.listdir(os.path.join(ROOT, '..', '..', 'assets', 'famous')))
ids = {}
for path in glob.glob(os.path.join(ROOT, 'famous', '*.json')):
    for person in load(path):
        if person['id'] in PHOTOS:
            ids[person['name']] = person['id']
save(os.path.join(ROOT, 'famous-photos.json'), ids)
fout = os.path.join(ROOT, 'famous-tail-split')
shutil.rmtree(fout, ignore_errors=True)
for code, people in load(os.path.join(ROOT, 'famous-by-tail.json'))['texts'].items():
    save(os.path.join(fout, f'{code}.json'), [{k: person[k] for k in ('name', 'born', 'who', 'region')} for person in people])
print('famous photos', len(ids))
print('rw files', count, '| pairs-ctx files', pcount)
