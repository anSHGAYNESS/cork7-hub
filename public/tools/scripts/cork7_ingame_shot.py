import asyncio
from playwright.async_api import async_playwright


async def click_contains(page, text):
    await page.evaluate(
        """(t) => {
            const u=t.toUpperCase();
            const b=[...document.querySelectorAll('button')].find(x=>x.textContent.toUpperCase().includes(u));
            if(b) b.click();
        }""",
        text,
    )


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        page = next(pg for pg in browser.contexts[0].pages if "cork7" in pg.url.lower())

        await page.evaluate(
            """() => {
                const b=[...document.querySelectorAll('button')].find(x=>{
                    const t=x.textContent.toUpperCase(); return t.includes('RIDE')&&t.includes('ENTER');
                });
                if(b) b.click();
            }"""
        )
        await page.wait_for_timeout(700)
        await click_contains(page, "YARD")
        await page.wait_for_timeout(700)
        await page.evaluate(
            """() => {
                const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().toLowerCase()==='ride solo');
                if(b) b.click();
            }"""
        )

        for _ in range(120):
            txt = await page.evaluate("document.body.innerText")
            if "SKIP RIDE" in txt and "LOADING" not in txt and "PREPARING" not in txt:
                break
            await page.wait_for_timeout(500)

        print((await page.evaluate("document.body.innerText"))[:250].replace("\n", " | "))
        await page.evaluate("document.querySelector('button.fast-travel')?.click()")
        await page.wait_for_timeout(3000)
        print((await page.evaluate("document.body.innerText"))[:250].replace("\n", " | "))
        await page.screenshot(path="cork7_ingame.png")
        print("In-game screenshot saved")
        await browser.close()


asyncio.run(main())
