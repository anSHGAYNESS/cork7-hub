import gzip, json, struct, sys
from pathlib import Path
raw = Path(sys.argv[1]).read_bytes()
if raw[:2] == b'\x1f\x8b': raw = gzip.decompress(raw)
n = struct.unpack_from('<I', raw, 0)[0]; h = json.loads(raw[4:4+n])
print('score', h['meta']['score'], 'best', h['meta'].get('bestTrick','')[:100])
for e in h['events']:
    if e.get('score') or e.get('text'):
        print(round(e['t'],2), e['kind'], e.get('score'), str(e.get('text',''))[:100])
