# Midnight Apex

A night-harbour street racer: three laps of a lit dock circuit against five rivals, with drift
handling, a garage of three cars, four upgrade paths and a set of missions that pay for them.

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

## What is in it

- A closed harbour circuit built from a Catmull-Rom loop: tarmac, kerbs, barriers, a start gantry
  and dock lamps whose pools of light are painted onto the road.
- Three cars modelled from a lofted silhouette in code — Kestrel GT, Ronin 88, Mako RS — each with
  its own mass, grip and top speed, plus four upgrade paths (engine, tyres, nitro, weight) that
  change how it drives.
- Five rivals that read the racing line ahead, brake for corners and pick a side to pass on.
- Three laps, live position, lap and best-lap timing, a results table and prize money that funds
  the next round of upgrades.
- Missions, tyre smoke, skid marks, speed streaks and a small WebAudio engine note.

`game/` holds the whole game: `index.html`, one ES module under `game/src` and a vendored three.js
build under `game/vendor`. `screenshots/` holds the four shots the dossier carries, the first by
name as the cover.

## Licence

MIT — see `LICENSE`.
