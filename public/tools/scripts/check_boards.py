import asyncio
from playwright.async_api import async_playwright
from watch_replay import get_page

async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        pg = get_page(b)
        await pg.bring_to_front()
        if "LEADERBOARD" not in await pg.evaluate("document.body.innerText"):
            await pg.goto("https://cork7.com/", wait_until="domcontentloaded")
            await pg.wait_for_timeout(1000)
            pg = get_page(b)
            await pg.evaluate("""() => [...document.querySelectorAll('button')]
                .find(b => b.textContent.trim() === 'Leaderboard')?.click()""")
            await pg.wait_for_timeout(1200)
        pg = get_page(b)
        for park in ["BELLEVUE", "SHIRAKUMO", "BIRK"]:
            print("=====", park)
            print("click", await pg.evaluate("""(p) => {
                const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().toUpperCase()===p);
                if(b){b.click(); return b.textContent.trim();} return null;
            }""", park))
            await pg.wait_for_timeout(1000)
            t = await pg.evaluate("document.body.innerText")
            idx = t.find("1ST")
            print(t[idx:idx+400] if idx >= 0 else t[:400])
        await b.close()

asyncio.run(main())
