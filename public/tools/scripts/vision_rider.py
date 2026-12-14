"""Cork7 vision rider v3 — minimap course following + jump-timed pops.

Orange dashes on the minimap mark upcoming jumps; cyan mark rails. We charge
Space on snow, release when a jump marker is close, and run a distinct trick
with grabs when AIR TIME appears. Real keyboard input only.
"""
import asyncio, csv, re, time
from datetime import datetime
from pathlib import Path
from playwright.async_api import async_playwright
from play_macro import setup, state
from minimap_nav import minimap_offset, minimap_jump_distance

CDP = "http://127.0.0.1:9222"
ROOT = Path(__file__).parent
SHOT = ROOT / "vision_rider_latest.png"
LOG = ROOT / "vision_rider_log.csv"

TRICKS = [
    ("a", "s", "Shift"),  # cork left + mute
    ("d", "s", "q"),      # cork right + tail
    ("a", "w", "e"),      # bio left + japan
    ("d", "w", "Shift"),  # bio right + mute
]


async def read_hud(pg):
    t = await pg.evaluate("document.body.innerText")
    m = re.search(r"AIR TIME\s*\n?\s*([\d.]+)", t)
    air = float(m.group(1)) if m else None
    s = re.search(r"SCORE\s*\n\s*([\d,]+)", t)
    sc = int(s.group(1).replace(",", "")) if s else -1
    sp = re.search(r"(?:SPEED|AIR TIME)\s*\n\s*([\d.]+)", t)
    spd = float(sp.group(1)) if sp else -1
    tm = re.search(r"(\d\d:\d\d)", t)
    return sc, (tm.group(1) if tm else ""), spd, air, "RESUME GAME" in t


async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp(CDP)
        pg, _ = await setup(b)
        await pg.bring_to_front()
        await pg.mouse.click(800, 500)
        await pg.wait_for_timeout(200)
        kb = pg.keyboard
        await kb.down("w")

        held, steer = set(), None
        trick_idx = 0
        in_air, air_start = False, 0.0
        space_down = False
        zero_since = None
        last_steer = last_shot = last_pop = last_log = 0.0
        off = jdist = None
        rows = []
        t0 = time.perf_counter()
        print("Vision rider v3 started")

        for i in range(600):
            await pg.wait_for_timeout(150)
            now = time.perf_counter()
            sc, clk, spd, air, menu = await read_hud(pg)
            if menu:
                print("MENU OPEN - stop"); break
            if spd == 0 and zero_since is None: zero_since = now
            elif spd > 2: zero_since = None

            # screenshot + minimap analysis, throttled
            if now - last_shot > 0.5:
                last_shot = now
                try:
                    await pg.screenshot(path=str(SHOT), timeout=5000)
                    off, _, _, _ = minimap_offset(SHOT)
                    jdist = minimap_jump_distance(SHOT)
                except Exception:
                    off = jdist = None

            if not air:
                if steer:
                    await kb.up(steer); steer = None
                if in_air:
                    for k in list(held): await kb.up(k)
                    held.clear(); in_air = False
                    trick_idx = (trick_idx + 1) % len(TRICKS)

                # no continuous steering - W-only kept speed in the baseline.
                # brief left nudge only when actually stalled.
                if zero_since and now - zero_since > 1.0:
                    if steer:
                        await kb.up(steer); steer = None
                    await kb.down("a"); steer = "a"; last_steer = now
                    zero_since = now - 0.5
                elif steer and now - last_steer > 0.4:
                    await kb.up(steer); steer = None

                # pop only near a jump marker; never hold Space while cruising
                if space_down and now - last_pop > 0.4:
                    await kb.up("Space"); space_down = False
                if not space_down and spd > 40 and now - last_pop > 3.0:
                    await kb.down("Space"); space_down = True; last_pop = now
            else:
                if steer:
                    await kb.up(steer); steer = None
                if space_down:
                    await kb.up("Space"); space_down = False
                if not in_air:
                    spin, flip, grab = TRICKS[trick_idx]
                    for k in (spin, flip, grab): await kb.down(k)
                    held = {spin, flip, grab}; in_air = True; air_start = now
                    print(f"AIR #{trick_idx+1} air={air:.1f} score={sc:,} speed={spd:.0f}")
                elif air > 0.9 or now - air_start > 1.6:
                    for k in list(held): await kb.up(k)
                    held.clear()

            if now - last_log >= 3:
                last_log = now
                print(f"t={now-t0:6.1f} game={clk} score={sc:>9,} spd={spd:>5.0f} "
                      f"air={air} off={off} jdist={jdist} trick={trick_idx+1 if in_air else '-'}")
            rows.append([datetime.now().isoformat(timespec="milliseconds"),
                         sc, clk, spd, air or "", in_air, trick_idx, off or "", jdist or ""])

        for k in list(held): await kb.up(k)
        if steer: await kb.up(steer)
        if space_down: await kb.up("Space")
        await kb.up("w")
        await pg.wait_for_timeout(2500)
        final = await read_hud(pg)
        print("FINAL", final[:4])
        with LOG.open("w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["time", "score", "timer", "speed", "airtime", "in_trick", "trick_idx", "offset", "jump_dist"])
            w.writerows(rows)
        print("log", LOG)
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
