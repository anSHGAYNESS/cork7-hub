"""Reconstruct a keyboard macro from a raw Cork7 .c7r replay (frame flags).

Bit layout (replay-CWIXlabO.js packPose):
 1 airborne, 2 switch, 4 grind, 8 finished, 16 forward(W), 32 brake(S),
 64 jump(Space), 128 grab, 2048 always, 256 cork(derived),
 512 O=mute, 1024 k=tail, both = style>=3 with style index in airGrab,
 4096 roll right, 8192 roll left, 16384 settling, 32768 detached.
"""
import gzip, json, struct, sys
from pathlib import Path

path = Path(sys.argv[1]); out = Path(sys.argv[2])
raw = path.read_bytes()
if raw[:2] == b'\x1f\x8b':
    raw = gzip.decompress(raw)
n = struct.unpack_from('<I', raw, 0)[0]
h = json.loads(raw[4:4+n])
F, HZ = h['frames'], h['hz']
c = 4 + n; l = c + (4 - c % 4) % 4
u = l + F*6*4
delta = struct.unpack_from('<%dh' % (F*34), raw, u)
ints = [0]*(F*34)
for i in range(F*34):
    ints[i] = ((ints[i-34] if i >= 34 else 0) + delta[i]) & 0xffff

FWD, BRK, JUMP, GRAB = 16, 32, 64, 128
O, K = 512, 1024
ROLLR, ROLLL = 4096, 8192
STYLE_KEYS = {0: ['Shift'], 1: ['q'], 2: ['e'], 3: ['Shift', 'q'],
              4: ['Shift', 'e'], 5: ['q', 'e'], 6: ['Shift', 'q', 'e'], 7: ['Shift', 'q', 'e']}

states, style_counts = [], {}
for i in range(F):
    b = i*34
    fl = ints[b+32]
    steer = ints[b+33]
    steer = steer - 65536 if steer >= 32768 else steer
    ag = ints[b+22]
    if ag > 32767: ag -= 65536
    keys = set()
    if fl & FWD: keys.add('w')
    if fl & BRK: keys.add('s')
    if fl & JUMP: keys.add('Space')
    if fl & GRAB:
        style = 0
        chill = False
        if (fl & (O|K)) == (O|K):
            o = -round(ag/30000) - 1000
            if 0 <= o <= 11:
                style = 3 + o//2
                chill = bool(o & 1)
            else:
                style = 3
        elif fl & O: style = 1
        elif fl & K: style = 2
        keys.update(STYLE_KEYS.get(style, []))
        style_counts[style] = style_counts.get(style, 0) + 1
        if chill: keys.add('ArrowDown')
    if ag == -30000: keys.add('ArrowDown')
    if fl & ROLLR: keys.add('ArrowRight')
    if fl & ROLLL: keys.add('ArrowLeft')
    if steer > 20: keys.add('d')
    elif steer < -20: keys.add('a')
    states.append(keys)

changes, prev = [], set()
for i, s in enumerate(states):
    if s != prev:
        changes.append({'t': round(i/HZ, 4), 'down': sorted(s-prev),
                        'up': sorted(prev-s), 'frame': i})
        prev = s
print('frames', F, 'hz', HZ, 'duration', round(F/HZ, 2))
print('grab styles', style_counts)
print('changes', len(changes))
print('first 15', json.dumps(changes[:15]))
out.write_text(json.dumps({'source': str(path), 'score': h['meta']['score'],
                           'course': h['meta']['course'], 'hz': HZ,
                           'duration': F/HZ, 'changes': changes}))
print('wrote', out)
