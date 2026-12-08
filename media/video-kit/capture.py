"""Film the real dashboard (live scan data, local fonts) for the video."""
import asyncio, json
from playwright.async_api import async_playwright

HIST = open("/tmp/kpreview/hist.json").read()
FONT_CSS = "".join(
    "@font-face{font-family:'Schibsted Grotesk';font-style:normal;font-weight:%d;font-display:block;"
    "src:url(http://127.0.0.1:8770/fonts/schibsted-grotesk-latin-%d-normal.woff2) format('woff2')}" % (w, w)
    for w in (400, 500, 700, 900))

async def route(r):
    u = r.request.url
    if "127.0.0.1" in u:
        return await r.continue_()
    if "fonts.googleapis.com" in u:
        return await r.fulfill(status=200, body=FONT_CSS, content_type="text/css")
    if "history.json" in u:
        return await r.fulfill(status=200, body=HIST, content_type="application/json")
    return await r.abort()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        pg = await b.new_page(viewport={"width": 1600, "height": 900}, device_scale_factor=1.2)
        await pg.add_init_script("localStorage.setItem('kestrel-theme','dark');localStorage.setItem('kestrel-nav','open')")
        await pg.route("**/*", route)
        await pg.goto("http://127.0.0.1:8766/", wait_until="networkidle")
        await pg.evaluate("document.fonts.ready")
        await pg.wait_for_timeout(4000)
        await pg.screenshot(path="/tmp/vid/shots/hero.jpg", type="jpeg", quality=92)
        await pg.evaluate("document.querySelectorAll('.reveal').forEach(e=>e.classList.add('in'))")
        for sel, name in [(".hz-card", "gapmap"), ("#board", "board"), ("#play", "play")]:
            await pg.evaluate("s=>{const e=document.querySelector(s);window.scrollTo(0,e.getBoundingClientRect().top+scrollY-40)}", sel)
            await pg.wait_for_timeout(1200)
            await pg.screenshot(path="/tmp/vid/shots/%s.jpg" % name, type="jpeg", quality=92)
        # detail sheet of the token closest to the 2% line
        await pg.evaluate("window.scrollTo(0,0)")
        await pg.goto("http://127.0.0.1:8766/?t=GLXY", wait_until="networkidle")
        await pg.wait_for_timeout(3500)
        await pg.screenshot(path="/tmp/vid/shots/sheet.jpg", type="jpeg", quality=92)
        await b.close()

asyncio.run(main())
