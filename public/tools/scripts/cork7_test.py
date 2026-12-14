import asyncio
from playwright.async_api import async_playwright


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        contexts = browser.contexts
        if not contexts:
            print("No Chrome/Brave context found")
            return
        pages = contexts[0].pages
        for i, page in enumerate(pages):
            print(f"Tab {i}: {page.url}")
            if "cork7" in page.url.lower():
                await page.screenshot(path="cork7_screen.png")
                print("Screenshot saved!")
                break
        else:
            print("Cork7 tab not found")
        await browser.close()


asyncio.run(main())
