import sys
from pathlib import Path
f = Path(sys.argv[1]); s = f.read_text(errors='ignore')
a = int(sys.argv[2]) if len(sys.argv)>2 else 0
b = int(sys.argv[3]) if len(sys.argv)>3 else len(s)
print(f"LEN {len(s)}")
print(s[a:b])
