import asyncio
from playwright.async_api import async_playwright
from cork7_vision_bot import start_run

async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        pg = next(x for x in b.contexts[0].pages if "cork7" in x.url.lower())
        await start_run(pg)
        await pg.bring_to_front()
        await pg.mouse.click(800, 500)
        await pg.keyboard.down("w")
        for _ in range(100):
            await pg.wait_for_timeout(100)
            t = await pg.evaluate("document.body.innerText")
            import re
            m = re.search(r"SPEED\s*\n\s*(\d+)", t)
            if m and int(m.group(1)) >= 80:
                break
        await pg.screenshot(path="cork7_fast.png")
        print((await pg.evaluate("document.body.innerText"))[:200].replace("\n"," | "))
        await b.close()

asyncio.run(main())
