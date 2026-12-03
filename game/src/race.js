// One race, start to results. A race can be five things — a three-lap circuit, a one-lap sprint, a
// solo time attack, a drift trial against the clock, or a quarter-mile drag — and everything that
// changes between them lives in MODES. The grid, the countdown, the clocks, the lap counting, the
// order, the drift score, the nitro bottle, the slipstream and the flag all live here.
import * as THREE from '../vendor/three.module.min.js';
import { RivalBrain, DragBrain } from './ai.js';
import { DRAG, setTree } from './dragstrip.js';
import { prizeFor } from './garage.js';
import { ROAD_WIDTH, headingAt, mapPoint, nearestSample, pointOnLine, samples } from './track.js';

const SEGMENTS = samples.length;

/** Everything that makes one mode different from another. */
export const MODES = {
  circuit: { title: 'HARBOR RUN', laps: 3, rivals: 5, timer: 0, lapsLabel: '3 LAPS', blurb: '3 laps · 6 cars' },
  sprint: { title: 'HARBOR SPRINT', laps: 1, rivals: 5, timer: 0, lapsLabel: '1 LAP', blurb: '1 lap dash · 6 cars' },
  timeattack: { title: 'TIME ATTACK', laps: 2, rivals: 0, timer: 0, lapsLabel: '2 LAPS', blurb: '2 laps · solo clock' },
  drift: { title: 'DRIFT TRIAL', laps: 0, rivals: 0, timer: 90, lapsLabel: '90 SECONDS', blurb: '90 s · score attack' },
  drag: { title: 'QUARTER MILE', laps: 0, rivals: 1, timer: 0, lapsLabel: '402 METRES', blurb: '402 m · tree start' },
};

export const LAPS = MODES.circuit.laps;
export const DRIFT_TARGET = 14000;

export class Race {
  constructor(scene, save, effects, hud, fleet, config = {}) {
    this.scene = scene;
    this.hud = hud;
    this.effects = effects;
    this.mode = MODES[config.mode] ? config.mode : 'circuit';
    this.rules = MODES[this.mode];
    this.laps = this.rules.laps;
    this.phase = 'countdown';
    this.lastStep = 4;
    this.clock = 0;
    this.countdown = this.mode === 'drag' ? 3.9 : 3.4;
    this.raceTime = 0;
    this.playerLapStart = 0;
    this.driftScore = 0;
    this.driftChain = 1;
    this.driftBestChain = 1;
    this.driftHeld = 0;
    this.driftBanked = 0;
    this.nitroUses = 0;
    this.wasNitro = false;
    this.finishFlash = 0;
    this.drainTimer = 1.4;
    this.timer = this.rules.timer;
    this.timeLeft = this.rules.timer;
    this.topSpeedSeen = 0;
    this.tree = config.tree ?? null;
    this.treeStage = 4;

    this.player = fleet.player;
    const opponents = this.rules.rivals === 0 ? [] : fleet.rivals.slice(0, this.rules.rivals);
    this.rivals = opponents;
    this.field = [this.player, ...opponents];
    this.hidden = fleet.cars.filter((car) => !this.field.includes(car));

    this.field.forEach((car) => {
      car.lap = 0;
      car.lapStart = 0;
      car.finished = false;
      car.finishTime = 0;
      car.bestLap = null;
      car.lastLap = null;
      car.nitro = 100;
      car.prevProgress = 0;
      car.progress = 0;
      car.sampleIndex = 0;
      car.draft = 0;
      car.launchBoost = 0;
      car.bog = 0;
      car.mesh.visible = true;
    });
    for (const car of this.hidden) car.mesh.visible = false;

    if (this.mode === 'drag') {
      this.brains = [new DragBrain(opponents[0], DRAG.lane, 1)];
      this.jumped = false;
      this.reaction = null;
      this.launched = false;
      this.rivalLaunched = false;
      this.playerEt = null;
      this.rivalEt = null;
      this.trap = 0;
    } else {
      this.brains = opponents.map((car, index) => new RivalBrain(car, index));
    }

    this.placeGrid();
    hud.configure(this.mode, this.laps, DRIFT_TARGET);
  }

  /** The start: two lanes on the strip, or a two-by-two grid behind the gantry with the player last. */
  placeGrid() {
    if (this.mode === 'drag') {
      this.player.placeAt(new THREE.Vector3(-DRAG.lane, 0, DRAG.gridZ), 0);
      this.player.sampleIndex = 0;
      this.player.progress = 0;
      this.mainRival().placeAt(new THREE.Vector3(DRAG.lane, 0, DRAG.gridZ - 1.2), 0);
      for (const car of this.field) { car.mapX = 0.5; car.mapY = 0.5; }
      return;
    }

    if (this.rivals.length === 0) {
      const position = pointOnLine(0.028, 3.1);
      this.player.placeAt(position, headingAt(0.028));
      this.player.sampleIndex = nearestSample(position);
      this.player.progress = this.player.sampleIndex / SEGMENTS;
      this.player.prevProgress = this.player.progress;
      this.player.mapX = 0.5; this.player.mapY = 0.5;
      return;
    }

    const order = [...this.rivals, this.player];
    order.forEach((car, index) => {
      const row = Math.floor(index / 2);
      const side = index % 2 === 0 ? -3.1 : 3.1;
      const t = 0.032 - row * 0.0086 - (index % 2) * 0.0014;
      const position = pointOnLine(t, side);
      car.placeAt(position, headingAt(t));
      car.sampleIndex = nearestSample(position);
      car.progress = car.sampleIndex / SEGMENTS;
      car.prevProgress = car.progress;
      car.lap = 0;
      car.mapX = 0.5; car.mapY = 0.5;
    });
  }

  mainRival() { return this.rivals[0]; }

  playerInput(keys) {
    return {
      steer: (keys.left ? 1 : 0) - (keys.right ? 1 : 0),
      throttle: keys.up ? 1 : 0,
      brake: keys.down ? 1 : 0,
      handbrake: keys.drift,
      nitro: keys.nitro,
    };
  }

  update(dt, keys, autopilot = null) {
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const step = Math.ceil(this.countdown);
      if (this.mode === 'drag') {
        // The tree: amber pairs count 3, 2, 1, then green. It is the countdown the player watches.
        const stage = Math.min(3, Math.max(0, 3 - step));
        if (stage !== this.treeStage) {
          this.treeStage = stage;
          this.effects.audio?.beep(stage === 3 ? 880 : 440, stage === 3 ? 0.3 : 0.1);
        }
        this.applyTree();
      } else if (step !== this.lastStep && step > 0 && step <= 3) {
        this.lastStep = step;
        this.hud.countdown(String(step));
        this.effects.audio?.beep(step === 1 ? 620 : 440, 0.12);
      }
      const input = autopilot ?? this.playerInput(keys);
      if (this.mode === 'drag' && input.throttle && this.countdown > 1.0) this.jumped = true;
      if (this.countdown <= 0) {
        this.phase = 'running';
        if (this.mode !== 'drag') {
          this.hud.countdown('GO', true);
          this.hud.banner(`${this.rules.title} — ${this.rules.lapsLabel}`, 3.0);
          this.effects.audio?.beep(880, 0.3);
        }
        if (this.mode === 'drag') {
          this.treeStage = 3;
          this.applyTree();
          this.effects.audio?.beep(880, 0.3);
          this.hud.banner('GO', 0.9);
          if (this.jumped) {
            this.player.bog = 1.1;
            this.hud.toast('JUMPED START', 'Hold still until the green light.', 3);
          }
        }
        if (this.mode === 'drift') {
          this.hud.banner('DRIFT TRIAL — 90 SECONDS', 3.0);
        }
      }
      this.syncAll(dt);
      return;
    }

    if (this.phase !== 'running' && this.phase !== 'draining') return;

    this.clock += dt;
    if (this.phase === 'running') this.raceTime += dt;

    if (this.mode === 'drag') {
      this.dragStep(dt, keys, autopilot);
    } else {
      const input = autopilot ? autopilot : this.playerInput(keys);
      this.updateCar(this.player, input, dt, true);
      this.brains.forEach((brain, index) => {
        const car = this.rivals[index];
        this.updateCar(car, brain.think(dt, this.player, this.field), dt, false);
      });
      this.order();
      this.scoreDrift(dt);
      this.slipstream();
      this.checkFinish(dt);
    }

    this.syncAll(dt);
  }

  /** Light the christmas tree in the strip's group, whatever state the countdown is in. */
  applyTree() {
    if (this.tree) setTree(this.tree, this.treeStage);
  }

  updateCar(car, input, dt, isPlayer) {
    car.brake = input.brake;
    car.update(dt, input);
    const index = nearestSample(car.position, car.sampleIndex);
    car.sampleIndex = index;
    const progress = index / SEGMENTS;
    if (car.prevProgress > 0.72 && progress < 0.28) {
      const lapTime = this.raceTime - (car.lapStart ?? 0);
      car.lap += 1;
      car.lapStart = this.raceTime;
      // A crossing in the first second is the grid rolling over the line, not a lap: it must not
      // become a best lap (or, in sprint, the whole race).
      if (lapTime > 1.0) {
        car.lastLap = lapTime;
        if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
        if (isPlayer) this.onPlayerLap(lapTime);
      }
    }
    car.prevProgress = progress;
    car.progress = progress + car.lap;
    const sample = samples[index];
    let distance = car.trackDistance(sample);
    // The guard rail is solid: a car that reaches it is pushed back onto the tarmac and loses the
    // speed it was carrying outward, so no one can leave the harbour and drive into the sea.
    const limit = ROAD_WIDTH / 2 + 1.0;
    if (distance > limit) {
      const outward = car.position.clone().sub(sample.point).setY(0);
      if (outward.lengthSq() < 1e-6) outward.set(1, 0, 0); else outward.normalize();
      car.position.addScaledVector(outward, -(distance - limit));
      const away = car.velocity.x * outward.x + car.velocity.y * outward.z;
      if (away > 0) {
        car.velocity.x -= outward.x * away * 1.2;
        car.velocity.y -= outward.z * away * 1.2;
        car.crash = 1;
        if (isPlayer && away > 5) {
          this.effects.audio?.beep(120, 0.12);
          this.hud.banner('WALL', 0.5);
        }
      }
      car.velocity.multiplyScalar(0.93);
      distance = limit;
    }
    car.crash = Math.max(0, car.crash - dt * 2.2);
    car.applyOffRoad(distance);
    const point = mapPoint(car.position);
    car.mapX = point.x;
    car.mapY = point.y;

    if (isPlayer) {
      this.emitPlayerEffects(car, distance, dt);
      this.topSpeedSeen = Math.max(this.topSpeedSeen, car.speedKmh);
    } else if (car.drift > 0.3) {
      this.effects.smoke.emit(car.position.clone().add(new THREE.Vector3(
        -Math.sin(car.yaw) * 1.4, 0, -Math.cos(car.yaw) * 1.4,
      )), 0.6);
    }
  }

  /** Smoke, marks and sparks where the player's rear tyres meet the road. */
  emitPlayerEffects(car, distance, dt) {
    const rear = car.position.clone().add(new THREE.Vector3(
      Math.sin(car.yaw) * -1.45, 0, Math.cos(car.yaw) * -1.45,
    ));
    if (car.drift > 0.18) {
      const side = new THREE.Vector3(Math.cos(car.yaw), 0, -Math.sin(car.yaw));
      for (const offset of [-0.86, 0.86]) {
        const spot = rear.clone().addScaledVector(side, offset);
        if (Math.random() < Math.min(0.9, car.drift + 0.25)) {
          this.effects.smoke.emit(spot, 0.5 + car.drift);
          this.effects.skids.stamp(spot.x, spot.z, car.yaw, 0.75 + car.drift * 0.5);
        }
      }
    }
    if (distance > ROAD_WIDTH / 2 - 0.4) {
      if (Math.random() < 0.5) this.effects.smoke.emit(rear, 0.7, 0x8a6a4a);
      this.effects.skids.stamp(rear.x, rear.z, car.yaw, 0.5);
    }
  }

  /** Points for holding a slide; the chain grows the longer it is held, and the tyres refill nitro. */
  scoreDrift(dt) {
    const car = this.player;
    if (car.drift > 0.12 && car.speed > 8) {
      this.driftHeld += dt;
      this.driftChain = 1 + Math.min(4, Math.floor(this.driftHeld / 0.9));
      this.driftBestChain = Math.max(this.driftBestChain, this.driftChain);
      const points = dt * (10 + car.speed * 1.6) * (0.5 + car.drift) * 6.2 * this.driftChain;
      this.driftScore += points;
      this.driftBanked += points;
      // A slide charges the bottle: NFS hands you nitro for driving badly, and so do we.
      car.nitro = Math.min(car.nitroMax, car.nitro + dt * 9 * car.drift);
      if (this.driftHeld > 0.5 && Math.random() < dt * 4) {
        this.hud.drift(Math.round(this.driftScore), this.driftChain);
      }
    } else if (this.driftHeld > 0.55) {
      this.driftHeld = 0;
      this.driftChain = 1;
    } else {
      this.driftHeld = 0;
    }

    if (car.nitroOn && !this.wasNitro) {
      this.nitroUses += 1;
      this.effects.audio?.boost();
      this.hud.banner('NITRO', 0.9);
    }
    this.wasNitro = car.nitroOn;
  }

  /** A car tucked in behind another gets a small pull; the HUD whispers about it. */
  slipstream() {
    const car = this.player;
    let best = 0;
    const fx = Math.sin(car.yaw);
    const fz = Math.cos(car.yaw);
    for (const other of this.field) {
      if (other === car) continue;
      const dx = other.position.x - car.position.x;
      const dz = other.position.z - car.position.z;
      const ahead = dx * fx + dz * fz;
      const side = Math.abs(dx * fz - dz * fx);
      if (ahead > 2.5 && ahead < 19 && side < 3.4) {
        best = Math.max(best, 0.17 * (1 - ahead / 22));
      }
    }
    car.draft = best;
    if (best > 0.08 && Math.random() < 0.012) this.hud.banner('SLIPSTREAM', 0.6);
  }

  onPlayerLap(lapTime) {
    this.playerLapStart = this.raceTime;
    if (this.player.lap < this.laps) {
      this.hud.banner(this.player.lap === this.laps - 1 ? 'FINAL LAP' : `LAP ${this.player.lap + 1} OF ${this.laps}`, 2.0);
      this.effects.audio?.beep(700, 0.08);
    }
  }

  checkFinish(dt) {
    if (this.laps > 0) {
      for (const car of this.field) {
        if (!car.finished && car.lap >= this.laps) {
          car.finished = true;
          car.finishTime = this.raceTime;
          if (car === this.player) {
            this.phase = 'draining';
            this.drainTimer = 1.4;
            this.finishFlash = 1;
            this.effects.audio?.beep(990, 0.5);
            this.hud.banner('FINISH', 2.2);
          }
        }
      }
    }
    if (this.mode === 'drift') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0 && this.phase === 'running') {
        this.phase = 'draining';
        this.drainTimer = 1.2;
        this.effects.audio?.beep(990, 0.5);
        this.hud.banner('TIME UP', 2.0);
      }
    }
    if (this.phase === 'draining') {
      this.drainTimer -= dt;
      if (this.drainTimer <= 0) this.phase = 'done';
    }
  }

  /** The quarter mile: one launch window, two lanes, the finish line at 402 metres. */
  dragStep(dt, keys, autopilot) {
    const input = autopilot ?? this.playerInput(keys);
    if (!this.launched && input.throttle && !this.jumped) {
      this.launched = true;
      this.reaction = this.raceTime;
      if (this.reaction <= 0.5) this.player.launchBoost = 1.5;
    }
    if (!this.rivalLaunched && this.raceTime > 0.16) {
      this.rivalLaunched = true;
      this.mainRival().launchBoost = 0.9;
    }
    this.updateDragCar(this.player, input, dt, true);
    const rivalInput = this.rivalLaunched
      ? this.brains[0].think(dt)
      : { steer: 0, throttle: 0, brake: 0, handbrake: false, nitro: false };
    this.updateDragCar(this.mainRival(), rivalInput, dt, false);
    this.checkDragFinish(dt);
  }

  updateDragCar(car, input, dt, isPlayer) {
    car.brake = input.brake;
    car.update(dt, input);
    const distance = car.position.z - DRAG.startZ;
    car.dragDistance = distance;
    if (car.position.x < -DRAG.half + 1.2) car.position.x = -DRAG.half + 1.2;
    if (car.position.x > DRAG.half - 1.2) car.position.x = DRAG.half - 1.2;
    const point = mapPoint(car.position);
    car.mapX = 0.5; car.mapY = point.y;
    if (isPlayer) {
      this.emitPlayerEffects(car, 0, dt);
      this.topSpeedSeen = Math.max(this.topSpeedSeen, car.speedKmh);
      this.trap = Math.max(this.trap, car.speedKmh);
    }
  }

  checkDragFinish(dt) {
    const player = this.player;
    const rival = this.mainRival();
    if (player.finished && rival.finished && this.phase === 'running') { /* both home */ }
    if (!player.finished && player.position.z - DRAG.startZ >= DRAG.length) {
      player.finished = true;
      this.playerEt = this.raceTime;
      player.finishTime = this.raceTime;
      this.phase = 'draining';
      this.drainTimer = 1.2;
      this.effects.audio?.beep(990, 0.5);
      this.hud.banner('FINISH', 2.0);
    }
    if (!rival.finished && rival.position.z - DRAG.startZ >= DRAG.length) {
      rival.finished = true;
      this.rivalEt = this.raceTime;
      rival.finishTime = this.raceTime;
    }
    if (this.phase === 'draining') {
      this.drainTimer -= dt;
      if (this.drainTimer <= 0) this.phase = 'done';
    }
  }

  /** Places by distance covered: laps plus how far round this lap, unless already finished. */
  order() {
    const ranked = [...this.field].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    ranked.forEach((car, index) => { car.place = index + 1; });
    this.player.place = ranked.indexOf(this.player) + 1;
    this.hud.setPosition(this.player.place, this.field.length);
    // The pace the race has run so far turns progress into seconds for the field list; before the
    // first lap is done there is no pace yet, and the list falls back to its own default.
    const pace = this.player.progress > 0.35 ? this.raceTime / this.player.progress : 0;
    this.hud.setOrder(ranked, this.player, pace);
    if (this.mode === 'drift') {
      // No pack to place against: the line carries the score target instead of 1 / 1.
      this.hud.posLine.innerHTML = `TARGET <b>${DRIFT_TARGET.toLocaleString('en-US')}</b>`;
      this.hud.posLine.style.display = '';
    } else if (this.mode === 'drag') {
      // Two lanes, one distance: a place out of six belongs to the circuit, not the strip.
      this.hud.posLine.innerHTML = '402 METRES';
      this.hud.posLine.style.display = '';
    } else if (this.mode === 'timeattack') {
      this.hud.posLine.style.display = 'none';
    } else {
      this.hud.posLine.style.display = '';
    }
  }

  syncAll(dt) {
    for (const car of this.field) car.syncMesh(dt);
    const player = this.player;

    if (this.mode === 'drag') {
      this.hud.setSpeed(player.speedKmh, player.gear, player.rpm, player.nitro, player.nitroOn);
      this.hud.setDrag(Math.min(DRAG.length, Math.max(0, player.position.z - DRAG.startZ)), this.raceTime, DRAG.length);
      this.hud.drawMap(this.field, player, true);
      return;
    }

    if (this.mode === 'drift') {
      this.hud.setLapBig(`TIME<small>${Math.ceil(this.timeLeft)}s</small>`);
      this.hud.setClocks(this.raceTime, this.timeLeft, player.bestLap);
      this.hud.setSpeed(player.speedKmh, player.gear, player.rpm, player.nitro, player.nitroOn);
      this.hud.setScore(Math.round(this.driftScore), this.driftChain, DRIFT_TARGET);
      this.hud.drawMap(this.field, player);
      return;
    }

    this.hud.setLap(Math.min(this.laps, Math.max(1, player.lap + 1)));
    this.hud.setClocks(this.raceTime - this.playerLapStart, this.raceTime, player.bestLap);
    this.hud.setSpeed(player.speedKmh, player.gear, player.rpm, player.nitro, player.nitroOn);
    this.hud.setScore(Math.round(this.driftScore), this.driftChain, 0);
    this.hud.drawMap(this.field, player);
  }

  /** Everything the results board and the garage need after the flag. */
  results() {
    if (this.mode === 'drag') {
      const won = this.playerEt !== null && (this.rivalEt === null || this.playerEt <= this.rivalEt);
      const player = this.player;
      const rival = this.mainRival();
      const reaction = this.reaction;
      return {
        mode: 'drag',
        place: won ? 1 : 2,
        time: this.playerEt ?? this.raceTime,
        bestLap: null,
        driftScore: 0,
        nitroUses: this.nitroUses,
        prize: won ? 950 : 480,
        headers: ['POS', 'DRIVER', 'CAR', 'REACTION', 'ET'],
        subtitle: `${(this.playerEt ?? this.raceTime).toFixed(2)}s · ${Math.round(this.trap)} KM/H TRAP`,
        rows: [
          {
            place: won ? 1 : 2, name: player.name, car: player.carName, isPlayer: true,
            bestLapText: reaction === null ? '—' : `${reaction.toFixed(3)}s`,
            totalText: this.playerEt === null ? '—' : `${this.playerEt.toFixed(2)}s`,
          },
          {
            place: won ? 2 : 1, name: rival.name, car: rival.carName, isPlayer: false,
            bestLapText: '—', totalText: this.rivalEt === null ? '—' : `${this.rivalEt.toFixed(2)}s`,
          },
        ],
      };
    }

    if (this.mode === 'drift') {
      const score = Math.round(this.driftScore);
      return {
        mode: 'drift',
        place: null,
        time: this.rules.timer - this.timeLeft,
        bestLap: this.player.bestLap,
        driftScore: score,
        bestChain: this.driftBestChain,
        topSpeed: Math.round(this.topSpeedSeen),
        target: DRIFT_TARGET,
        targetMet: score >= DRIFT_TARGET,
        nitroUses: this.nitroUses,
        prize: 240 + Math.round(score / 45),
        subtitle: `90 SECONDS · ${Math.round(this.topSpeedSeen)} KM/H TOP`,
        rows: [],
      };
    }

    const ranked = [...this.field].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    const place = ranked.indexOf(this.player) + 1;
    return {
      mode: this.mode,
      place,
      time: this.player.finishTime || this.raceTime,
      bestLap: this.player.bestLap,
      driftScore: Math.round(this.driftScore),
      nitroUses: this.nitroUses,
      subtitle: this.mode === 'timeattack'
        ? `2 LAPS · ${this.player.bestLap ? clockLap(this.player.bestLap) : 'NO TIME'}`
        : this.rules.lapsLabel,
      prize: this.mode === 'timeattack'
        ? 300 + (this.player.bestLap && this.player.bestLap < 62 ? 420 : 0)
        : prizeFor(place),
      rows: ranked.map((car, index) => ({
        place: index + 1,
        name: car.name,
        car: car.carName,
        bestLap: car.bestLap,
        total: car.finished ? car.finishTime : null,
        isPlayer: car === this.player,
      })),
    };
  }
}

/** 62.4 reads better than 1:02.40 on the results subtitle. */
function clockLap(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
