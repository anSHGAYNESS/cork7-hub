"""Cork7 experiment driver: start a run, apply a script of keys, log HUD + frames."""
import asyncio, re, sys, json
from pathlib import Path
from playwright.async_api import async_playwright

CDP = "http://127.0.0.1:9222"
ROOT = Path(__file__).parent
FRAMES = ROOT / "frames"
FRAMES.mkdir(exist_ok=True)


def get_page(browser):
    for ctx in browser.contexts:
        for pg in ctx.pages:
            if "cork7" in pg.url.lower():
                return pg
    return None


async def ev(pg, js, arg=None):
    """Evaluate with retry on target swap."""
    return await pg.evaluate(js, arg)


async def click_text(pg, text, exact=False):
    return await ev(
        pg,
        """([t, exact]) => {
            const bs=[...document.querySelectorAll('button')];
            const b=bs.find(x=> exact ? x.textContent.trim().toLowerCase()===t.toLowerCase()
                                       : x.textContent.toLowerCase().includes(t.toLowerCase()));
            if(b){ b.click(); return b.textContent.trim(); }
            return null;
        }""",
        [text, exact],
    )


async def refresh(browser):
    await asyncio.sleep(0.4)
    return get_page(browser)


async def start_run(browser, park="THE YARD"):
    pg = get_page(browser)
    await pg.goto("https://cork7.com/", wait_until="domcontentloaded")
    pg = await refresh(browser)
    await pg.wait_for_timeout(1500)
    txt = await ev(pg, "document.body.innerText")
    print("lobby text:", txt[:120].replace("\n", " | "))
    if "CHOOSE YOUR PARK" in txt:
        print("picked:", await click_text(pg, park))
        await pg.wait_for_timeout(500)
        pg = await refresh(browser)
        print("ride:", await click_text(pg, "Ride solo", exact=True))
    else:
        print("RIDE ENTER:", await ev(pg, "() => {const b=document.querySelector('button.bc-start'); if(b){b.click(); return b.textContent.trim();} return null;}"))
        await pg.wait_for_timeout(700)
        pg = await refresh(browser)
        txt = await ev(pg, "document.body.innerText")
        if "CHOOSE YOUR PARK" in txt:
            await click_text(pg, park)
            await pg.wait_for_timeout(500)
            pg = await refresh(browser)
            await click_text(pg, "Ride solo", exact=True)
    for _ in range(60):
        pg = await refresh(browser)
        txt = await ev(pg, "document.body.innerText")
        if "SKIP RIDE" in txt.upper() or "SKIP" in txt.upper():
            break
        await pg.wait_for_timeout(500)
    r = await ev(
        pg,
        """() => {
            const b=document.querySelector('button.fast-travel') ||
              [...document.querySelectorAll('button')].find(x=>x.textContent.toUpperCase().includes('SKIP'));
            if(b){ b.click(); return b.textContent.trim(); }
            return null;
        }""",
    )
    print("skip:", r)
    await pg.wait_for_timeout(1000)
    return await refresh(browser)


async def state(pg):
    txt = await ev(pg, "document.body.innerText")
    score = re.search(r"SCORE\s*\n\s*([\d,]+)", txt)
    speed = re.search(r"SPEED\s*\n\s*(\d+)", txt)
    timer = re.search(r"(\d\d:\d\d)", txt)
    dist = re.search(r"([\d,]+) m\s*\n\s*([\d.]+) km LEFT", txt)
    return {
        "score": int(score.group(1).replace(",", "")) if score else -1,
        "speed": int(speed.group(1)) if speed else -1,
        "timer": timer.group(1) if timer else "",
        "dist": dist.group(1) if dist else "",
        "left": dist.group(2) if dist else "",
        "raw": txt.replace("\n", " | ")[:200],
    }


RAF_PATCH = """
(() => {
  if (window.__rafPatched) return;
  window.__rafPatched = true;
  const orig = window.requestAnimationFrame.bind(window);
  const last = new WeakMap();
  window.requestAnimationFrame = (cb) => orig((ts) => {
    const p = last.get(cb) || 0;
    if (ts - p < 15.5) { window.requestAnimationFrame(cb); return; }
    last.set(cb, ts);
    cb(ts);
  });
})()
"""


async def run(browser, script, patch_raf=False):
    pg = get_page(browser)
    if patch_raf:
        await ev(pg, RAF_PATCH)
        print("rAF patched")
    pg = await start_run(browser)
    if patch_raf:
        await ev(pg, RAF_PATCH)
        print("rAF patched after nav")
    await pg.mouse.click(800, 500)
    await pg.wait_for_timeout(300)
    pg = await refresh(browser)
    kb = pg.keyboard
    held = set()
    i = 0
    log = []
    for step in script:
        dur = step.get("t", 1.0)
        for k in step.get("up", []):
            if k in held:
                await kb.up(k)
                held.discard(k)
        for k in step.get("down", []):
            if k not in held:
                await kb.down(k)
                held.add(k)
        for k in step.get("tap", []):
            await kb.press(k)
        n = max(1, int(dur / 0.25))
        for j in range(n):
            await pg.wait_for_timeout(250)
            s = await state(pg)
            log.append(s)
            if i % 4 == 0:
                await pg.screenshot(path=str(FRAMES / f"f{i:04d}.png"))
            if i % 8 == 0:
                print(f"i={i:3d} t={i*0.25:5.1f}s score={s['score']:>9} spd={s['speed']:>3} clk={s['timer']} d={s['dist']:>6} {s['raw'][:80]}")
            i += 1
    for k in list(held):
        await kb.up(k)
    print("FINAL:", log[-1] if log else None)
    print("MAX SCORE:", max((x["score"] for x in log), default=-1))
    return log


async def main():
    arg = sys.argv[1] if len(sys.argv) > 1 else "[]"
    script = json.loads(Path(arg).read_text() if arg.endswith(".json") else arg)
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp(CDP)
        try:
            await run(b, script, patch_raf=(len(sys.argv) > 2 and sys.argv[2] == "raf"))
        finally:
            await b.close()


if __name__ == "__main__":
    asyncio.run(main())
