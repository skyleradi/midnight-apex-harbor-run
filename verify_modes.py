"""Drive every mode headlessly and report the outcome.

Circuit, sprint and time attack are driven by a rival brain; drag is driven straight (its own brain
targets the strip line, not the harbour circuit); drift runs its full 90-second timer. Reports lap
times, finishing place, drift score, NaN positions and console errors, so "all five modes work" is a
measurement rather than a claim.
"""
import asyncio
import json
from playwright.async_api import async_playwright

BASE = "http://127.0.0.1:8099/index.html"
JS = """
async (mode) => {
  const a = window.__apex;
  a.selectMode(mode);
  a.startRace();
  const race = a.race;
  const pilot = mode === 'drag' ? null : a.pilot();
  let nan = 0;
  let i = 0;
  for (; i < 60 * 240 && race.phase !== 'done'; i += 1) {
    const input = pilot
      ? pilot.think(1 / 60, race.player, race.field)
      : { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false };
    a.step(1 / 60, input);
    const p = race.player.position;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) nan += 1;
  }
  const cards = document.getElementById('results').classList.contains('on');
  return {
    mode,
    phase: race.phase,
    card: cards,
    simulated: Number((i / 60).toFixed(1)),
    lap: race.player.lap,
    bestLap: race.player.bestLap ? Number(race.player.bestLap.toFixed(2)) : null,
    place: document.getElementById('finplace').textContent,
    payout: document.getElementById('payout').textContent,
    driftScore: document.getElementById('driftscore').textContent,
    nan,
  };
}
"""


async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(args=["--use-gl=angle", "--enable-webgl", "--ignore-gpu-blocklist"])
        page = await browser.new_page(viewport={"width": 1280, "height": 720})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        await page.goto(BASE, wait_until="load")
        for mode in ["circuit", "sprint", "timeattack", "drift", "drag"]:
            try:
                row = await page.evaluate(JS, mode)
            except Exception as exc:  # noqa: BLE001 - report, keep sweeping
                row = {"mode": mode, "error": str(exc)[:220]}
            print(json.dumps(row))
        print("pageerrors:", errors)
        await browser.close()


asyncio.run(main())
