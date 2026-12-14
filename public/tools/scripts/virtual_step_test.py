import asyncio, re, sys
from playwright.async_api import async_playwright
from pathlib import Path
_ns = {}
_src = Path('frame_replay2.py').read_text()
_src = _src.replace("if __name__ == \"__main__\":\n    asyncio.run(main())", "")
exec(compile(_src, 'frame_replay2.py', 'exec'), _ns)
PATCH, get_page, click, state = _ns['PATCH'], _ns['get_page'], _ns['click'], _ns['state']

async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        ctx = b.contexts[0]
        await ctx.add_init_script(PATCH)
        pg = get_page(b)
        await pg.goto("https://cork7.com/", wait_until="domcontentloaded")
        await pg.wait_for_timeout(1000)
        pg = get_page(b)
        if "CHOOSE YOUR PARK" not in await pg.evaluate("document.body.innerText"):
            await pg.evaluate("() => document.querySelector('button.bc-start')?.click()")
            for _ in range(50):
                await pg.evaluate("window.__step(5)")
                if "CHOOSE YOUR PARK" in await pg.evaluate("document.body.innerText"): break
        pg = get_page(b)
        await click(pg, "BIRK")
        for _ in range(50): await pg.evaluate("window.__step(5)")
        pg = get_page(b)
        await click(pg, "Ride solo", exact=True)
        await pg.wait_for_timeout(700); pg = get_page(b)
        for _ in range(400):
            try: t = await pg.evaluate("document.body.innerText")
            except Exception: await asyncio.sleep(.3); pg=get_page(b); continue
            if "SKIP" in t.upper(): break
            await pg.evaluate("window.__step(10)")
        await pg.evaluate("""() => { const b=document.querySelector('button.fast-travel') ||
            [...document.querySelectorAll('button')].find(x=>x.textContent.toUpperCase().includes('SKIP'));
            b?.click(); }""")
        for i in range(200):
            await pg.evaluate("window.__step(1)")
            if "SCORE" in await pg.evaluate("document.body.innerText"): break
        print("start", await state(pg))
        await pg.keyboard.down("w")
        for j in range(6):
            await pg.evaluate("window.__step(60)")
            print("frame", (j+1)*60, await state(pg))
        await pg.keyboard.up("w")
        await b.close()

asyncio.run(main())
