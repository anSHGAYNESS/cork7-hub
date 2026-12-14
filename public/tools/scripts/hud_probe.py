"""Probe what HUD text/signals appear during a live run."""
import asyncio, re, sys, time
from pathlib import Path
from playwright.async_api import async_playwright
from play_macro import setup, state

OUT = Path(__file__).with_name("hud_probe_log.txt")


async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        pg, anchor = await setup(b)
        kb = pg.keyboard
        await kb.down("w")
        lines = []
        t0 = time.perf_counter()
        for i in range(120):
            await pg.wait_for_timeout(200)
            t = await pg.evaluate("document.body.innerText")
            # keep only the interesting HUD signals
            signals = []
            for key in ["AIR TIME", "RELEASE TO POP", "STOMPED", "SAVED", "CRASH",
                        "SCORE", "SPEED", "KM LEFT", "SWITCH", "CORK", "BIO", "FLATSPIN"]:
                if key in t:
                    signals.append(key)
            # capture numbers near AIR TIME
            m = re.search(r"AIR TIME\s*\n?\s*([\d.]+)", t)
            secs = m.group(1) if m else ""
            sc, clk, spd, menu = await state(pg)
            line = f"t={time.perf_counter()-t0:5.1f} game={clk} score={sc:>8} spd={spd:>3} air={secs:>4} signals={signals}"
            lines.append(line)
            if i % 5 == 0:
                print(line)
            if menu:
                print("MENU OPEN")
                break
        await kb.up("w")
        OUT.write_text("\n".join(lines))
        print("saved", OUT)
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
