// One race, start to results: the grid, the countdown, the clocks, lap counting off the racing line,
// the order of the field, drift scoring, nitro charges, and the flag. It owns the cars and the rival
// drivers; the screens around it only show what it says.
import * as THREE from '../vendor/three.module.min.js';
import { RivalBrain } from './ai.js';
import { prizeFor } from './garage.js';
import { ROAD_WIDTH, headingAt, mapPoint, nearestSample, pointOnLine, samples } from './track.js';

export const LAPS = 3;
const SEGMENTS = samples.length;

export class Race {
  constructor(scene, save, effects, hud, fleet) {
    this.scene = scene;
    this.hud = hud;
    this.effects = effects;
    this.phase = 'countdown';
    this.lastStep = 4;
    this.clock = 0;
    this.countdown = 3.4;
    this.raceTime = 0;
    this.playerLapStart = 0;
    this.driftScore = 0;
    this.driftChain = 1;
    this.driftHeld = 0;
    this.nitroUses = 0;
    this.wasNitro = false;
    this.finishFlash = 0;
    this.drainTimer = 1.4;

    this.player = fleet.player;
    this.field = fleet.cars;
    this.brains = [];
    this.field.forEach((car) => {
      car.lap = 0;
      car.finished = false;
      car.finishTime = 0;
      car.bestLap = null;
      car.lastLap = null;
      car.nitro = 100;
      car.prevProgress = 0;
      car.mesh.visible = true;
    });
    this.field.slice(1).forEach((car, index) => {
      this.brains.push(new RivalBrain(car, index));
    });

    this.placeGrid();
  }

  /** Two by two behind the gantry; the player takes the last slot and has to come through. */
  placeGrid() {
    const order = [this.field[1], this.field[2], this.field[3], this.field[4], this.field[5], this.player];
    order.forEach((car, index) => {
      const row = Math.floor(index / 2);
      const side = index % 2 === 0 ? -3.1 : 3.1;
      const t = 0.032 - row * 0.0086 - (index % 2) * 0.0014;
      const position = pointOnLine(t, side);
      const yaw = headingAt(t);
      car.placeAt(position, yaw);
      car.sampleIndex = nearestSample(position);
      car.progress = car.sampleIndex / SEGMENTS;
      car.prevProgress = car.progress;
      car.lap = 0;
      car.mapX = 0.5; car.mapY = 0.5;
    });
  }

  /** The press of a key, as a car input. */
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
      if (step !== this.lastStep && step > 0 && step <= 3) {
        this.lastStep = step;
        this.hud.countdown(String(step));
        this.effects.audio?.beep(step === 1 ? 620 : 440, 0.12);
      }
      if (this.countdown <= 0) {
        this.phase = 'running';
        this.hud.countdown('GO', true);
        this.hud.banner('HARBOR RUN — 3 LAPS');
        this.effects.audio?.beep(880, 0.3);
      }
      this.syncAll(dt);
      return;
    }

    if (this.phase === 'running' || this.phase === 'draining') {
      this.clock += dt;
      if (this.phase === 'running') this.raceTime += dt;
      const input = autopilot ? autopilot : this.playerInput(keys);
      this.updateCar(this.player, input, dt, true);
      this.brains.forEach((brain, index) => {
        const car = this.field[index + 1];
        this.updateCar(car, brain.think(dt, this.player, this.field), dt, false);
      });
      this.order();
      this.scoreDrift(dt);
      this.checkFinish();
    }

    this.syncAll(dt);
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
      car.lastLap = lapTime;
      if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
      if (isPlayer) this.onPlayerLap(lapTime);
    }
    car.prevProgress = progress;
    car.progress = progress + car.lap;
    const sample = samples[index];
    const distance = car.trackDistance(sample);
    car.applyOffRoad(distance);
    const point = mapPoint(car.position);
    car.mapX = point.x;
    car.mapY = point.y;

    if (isPlayer) {
      this.emitPlayerEffects(car, distance, dt);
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

  /** Points for holding a slide; the chain grows the longer it is held. */
  scoreDrift(dt) {
    const car = this.player;
    if (car.drift > 0.2 && car.speed > 12) {
      this.driftHeld += dt;
      this.driftChain = 1 + Math.min(4, Math.floor(this.driftHeld / 1.2));
      this.driftScore += dt * car.speed * car.drift * 3.4 * this.driftChain;
      if (this.driftHeld > 0.9 && Math.random() < dt * 2.4) {
        this.hud.drift(Math.round(this.driftScore), this.driftChain);
      }
    } else if (this.driftHeld > 0.4) {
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

  onPlayerLap(lapTime) {
    this.playerLapStart = this.raceTime;
    if (this.player.lap < LAPS) {
      this.hud.banner(this.player.lap === LAPS - 1 ? 'FINAL LAP' : `LAP ${this.player.lap + 1} OF ${LAPS}`, 2.0);
      this.effects.audio?.beep(700, 0.08);
    }
  }

  checkFinish() {
    for (const car of this.field) {
      if (!car.finished && car.lap >= LAPS) {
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
    if (this.phase === 'draining') {
      this.drainTimer -= 1 / 60;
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
  }

  syncAll(dt) {
    for (const car of this.field) car.syncMesh(dt);
    const player = this.player;
    this.hud.setLap(Math.min(LAPS, Math.max(1, player.lap + 1)));
    this.hud.setClocks(this.raceTime - this.playerLapStart, this.raceTime, player.bestLap);
    this.hud.setSpeed(player.speedKmh, player.gear, player.rpm, player.nitro);
    this.hud.drawMap(this.field, player);
  }

  /** Everything the results board and the garage need after the flag. */
  results() {
    const ranked = [...this.field].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    return {
      place: ranked.indexOf(this.player) + 1,
      time: this.player.finishTime || this.raceTime,
      bestLap: this.player.bestLap,
      driftScore: Math.round(this.driftScore),
      nitroUses: this.nitroUses,
      prize: prizeFor(ranked.indexOf(this.player) + 1),
      rows: ranked.map((car) => ({
        place: ranked.indexOf(car) + 1,
        name: car.name,
        car: car.spec.name,
        bestLap: car.bestLap,
        total: car.finished ? car.finishTime : null,
        isPlayer: car === this.player,
      })),
    };
  }
}
