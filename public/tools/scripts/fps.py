import asyncio
from playwright.async_api import async_playwright
CDP = "http://127.0.0.1:9222"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp(CDP)
        pg = next(x for x in b.contexts[0].pages if "cork7" in x.url.lower())
        r = await pg.evaluate("""() => new Promise(res => {
            let n=0; const t0=performance.now();
            const f=()=>{ n++; if(performance.now()-t0<2000) requestAnimationFrame(f); else res({n, ms:performance.now()-t0}); };
            requestAnimationFrame(f);
        })""")
        print("rAF", r, "fps", r['n']/(r['ms']/1000))
        await b.close()

asyncio.run(main())
