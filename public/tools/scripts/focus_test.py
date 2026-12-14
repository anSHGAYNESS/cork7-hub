import asyncio
from playwright.async_api import async_playwright
from play_macro import setup, state, get_page

async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        pg = await setup(b)
        print("viewport", pg.viewport_size)
        t0 = await pg.evaluate("document.body.innerText")
        print("after setup:", t0[:160].replace("\n", " | "))
        kb = pg.keyboard
        for k in ['w','Space','a','s']:
            await kb.down(k); await pg.wait_for_timeout(200); await kb.up(k)
            txt = await pg.evaluate("document.body.innerText")
            print(k, "menu" if "RESUME GAME" in txt else "play", await state(pg))
        await b.close()

asyncio.run(main())
