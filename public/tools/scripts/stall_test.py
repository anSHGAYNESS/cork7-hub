"""Find which input recovers a stalled rider."""
import asyncio, time
from playwright.async_api import async_playwright
from play_macro import setup, state

async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        pg, _ = await setup(b)
        kb = pg.keyboard
        await kb.down("w")
        zeros = 0
        for i in range(120):
            await pg.wait_for_timeout(250)
            sc, clk, spd, menu = await state(pg)
            if spd == 0:
                zeros += 1
            else:
                zeros = 0
            if zeros >= 8:
                print(f"stalled at game {clk}, score {sc}")
                break
        print("starting recovery tests")
        tests = [
            ("D", ["d"], 1.0),
            ("A", ["a"], 1.0),
            ("Space tap", ["Space"], 0.6),
            ("S brake", ["s"], 1.0),
            ("B butter", ["b"], 1.0),
            ("W+S", ["s"], 1.0),
        ]
        for name, keys, dur in tests:
            for k in keys:
                await kb.down(k)
            await pg.wait_for_timeout(int(dur*1000))
            out = []
            for _ in range(4):
                await pg.wait_for_timeout(250)
                out.append((await state(pg))[2])
            for k in keys:
                await kb.up(k)
            print(f"{name:12} speeds after: {out}")
        await kb.up("w")
        await b.close()

asyncio.run(main())
