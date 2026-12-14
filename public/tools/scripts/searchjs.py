import re, sys
from pathlib import Path
pat = sys.argv[1]
for f in Path('.').glob('*.js'):
    s = f.read_text(errors='ignore')
    for m in list(re.finditer(re.escape(pat), s, re.I))[:10]:
        a = max(0, m.start()-200); b = min(len(s), m.end()+300)
        print(f"--- {f.name} @{m.start()}")
        print(s[a:b])
