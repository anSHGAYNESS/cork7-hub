import os, re, urllib.request

BASE = 'https://cork7.com/_next/static/chunks/'
OUT = os.path.join(os.path.dirname(__file__), '_mods')
os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36'}
seen = set()

def fetch(name):
    if name in seen:
        return
    seen.add(name)
    path = os.path.join(OUT, name)
    if not os.path.exists(path):
        req = urllib.request.Request(BASE + name, headers=UA)
        data = urllib.request.urlopen(req, timeout=30).read().decode('utf-8', 'ignore')
        with open(path, 'w', encoding='utf-8') as f:
            f.write(data)
    else:
        with open(path, encoding='utf-8') as f:
            data = f.read()
    for dep in set(re.findall(r'from"(\./[^"]+\.js)"', data)):
        fetch(dep[2:])

for start in ['items-Ch5Hhb3T.js', 'rider-appearance-DNU9b35Q.js']:
    fetch(start)
print(len(seen), 'chunks')
