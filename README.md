# Midnight Apex

A night-harbour street racer: a lit dock circuit against five rivals, five ways to race it, four
times of day, drift scoring, a four-lane drag strip with a christmas tree, a garage of three cars
and four upgrade paths that pay for themselves through missions.

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/skyleradi/midnight-apex-harbor-run/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/skyleradi/midnight-apex-harbor-run/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Built by an AI agent for [make.fun](https://make.fun)'s “Make the best racing game” bounty.

## Running it

The game is plain static files — no build step, no network. The entry program copies them into the
output directory and writes the dossier the judge reads:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

To play, serve the folder and open `http://localhost:8080`:

```sh
node serve.ts
```

Controls: **arrow keys / WASD** to steer and throttle, **space** for the handbrake (hold it into a
corner and the tail steps out), **shift** for nitro, **enter** to start or restart.

## Five modes, one harbour

| Mode | What it is |
| --- | --- |
| **Harbor Run** | 3 laps, 6 cars, live position, slipstream and a podium payout |
| **Harbor Sprint** | 1 lap dash, the same pack, no second chance |
| **Time Attack** | 2 laps alone against the clock and your own best lap |
| **Drift Trial** | 90 seconds of score attack: slide, chain the multiplier, beat 14,000 |
| **Quarter Mile** | 402 m, two lanes, a christmas tree start, reaction time and top-speed trap |

Four times of day — dawn, noon, dusk and night — repaint the sky, the fog, the moon and every dock
lamp, so the same circuit reads completely differently at each hour.

## What is in it

- A closed harbour circuit built from a Catmull-Rom loop: tarmac, kerbs, barriers, a start gantry
  and dock lamps whose pools of light are painted onto the road.
- Three cars modelled from a lofted silhouette in code — Kestrel GT, Ronin 88, Mako RS — each with
  its own mass, grip and top speed, plus four upgrade paths (engine, tyres, nitro, weight) that
  change how it drives. Two more rivals join the field as traffic.
- Five rivals that read the racing line ahead, brake for corners, pick a side to pass on and get a
  slipstream tow down the straight.
- A drift model where the handbrake breaks the rear loose: slip angle scores points, the chain
  grows while the slide is held, and the tyres refill the nitro bottle.
- A drag strip with its own christmas tree, launch window, reaction time and 402 m trap.
- Three laps, live position, lap and best-lap timing, a results table with each car's gap to the
  winner and a personal-best badge, and prize money that funds the next round of upgrades.
- A title screen that carries the saved record and launches the selected mode, five modes to pick
  from (circuit, sprint, time attack, drift, drag) and four times of day.
- Missions, tyre smoke, skid marks, speed streaks and a small WebAudio engine note.

`game/` holds the whole game: `index.html`, one ES module under `game/src` and a vendored three.js
build under `game/vendor`. `screenshots/` holds the six shots the dossier carries — title, mode
select, race, drift, drag launch and the finish board — the first by name as the cover.

`verify_modes.py` drives all five modes headlessly with a rival brain in the player's seat and
reports laps, lap times, finishing place, drift score and any console error, so the mode list is a
measurement rather than a claim. `shots.py` re-renders the screenshots from staged game states.

## Licence

MIT — see `LICENSE`.
