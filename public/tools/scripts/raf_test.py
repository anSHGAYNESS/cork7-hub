import asyncio, re
from playwright.async_api import async_playwright
CDP = "http://127.0.0.1:9222"
PATCH = """
(() => {
  if (window.__rafPatched) return;
  window.__rafPatched = true;
  const orig = window.requestAnimationFrame.bind(window);
  const lastMap = new WeakMap();
  window.requestAnimationFrame = (cb) => orig((ts) => {
    const prev = lastMap.get(cb) || 0;
    if (ts - prev < 15.5) { window.requestAnimationFrame(cb); return; }
    lastMap.set(cb, ts);
    cb(ts);
  });
})()
"""


async def state(pg):
    txt = await pg.evaluate("document.body.innerText")
    t = re.search(r"(\d\d:\d\d)", txt)
    d = re.search(r"([\d,]+) m", txt)
    return (t.group(1) if t else "?", d.group(1) if d else "?")


async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp(CDP)
        pg = next(x for x in b.contexts[0].pages if "cork7" in x.url.lower())
        await pg.evaluate(PATCH)
        print("patched")
        # reload keeps init script? no - re-evaluate after reload
        await pg.reload(wait_until="domcontentloaded")
        await pg.wait_for_timeout(1500)
        await pg.evaluate(PATCH)
        print("patched after reload", await pg.evaluate("!!window.__rafPatched"))
        await b.close()


asyncio.run(main())
