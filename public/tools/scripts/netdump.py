import asyncio, json
from playwright.async_api import async_playwright
CDP = "http://127.0.0.1:9222"


async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp(CDP)
        pg = next(x for x in b.contexts[0].pages if "cork7" in x.url.lower())
        reqs = []
        pg.on("request", lambda r: reqs.append(r.url))
        await pg.reload(wait_until="networkidle")
        for u in sorted(set(reqs)):
            if u.endswith(".js") or ".js?" in u or "wasm" in u or "json" in u:
                print(u)
        await b.close()


asyncio.run(main())
