"""Render the entry's four dossier screenshots, plus the extras kept in the repo.

Cover first by name: a full pack at speed with the road lit by the headlights, the bar part-drained
and the lap/speed HUD reading. Then the garage mid-build with the body kit bolted on and the upgrade
panel open, then the drift trial, then the results board. The grid start, the mode select and the
drag launch are extra shots in the repo, not in the dossier (four is the cap). Every frame is the
game itself, staged and driven, not a mock.
"""
import asyncio
import sys
from playwright.async_api import async_playwright

# The dossier's four, in contact-sheet order: cover, then the row beneath it.
SHOTS = [
    ("tv960", "screenshots/1-race-pack"),
    ("launch", "screenshots/2-lights-out"),
    ("drift", "screenshots/3-drift-trial"),
    ("win", "screenshots/4-finish-board"),
]

# Kept in the repo for the reader who clones it; the dossier holds only the four above.
EXTRA = [
    ("garage", "extra_shots/garage"),
    ("grid", "extra_shots/grid-start"),
    ("setup", "extra_shots/mode-select"),
    ("drag", "extra_shots/drag-launch"),
]
BASE = "http://127.0.0.1:8099/index.html"


async def main(only):
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(args=["--use-gl=angle", "--enable-webgl", "--ignore-gpu-blocklist"])
        page = await browser.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        page.on("pageerror", lambda e: print("pageerror:", str(e)[:300]))
        for stage, name in SHOTS + EXTRA:
            if only and stage not in only:
                continue
            await page.goto(f"{BASE}?shot={stage}", wait_until="load")
            await page.wait_for_function("window.__shotReady === true", timeout=180000)
            await page.wait_for_timeout(500)
            path = f"/root/racing/ship/{name}.jpg"
            await page.screenshot(path=path, type="jpeg", quality=88, animations="disabled")
            print("shot", path)
        await browser.close()

asyncio.run(main(sys.argv[1:]))
