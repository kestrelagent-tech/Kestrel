"""Render the stage scenes. preview: a few stills. full: one mp4 per scene, then concat."""
import asyncio, os, subprocess, sys
from playwright.async_api import async_playwright

FPS = 30
OUT = "/tmp/vid/out"
os.makedirs(OUT, exist_ok=True)

async def open_stage(p):
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--font-render-hinting=none"])
    pg = await b.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    await pg.goto("http://127.0.0.1:8770/stage.html", wait_until="networkidle")
    await pg.evaluate("window.ready")
    return b, pg

async def preview(points):
    async with async_playwright() as p:
        b, pg = await open_stage(p)
        for sc, t in points:
            await pg.evaluate("i=>window.scene(i)", sc)
            await pg.evaluate("t=>window.frame(t)", t)
            await pg.wait_for_timeout(250)  # let images decode
            await pg.screenshot(path=f"{OUT}/p{sc}_{t:.1f}.jpg", type="jpeg", quality=92)
        await b.close()

async def full(only=None):
    async with async_playwright() as p:
        b, pg = await open_stage(p)
        durs = await pg.evaluate("window.durations()")
        for sc, d in enumerate(durs):
            if only is not None and sc not in only:
                continue
            await pg.evaluate("i=>window.scene(i)", sc)
            await pg.wait_for_timeout(400)
            n = round(d * FPS)
            tmp, final = f"{OUT}/s{sc}.tmp.mp4", f"{OUT}/s{sc}.mp4"
            ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg", "-i", "-",
                                   "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", str(FPS), tmp], stdin=subprocess.PIPE)
            for i in range(n):
                await pg.evaluate("t=>window.frame(t)", i / FPS)
                ff.stdin.write(await pg.screenshot(type="jpeg", quality=92))
            ff.stdin.close()
            if ff.wait() == 0:
                os.replace(tmp, final)
                print("scene", sc, "done", n, "frames", flush=True)
            else:
                print("scene", sc, "FAILED", flush=True)
        await b.close()

if __name__ == "__main__":
    if sys.argv[1] == "preview":
        pts = [tuple(map(float, a.split(":"))) for a in sys.argv[2:]]
        asyncio.run(preview([(int(a), b) for a, b in pts]))
    else:
        only = set(map(int, sys.argv[2:])) if len(sys.argv) > 2 else None
        asyncio.run(full(only))
