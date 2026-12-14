"""Probe the live Cork7 tab over CDP: state + screenshot."""
import asyncio, sys
from pathlib import Path
from playwright.async_api import async_playwright

CDP = "http://127.0.0.1:9222"
SHOT = Path(__file__).with_name("probe_latest.png")


async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp(CDP)
        pg = next(x for x in b.contexts[0].pages if "cork7" in x.url.lower())
        await pg.bring_to_front()
        await pg.screenshot(path=str(SHOT))
        txt = await pg.evaluate("document.body.innerText")
        print("URL:", pg.url)
        print("TEXT:\n", txt[:2000])
        print("SHOT:", SHOT)
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
