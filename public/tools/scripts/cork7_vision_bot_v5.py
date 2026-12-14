"""Cork7 vision bot V5 — tracked rider + sustained airborne detection."""
import asyncio
import csv
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from playwright.async_api import async_playwright

from cork7_vision_bot import CDP, start_run, read_state, detect_rider

LOG = Path(__file__).with_name("cork7_v5_log.csv")
SHOT = Path(__file__).with_name("cork7_v5_latest.png")


def detect_rider_tracked(path, prev_center=None):
    img = np.array(Image.open(path).convert("RGB"))
    h, w = img.shape[:2]
    hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV)
    red = cv2.bitwise_or(
        cv2.inRange(hsv, (0, 150, 90), (12, 255, 255)),
        cv2.inRange(hsv, (170, 150, 90), (179, 255, 255)),
    )
    teal = cv2.inRange(hsv, (85, 60, 25), (125, 255, 220))
    mask = cv2.bitwise_or(red, teal)
    zone = np.zeros_like(mask)
    zone[int(h*0.25):int(h*0.95), int(w*0.35):int(w*0.65)] = 255
    mask = cv2.bitwise_and(mask, zone)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((7,7), np.uint8))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    candidates = []
    for c in contours:
        area = cv2.contourArea(c)
        if area < 250:
            continue
        x, y, ww, hh = cv2.boundingRect(c)
        cx, cy = x + ww/2, y + hh/2
        if not (h*0.3 < cy < h*0.9):
            continue
        candidates.append({"x":x,"y":y,"w":ww,"h":hh,"bottom":y+hh,"area":area,"cx":cx,"cy":cy})
    if not candidates:
        return None, prev_center
    if prev_center is not None:
        candidates.sort(key=lambda c: abs(c["cx"]-prev_center))
    else:
        candidates.sort(key=lambda c: -c["area"])
    best = candidates[0]
    return best, best["cx"]


async def main():
    with LOG.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["time","score","speed","timer","bottom","airborne","trick","action"])
        async with async_playwright() as p:
            b = await p.chromium.connect_over_cdp(CDP)
            pg = next(x for x in b.contexts[0].pages if "cork7" in x.url.lower())
            for _ in range(60):
                try:
                    txt = await pg.evaluate("document.body.innerText")
                    if "RIDE" in txt or "GAME MODE" in txt:
                        break
                except Exception:
                    pass
                await asyncio.sleep(0.5)
            await start_run(pg)
            await pg.bring_to_front()
            await pg.mouse.click(800,500)
            await pg.wait_for_timeout(300)
            kb = pg.keyboard
            await kb.down("w")

            baseline=None; samples=[]; prev=None
            air_frames=0; in_trick=False; trick_start=0
            last_score=0
            print("V5 started")
            for i in range(180):
                await pg.wait_for_timeout(80)
                s = await read_state(pg)
                await pg.screenshot(path=str(SHOT))
                a, prev = detect_rider_tracked(SHOT, prev)
                bottom = a["bottom"] if a else None
                if baseline is None and i>10 and bottom:
                    samples.append(bottom)
                    if len(samples)>=10:
                        baseline=int(np.median(samples)); print("baseline",baseline)

                airborne = bool(baseline and bottom and bottom < baseline-60)
                air_frames = air_frames+1 if airborne else 0
                action="W"

                if not in_trick and air_frames>=2:
                    await kb.down("a"); await kb.down("s"); await kb.down("Shift")
                    in_trick=True; trick_start=asyncio.get_event_loop().time()
                    action="START"; print(f"TAKEOFF score={s['score']} speed={s['speed']} bottom={bottom}")
                elif in_trick:
                    elapsed=asyncio.get_event_loop().time()-trick_start
                    landed=bool(bottom and baseline and bottom>baseline-25)
                    if landed or elapsed>1.0:
                        await kb.up("a"); await kb.up("s"); await kb.up("Shift")
                        in_trick=False; action="RELEASE"
                        print(f"LAND score={s['score']} speed={s['speed']} bottom={bottom} t={elapsed:.2f}")

                if s["score"]!=last_score:
                    print(f"*** SCORE {last_score} -> {s['score']} timer={s['timer']}")
                    last_score=s["score"]
                w.writerow([datetime.now().isoformat(timespec='milliseconds'),s['score'],s['speed'],s['timer'],bottom or '',air_frames>=2,in_trick,action])
                if i%30==0:
                    print(f"i={i} score={s['score']} speed={s['speed']} timer={s['timer']} bottom={bottom} base={baseline}")
            await kb.up("w")
            print("V5 finished",LOG)
            # do not close the CDP browser; leave it running for the next iteration

if __name__=="__main__":
    asyncio.run(main())
