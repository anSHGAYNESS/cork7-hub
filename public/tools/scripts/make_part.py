import json, sys
src, dst, dur = sys.argv[1], sys.argv[2], float(sys.argv[3])
m = json.loads(open(src).read())
m['changes'] = [c for c in m['changes'] if c['t'] <= dur]
m['duration'] = dur
open(dst, 'w').write(json.dumps(m))
print(len(m['changes']), 'changes through', dur)
