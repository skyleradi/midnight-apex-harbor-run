"""Buy the body kit through the garage's own buttons and report what changed.

The upgrade panel is the only place the kit is sold, so this drives the real DOM: four clicks on the
BODY KIT row, reading the shell's part count, the grip number and the credits after every click.
Run with the game served on :8099.
"""
import asyncio
import json
from playwright.async_api import async_playwright

BASE = "http://127.0.0.1:8099/index.html"
PROBE = """async () => {
  const a = window.__apex;
  const pl = a.player;
  const level = pl.mesh.userData.kit.children.length;
  const row = [...document.querySelectorAll('#upgrades .up')]
    .find((node) => node.querySelector('.lb')?.textContent.trim().startsWith('BODY KIT'));
  return {
    kitParts: level,
    kitLevel: pl.bodykit,
    grip: Number(pl.grip.toFixed(3)),
    cash: a.save.cash,
    pips: row ? row.querySelectorAll('.pips i.f').length : null,
    button: row ? row.querySelector('button').textContent.trim() : null,
    buttonLive: row ? !row.querySelector('button').disabled : null,
  };
}"""


async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(args=["--use-gl=angle", "--enable-webgl", "--ignore-gpu-blocklist"])
        page = await browser.new_page(viewport={"width": 1280, "height": 720})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        await page.goto(f"{BASE}?shot=garage0", wait_until="load")
        await page.wait_for_function("window.__shotReady === true", timeout=120000)
        rows = []
        rows.append({"step": "stock", **(await page.evaluate(PROBE))})
        for step in range(1, 5):
            await page.evaluate("""() => {
              const row = [...document.querySelectorAll('#upgrades .up')]
                .find((n) => n.querySelector('.lb')?.textContent.trim().startsWith('BODY KIT'));
              row.querySelector('button').click();
            }""")
            await page.wait_for_timeout(120)
            rows.append({"step": f"buy{step}", **(await page.evaluate(PROBE))})
        # A fifth click must find nothing to sell: the row is at MAX and its button is dead.
        fifth = await page.evaluate("""() => {
          const row = [...document.querySelectorAll('#upgrades .up')]
            .find((n) => n.querySelector('.lb')?.textContent.trim().startsWith('BODY KIT'));
          row.querySelector('button').click();
          return { label: row.querySelector('button').textContent.trim(), disabled: row.querySelector('button').disabled };
        }""")
        saved = await page.evaluate("() => JSON.parse(localStorage.getItem('midnight-apex-save-v1') || '{}').upgrades")
        await browser.close()

    for row in rows:
        print(json.dumps(row))
    print("fifth click:", json.dumps(fifth), "still level", rows[-1]["kitLevel"])
    print("saved body level:", (saved or {}).get("ronin", {}).get("body"))
    print("pageerrors:", errors)

asyncio.run(main())
