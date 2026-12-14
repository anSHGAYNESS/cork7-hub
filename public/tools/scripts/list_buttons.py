import asyncio
from playwright.async_api import async_playwright

async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        pg = next(x for x in b.contexts[0].pages if "cork7" in x.url.lower())
        buttons = await pg.evaluate("[...document.querySelectorAll('button')].map(b=>b.textContent.trim())")
        print(buttons)
        await b.close()

asyncio.run(main())
