"""Cork7 vision bot V3 — airborne-triggered trick controller.

Key change from V2: do NOT manually pop. Ride with W, let kickers auto-launch,
detect airborne from the rider's screen position, then hold a short cork grab
and release before the rider returns to the ground baseline.
"""
import asyncio
import csv
import re
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from playwright.async_api import async_playwright

from cork7_vision_bot import CDP, start_run, read_state, detect_rider

LOG = Path(__file__).with_name("cork7_v3_log.csv")
SHOT = Path(__file__).with_name("cork7_v3_latest.png")


async def main():
    with LOG.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["time", "score", "speed", "timer", "rider_bottom", "airborne", "trick", "action"])

        async with async_playwright() as p:
            browser = await p.chromium.connect_over_cdp(CDP)
            page = next(pg for pg in browser.contexts[0].pages if "cork7" in pg.url.lower())
            await start_run(page)
            await page.bring_to_front()
            await page.mouse.click(800, 500)
            await page.wait_for_timeout(300)
            kb = page.keyboard
            await kb.down("w")

            baseline = None
            samples = []
            in_trick = False
            trick_start = 0
            last_score = 0
            print("V3 started")

            for i in range(300):
                await page.wait_for_timeout(80)
                s = await read_state(page)
                await page.screenshot(path=str(SHOT))
                a = detect_rider(SHOT)
                bottom = a["bottom"] if a else None
                airborne = bool(baseline and bottom and bottom < baseline - 70)

                if baseline is None and i > 10 and bottom:
                    samples.append(bottom)
                    if len(samples) >= 10:
                        baseline = int(np.median(samples))
                        print("baseline", baseline)

                action = "W"
                if not in_trick and airborne:
                    await kb.down("a")
                    await kb.down("s")
                    await kb.down("Shift")
                    in_trick = True
                    trick_start = asyncio.get_event_loop().time()
                    action = "START TRICK"
                    print(f"TAKEOFF at score={s['score']} speed={s['speed']} bottom={bottom}")
                elif in_trick:
                    elapsed = asyncio.get_event_loop().time() - trick_start
                    landed = bool(bottom and baseline and bottom > baseline - 30)
                    if landed or elapsed > 1.4:
                        await kb.up("a")
                        await kb.up("s")
                        await kb.up("Shift")
                        in_trick = False
                        action = "RELEASE TRICK"
                        print(f"LAND? score={s['score']} speed={s['speed']} bottom={bottom} elapsed={elapsed:.2f}")

                if s["score"] != last_score:
                    print(f"*** SCORE {last_score} -> {s['score']} at timer {s['timer']}")
                    last_score = s["score"]

                w.writerow([
                    datetime.now().isoformat(timespec="milliseconds"),
                    s["score"], s["speed"], s["timer"], bottom or "",
                    airborne, in_trick, action,
                ])
                if i % 25 == 0:
                    print(f"i={i} score={s['score']} speed={s['speed']} timer={s['timer']} bottom={bottom} base={baseline}")

            await kb.up("w")
            print("V3 finished. Log:", LOG)
            await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
