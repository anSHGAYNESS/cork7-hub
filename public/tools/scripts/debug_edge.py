import asyncio
from playwright.async_api import async_playwright

async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp("http://127.0.0.1:9223")
        pg = next(x for x in b.contexts[0].pages if "cork7" in x.url.lower())
        print((await pg.evaluate("document.body.innerText"))[:500].replace("\n"," | "))
        print(await pg.evaluate("[...document.querySelectorAll('button')].map(b=>b.textContent.trim())"))
        await pg.evaluate("""() => {const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('MENU')); if(b)b.click();}""")
        await asyncio.sleep(1)
        print("after menu:", (await pg.evaluate("document.body.innerText"))[:500].replace("\n"," | "))
        print(await pg.evaluate("[...document.querySelectorAll('button')].map(b=>b.textContent.trim())"))

asyncio.run(main())
