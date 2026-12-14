import asyncio, json, sys
from playwright.async_api import async_playwright
CDP = "http://127.0.0.1:9222"


async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp(CDP)
        for ctx in b.contexts:
            for pg in ctx.pages:
                if "cork7" in pg.url.lower():
                    print("PAGE", pg.url)
                    btns = await pg.evaluate(
                        """() => [...document.querySelectorAll('button,a')].map((x,i)=>({
                            i, tag:x.tagName, text:x.textContent.trim().slice(0,60),
                            cls:x.className, href:x.getAttribute('href')||''
                        })).filter(x=>x.text||x.href)"""
                    )
                    for x in btns:
                        print(json.dumps(x))
        await b.close()


asyncio.run(main())
