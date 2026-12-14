"""Replay a reconstructed Cork7 input macro with trusted CDP keyboard events."""
import asyncio, json, re, sys, time
from pathlib import Path
from playwright.async_api import async_playwright

CDP = "http://127.0.0.1:9222"
MACRO = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("macro_5m.json")
OFFSET = float(sys.argv[2]) if len(sys.argv) > 2 else 0.0
PARK = sys.argv[3] if len(sys.argv) > 3 else "BIRK"
CHECKPOINT = Path(__file__).with_name("macro_checkpoint.json")


def get_page(browser):
    for ctx in browser.contexts:
        for pg in ctx.pages:
            if "cork7" in pg.url.lower():
                return pg


async def retry(fn, tries=6):
    for i in range(tries):
        try:
            return await fn()
        except Exception as e:
            if i == tries - 1:
                raise
            await asyncio.sleep(0.4)


async def click_text(pg, text, exact=False):
    return await pg.evaluate(
        """([t, exact]) => {
            const bs=[...document.querySelectorAll('button')];
            const b=bs.find(x=> exact ? x.textContent.trim().toLowerCase()===t.toLowerCase()
                                       : x.textContent.toLowerCase().includes(t.toLowerCase()));
            if(b){ b.click(); return b.textContent.trim().slice(0,40); } return null;
        }""", [text, exact])


async def setup(browser):
    pg = get_page(browser)
    await pg.goto("https://cork7.com/", wait_until="domcontentloaded")
    await pg.wait_for_timeout(1500)
    pg = get_page(browser)
    txt = await pg.evaluate("document.body.innerText")
    if "CHOOSE YOUR PARK" not in txt:
        await pg.evaluate("() => document.querySelector('button.bc-start')?.click()")
        await pg.wait_for_timeout(800)
        pg = get_page(browser)
    print("park:", await click_text(pg, PARK))
    await pg.wait_for_timeout(700)
    pg = get_page(browser)
    print("ride:", await click_text(pg, "Ride solo", exact=True))
    await pg.wait_for_timeout(700)
    pg = get_page(browser)
    for _ in range(80):
        pg = get_page(browser)
        txt = await pg.evaluate("document.body.innerText")
        if "SKIP RIDE" in txt.upper() or "SKIP" in txt.upper():
            break
        await pg.wait_for_timeout(400)
    print("skip:", await retry(lambda: pg.evaluate("""() => {
        const b=document.querySelector('button.fast-travel') ||
          [...document.querySelectorAll('button')].find(x=>x.textContent.toUpperCase().includes('SKIP'));
        if(b){ b.click(); return b.textContent.trim().slice(0,40); } return null; }""")))
    # Detect the exact moment the run HUD appears.
    anchor = None
    for _ in range(150):
        txt = await pg.evaluate("document.body.innerText")
        if "SCORE" in txt and "KM LEFT" in txt:
            anchor = time.perf_counter()
            break
        await asyncio.sleep(0.005)
    print("hud anchor", anchor)
    await pg.mouse.click(800, 500)
    return pg, (anchor if anchor is not None else time.perf_counter())


async def state(pg):
    txt = await pg.evaluate("document.body.innerText")
    s = re.search(r"SCORE\s*\n\s*([\d,]+)", txt)
    t = re.search(r"(\d\d:\d\d)", txt)
    sp = re.search(r"SPEED\s*\n\s*(\d+)", txt)
    return (int(s.group(1).replace(',', '')) if s else -1,
            t.group(1) if t else "", int(sp.group(1)) if sp else -1,
            "RESUME GAME" in txt)


async def main():
    m = json.loads(MACRO.read_text())
    changes = m['changes']
    print(f"macro score={m['score']:,} course={m['course']} duration={m['duration']:.1f}s changes={len(changes)}")
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp(CDP)
        pg, anchor = await setup(b)
        kb = pg.keyboard
        held = set()
        start = anchor - OFFSET
        last_log = -10
        for ch in changes:
            target = start + ch['t']
            delay = target - time.perf_counter()
            if delay > 0:
                await asyncio.sleep(delay)
            for k in ch['up']:
                if k in held:
                    await kb.up(k); held.discard(k)
            for k in ch['down']:
                if k not in held:
                    await kb.down(k); held.add(k)
            elapsed = time.perf_counter() - start
            if elapsed - last_log >= 1:
                last_log = elapsed
                sc, clk, spd, menu = await state(pg)
                print(f"  t={elapsed:6.1f}s game={clk} score={sc:>10,} speed={spd} menu={menu}")
                if int(elapsed) % 5 == 0:
                    await pg.screenshot(path=str(Path(__file__).with_name(f"replay_f{int(elapsed):03d}.png")))
                if menu:
                    print("MENU OPEN - aborting keys")
                    break
        for k in list(held):
            await kb.up(k)
        await pg.wait_for_timeout(3000)
        final = await state(pg)
        print("FINAL", final)
        CHECKPOINT.write_text(json.dumps({'macro': str(MACRO), 'offset': OFFSET,
                                          'final': final}, indent=2))
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
