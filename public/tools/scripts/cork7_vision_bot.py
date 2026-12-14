"""Cork7 vision bot — Version 1 prototype.

Closed-loop controller:
  - Playwright CDP connection to the running Chromium/Brave browser
  - DOM reads for score / speed / timer / location
  - OpenCV detection of the rider (red skis) in screenshots
  - Trusted keyboard input via Playwright (proper key codes, unlike OS keybd_event)
  - Logs every observation and action to cork7_vision_log.csv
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

CDP = "http://127.0.0.1:9223"
LOG = Path(__file__).with_name("cork7_vision_log.csv")
SHOT = Path(__file__).with_name("cork7_vision_latest.png")


async def click_contains(page, text):
    await page.evaluate(
        """(t) => {
            const u=t.toUpperCase();
            const b=[...document.querySelectorAll('button')].find(x=>x.textContent.toUpperCase().includes(u));
            if(b) b.click();
        }""",
        text,
    )


async def start_run(page):
    txt = await page.evaluate("document.body.innerText")
    if "SCORE" in txt and "KM LEFT" in txt:
        # Already in a run: open menu and return to lobby before starting fresh
        await page.evaluate(
            """() => {
                const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('MENU'));
                if(b) b.click();
            }"""
        )
        await page.wait_for_timeout(500)
        await page.evaluate(
            """() => {
                const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('Return to lobby'));
                if(b) b.click();
            }"""
        )
        await page.wait_for_timeout(1000)
        txt = await page.evaluate("document.body.innerText")
        if "GAME MODE" not in txt:
            await page.reload()
            await page.wait_for_timeout(3000)

    # Open park select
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
    await page.evaluate("document.querySelector('button.fast-travel')?.click()")
    await page.wait_for_timeout(800)


async def read_state(page):
    txt = await page.evaluate("document.body.innerText")
    score = re.search(r"SCORE\s*\n\s*([\d,]+)", txt)
    speed = re.search(r"SPEED\s*\n\s*(\d+)", txt)
    timer = re.search(r"(\d\d:\d\d)", txt)
    loc = txt.split("\n")[2] if len(txt.split("\n")) > 2 else ""
    return {
        "score": int(score.group(1).replace(",", "")) if score else -1,
        "speed": int(speed.group(1)) if speed else -1,
        "timer": timer.group(1) if timer else "",
        "location": loc,
        "raw": txt.replace("\n", " | ")[:300],
        "loading": "LOADING" in txt or "PREPARING" in txt,
        "gondola": "GONDOLA" in txt or "DRAG LIFT" in txt,
        "menu": "RESUME GAME" in txt,
    }


def detect_rider(path):
    """Detect red skis / teal jacket in lower-center of the frame."""
    img = np.array(Image.open(path).convert("RGB"))
    h, w = img.shape[:2]
    hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV)

    # Red skis: hue near 0 or 179, high saturation
    red1 = cv2.inRange(hsv, (0, 150, 90), (12, 255, 255))
    red2 = cv2.inRange(hsv, (170, 150, 90), (179, 255, 255))
    red = cv2.bitwise_or(red1, red2)

    # Teal jacket / dark gear: hue ~85-125, low value in shade
    teal = cv2.inRange(hsv, (85, 60, 25), (125, 255, 220))

    mask = cv2.bitwise_or(red, teal)
    # Restrict to center-lower region where the rider is
    zone = np.zeros_like(mask)
    zone[int(h * 0.25):int(h * 0.95), int(w * 0.30):int(w * 0.70)] = 255
    mask = cv2.bitwise_and(mask, zone)
    kernel = np.ones((5, 5), np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return None
    c = max(contours, key=cv2.contourArea)
    if cv2.contourArea(c) < 120:
        return None
    x, y, ww, hh = cv2.boundingRect(c)
    return {"x": x, "y": y, "w": ww, "h": hh, "bottom": y + hh, "area": cv2.contourArea(c)}


async def main():
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with LOG.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["time", "t", "score", "speed", "location", "rider_bottom", "rider_area", "airborne", "action"])

        async with async_playwright() as p:
            browser = await p.chromium.connect_over_cdp(CDP)
            page = next(pg for pg in browser.contexts[0].pages if "cork7" in pg.url.lower())

            await start_run(page)
            await page.bring_to_front()
            await page.mouse.click(800, 500)
            await page.wait_for_timeout(300)
            print("Run started")

            keyboard = page.keyboard
            baseline_bottom = None
            log = lambda t, s, a, act="": w.writerow([
                datetime.now().isoformat(timespec="milliseconds"), t,
                s["score"], s["speed"], s["location"],
                a["bottom"] if a else "", a["area"] if a else "",
                bool(baseline_bottom and a and a["bottom"] < baseline_bottom - 35),
                act,
            ])

            # Phase 1: tuck until we are fast enough to reach a feature
            await keyboard.down("w")
            popped = False
            for i in range(120):
                await page.wait_for_timeout(100)
                s = await read_state(page)
                await page.screenshot(path=str(SHOT))
                a = detect_rider(SHOT)
                if a and baseline_bottom is None and not s["loading"]:
                    baseline_bottom = a["bottom"]
                log(f"tuck{i}", s, a, "W")
                if i % 10 == 0:
                    print(f"tuck  score={s['score']} speed={s['speed']} timer={s['timer']}")
                if s["speed"] >= 65 and s["timer"] >= "00:05":
                    break

            # Phase 1b: hold Space and wait for the charged-pop signal
            await keyboard.down("Space")
            for i in range(40):
                await page.wait_for_timeout(100)
                s = await read_state(page)
                await page.screenshot(path=str(SHOT))
                a = detect_rider(SHOT)
                log(f"charge{i}", s, a, "W+Space")
                if "RELEASE TO POP" in s["raw"]:
                    popped = True
                    break

            # Phase 2: release pop, hold a cork grab briefly, then let it settle
            await keyboard.up("Space")
            if popped:
                await keyboard.down("a")
                await keyboard.down("s")
                await keyboard.down("Shift")
                for i in range(5):
                    await page.wait_for_timeout(100)
                    s = await read_state(page)
                    await page.screenshot(path=str(SHOT))
                    a = detect_rider(SHOT)
                    log(f"air{i}", s, a, "A+S+Shift")
                    print(f"air   score={s['score']} speed={s['speed']} rider={a['bottom'] if a else None}")
                await keyboard.up("a")
                await keyboard.up("s")
                await keyboard.up("Shift")

            # Phase 3: observe landing
            for i in range(20):
                await page.wait_for_timeout(150)
                s = await read_state(page)
                await page.screenshot(path=str(SHOT))
                a = detect_rider(SHOT)
                log(f"land{i}", s, a, "released")
                print(f"land  score={s['score']} speed={s['speed']} timer={s['timer']}")
            await keyboard.up("w")

            print("V1 prototype finished. Log:", LOG)
            await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
