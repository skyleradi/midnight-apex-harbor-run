"""Render the entry's four screenshots from real staged game states.

Cover first by name: a full pack at speed with the road lit by the headlights, the bar part-drained
and the lap/speed HUD reading, then the start/finish gantry over the grid, then the drift trial,
then the quarter-mile christmas tree. Every frame is the game itself, staged and driven, not a mock.
"""
import asyncio
import sys
from playwright.async_api import async_playwright

SHOTS = [
    ("title", "1-title"),
    ("setup", "2-modes"),
    ("pack", "3-race-pack"),
    ("drift", "4-drift-trial"),
    ("drag", "5-drag-strip"),
    ("finish", "6-finish-board"),
]
BASE = "http://127.0.0.1:8099/index.html"


async def main(only):
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(args=["--use-gl=angle", "--enable-webgl", "--ignore-gpu-blocklist"])
        page = await browser.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        page.on("pageerror", lambda e: print("pageerror:", str(e)[:300]))
        for stage, name in SHOTS:
            if only and stage not in only:
                continue
            await page.goto(f"{BASE}?shot={stage}", wait_until="load")
            await page.wait_for_function("window.__shotReady === true", timeout=180000)
            await page.wait_for_timeout(500)
            path = f"/root/racing/ship/screenshots/{name}.jpg"
            await page.screenshot(path=path, type="jpeg", quality=88, animations="disabled")
            print("shot", path)
        await browser.close()

asyncio.run(main(sys.argv[1:]))
