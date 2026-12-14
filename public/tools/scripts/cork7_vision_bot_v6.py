"""Cork7 vision bot V6 — robust restart + tracked rider."""
import asyncio, csv, re
from datetime import datetime
from pathlib import Path
import cv2, numpy as np
from PIL import Image
from playwright.async_api import async_playwright
from cork7_vision_bot import CDP

LOG = Path(__file__).with_name("cork7_v6_log.csv")
SHOT = Path(__file__).with_name("cork7_v6_latest.png")

async def body(pg):
    for _ in range(10):
        try:
            return await pg.evaluate("document.body.innerText")
        except Exception:
            await asyncio.sleep(0.3)
    return ""

async def click(pg, kind):
    if kind == "menu":
        js = """() => {const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('MENU')); if(b)b.click();}"""
    elif kind == "lobby":
        js = """() => {const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('Return to lobby')); if(b)b.click();}"""
    elif kind == "ride_enter":
        js = """() => {const b=[...document.querySelectorAll('button')].find(x=>{const t=x.textContent.toUpperCase();return t.includes('RIDE')&&t.includes('ENTER');}); if(b)b.click();}"""
    elif kind == "yard":
        js = """() => {const b=[...document.querySelectorAll('button')].find(x=>x.textContent.toUpperCase().includes('YARD')); if(b)b.click();}"""
    elif kind == "ride_solo":
        js = """() => {const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().toLowerCase()==='ride solo'); if(b)b.click();}"""
    else:
        return
    await pg.evaluate(js)

async def robust_restart(pg):
    for attempt in range(5):
        txt = await body(pg)
        if "GAME MODE" in txt and "RIDE" in txt:
            return True
        if "SCORE" in txt and "KM LEFT" in txt:
            await click(pg, "menu")
            await asyncio.sleep(0.6)
            await click(pg, "lobby")
            await asyncio.sleep(1.2)
            continue
        await asyncio.sleep(1)
    return False

async def start_fresh_run(pg):
    if not await robust_restart(pg):
        print("Could not reach lobby")
        return False
    await click(pg, "ride_enter")
    await asyncio.sleep(0.8)
    await click(pg, "yard")
    await asyncio.sleep(0.8)
    await click(pg, "ride_solo")
    for _ in range(120):
        txt = await body(pg)
        if "SKIP RIDE" in txt and "LOADING" not in txt and "PREPARING" not in txt:
            break
        await asyncio.sleep(0.5)
    await pg.evaluate("document.querySelector('button.fast-travel')?.click()")
    for _ in range(20):
        txt = await body(pg)
        if "SCORE" in txt and "00:00" in txt:
            speed = re.search(r"SPEED\s*\n\s*(\d+)", txt)
            if speed and int(speed.group(1)) > 0:
                return True
        await asyncio.sleep(0.2)
    return True

def detect(path, prev=None):
    img=np.array(Image.open(path).convert('RGB')); h,w=img.shape[:2]
    hsv=cv2.cvtColor(img,cv2.COLOR_RGB2HSV)
    red=cv2.bitwise_or(cv2.inRange(hsv,(0,150,90),(12,255,255)),cv2.inRange(hsv,(170,150,90),(179,255,255)))
    teal=cv2.inRange(hsv,(85,60,25),(125,255,220))
    mask=cv2.bitwise_or(red,teal)
    zone=np.zeros_like(mask); zone[int(h*.25):int(h*.95),int(w*.35):int(w*.65)]=255
    mask=cv2.bitwise_and(mask,zone)
    mask=cv2.morphologyEx(mask,cv2.MORPH_CLOSE,np.ones((7,7),np.uint8))
    cs,_=cv2.findContours(mask,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    cand=[]
    for c in cs:
        a=cv2.contourArea(c)
        if a<250: continue
        x,y,ww,hh=cv2.boundingRect(c); cx=x+ww/2; cy=y+hh/2
        if not h*.3<cy<h*.9: continue
        cand.append({'bottom':y+hh,'area':a,'cx':cx,'cy':cy})
    if not cand: return None,prev
    cand.sort(key=lambda c:(abs(c['cx']-prev) if prev is not None else -c['area']))
    return cand[0],cand[0]['cx']

async def main():
    with LOG.open('w',newline='',encoding='utf-8') as f:
        w=csv.writer(f); w.writerow(['t','score','speed','timer','bottom','air','trick','action'])
        async with async_playwright() as p:
            b=await p.chromium.connect_over_cdp(CDP)
            pg=next(x for x in b.contexts[0].pages if 'cork7' in x.url.lower())
            await pg.bring_to_front()
            ok=await start_fresh_run(pg)
            print('fresh run',ok)
            await pg.mouse.click(800,500); await asyncio.sleep(.3)
            kb=pg.keyboard; await kb.down('w')
            base=None; samples=[]; prev=None; air=0; trick=False; ts=0; last=0
            print('V6 started')
            for i in range(160):
                await asyncio.sleep(.08)
                txt=await body(pg)
                score=re.search(r'SCORE\s*\n\s*([\d,]+)',txt); score=int(score.group(1).replace(',','')) if score else -1
                speed=re.search(r'SPEED\s*\n\s*(\d+)',txt); speed=int(speed.group(1)) if speed else -1
                timer=re.search(r'(\d\d:\d\d)',txt); timer=timer.group(1) if timer else ''
                await pg.screenshot(path=str(SHOT))
                a,prev=detect(SHOT,prev); bottom=a['bottom'] if a else None
                if base is None and i>10 and bottom:
                    samples.append(bottom)
                    if len(samples)>=10: base=int(np.median(samples)); print('base',base)
                airborne=bool(base and bottom and bottom<base-60)
                air=air+1 if airborne else 0
                act='W'
                if not trick and air>=2:
                    await kb.down('a'); await kb.down('s'); await kb.down('Shift')
                    trick=True; ts=asyncio.get_event_loop().time(); act='START'
                    print(f'TAKEOFF s={score} v={speed} b={bottom}')
                elif trick:
                    el=asyncio.get_event_loop().time()-ts
                    landed=bool(bottom and base and bottom>base-25)
                    if landed or el>1.0:
                        await kb.up('a'); await kb.up('s'); await kb.up('Shift')
                        trick=False; act='RELEASE'
                        print(f'LAND s={score} v={speed} b={bottom} t={el:.2f}')
                if score!=last: print(f'*** SCORE {last}->{score} t={timer}'); last=score
                w.writerow([datetime.now().isoformat(timespec='milliseconds'),score,speed,timer,bottom or '',air>=2,trick,act])
                if i%30==0: print(f'i={i} s={score} v={speed} t={timer} b={bottom} base={base}')
            await kb.up('w')
            print('V6 done',LOG)

if __name__=='__main__': asyncio.run(main())
