import gzip, json, struct, sys, collections
from pathlib import Path
raw = Path(sys.argv[1]).read_bytes()
if raw[:2] == b'\x1f\x8b': raw = gzip.decompress(raw)
n = struct.unpack_from('<I', raw, 0)[0]; h = json.loads(raw[4:4+n])
F = h['frames']; c=4+n; l=c+(4-c%4)%4; u=l+F*24
d = struct.unpack_from('<%dh'%(F*34), raw, u)
ints=[0]*(F*34)
for i in range(F*34): ints[i]=((ints[i-34] if i>=34 else 0)+d[i])&0xffff
cnt=collections.Counter(); ags=collections.Counter()
for i in range(F):
    fl=ints[i*34+32]
    if fl & 128:
        cnt[(fl>>8)&0x1f]+=1
        ags[ints[i*34+22]]+=1
print('GRAB bit set, bits 8-12 counts (hex):')
for k,v in sorted(cnt.items()): print(f'  0x{k:02x} -> {v}')
print('airGrab values when grab set:', ags.most_common(15))
