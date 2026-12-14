import asyncio
from playwright.async_api import async_playwright
from play_macro import setup, state

DISPATCH = """
(k, down) => {
  const ev = new KeyboardEvent(down ? 'keydown' : 'keyup', {
    code: k, key: k === 'KeyW' ? 'w' : k, bubbles: true, cancelable: true
  });
  document.dispatchEvent(ev);
  window.dispatchEvent(ev);
  return ev.isTrusted;
}
"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        pg, anchor = await setup(b)
        print("before", await state(pg))
        print("trusted?", await pg.evaluate(DISPATCH, ["KeyW", True]))
        await pg.wait_for_timeout(2500)
        print("after 2.5s synthetic W", await state(pg))
        print("trusted up?", await pg.evaluate(DISPATCH, ["KeyW", False]))
        await b.close()

asyncio.run(main())
