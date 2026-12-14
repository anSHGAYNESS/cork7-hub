import asyncio
from playwright.async_api import async_playwright
from watch_replay import get_page

async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        pg = get_page(b)
        await pg.bring_to_front()
        t = await pg.evaluate("document.body.innerText")
        if "LEADERBOARD" not in t or "5,513,655" not in t:
            await pg.goto("https://cork7.com/", wait_until="domcontentloaded")
            await pg.wait_for_timeout(1000)
            pg = get_page(b)
            await pg.evaluate("""() => [...document.querySelectorAll('button')]
                .find(b => b.textContent.trim() === 'Leaderboard')?.click()""")
            await pg.wait_for_timeout(1000)
            pg = get_page(b)
            await pg.evaluate("""() => [...document.querySelectorAll('button')]
                .find(x=>x.textContent.trim().toUpperCase()==='BIRK')?.click()""")
            await pg.wait_for_timeout(1000)
        pg = get_page(b)
        print("first WATCH buttons:")
        print(await pg.evaluate("""() => [...document.querySelectorAll('button')]
            .filter(b=>b.textContent.trim().toUpperCase()==='WATCH')
            .slice(0,3).map(b=>b.outerHTML.slice(0,300))"""))
        await pg.evaluate("""() => [...document.querySelectorAll('button')]
            .find(b=>b.textContent.trim().toUpperCase()==='WATCH')?.click()""")
        await pg.wait_for_timeout(3000)
        pg = get_page(b)
        t = await pg.evaluate("document.body.innerText")
        print("REPLAY UI:\n", t[:1800])
        await b.close()

asyncio.run(main())
