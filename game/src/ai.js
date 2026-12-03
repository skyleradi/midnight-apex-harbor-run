// The rivals: five drivers that read the same racing line the player does, brake for the corner they
// can see rather than the one they are in, pick a line to pass on, and are held close to the player by
// a light handicap so the field arrives together. Each has a skill, a temper and its own line.
import * as THREE from '../vendor/three.module.min.js';
import { curvature, pointOnLine, samples, TRACK_LENGTH } from './track.js';

const SEGMENT_LENGTH = TRACK_LENGTH / samples.length;

/** How fast a corner can be taken, from its curvature and the driver's nerve. */
function cornerSpeed(kappa, nerve) {
  if (kappa < 1e-5) return 90;
  return Math.min(88, Math.sqrt((15 + nerve * 6) / kappa));
}

/** A drag rival: flat out down its own lane, just enough steering to hold the line. */
export class DragBrain {
  constructor(car, lane, skill = 1) {
    this.car = car;
    this.lane = lane;
    this.skill = skill;
  }

  think() {
    const car = this.car;
    const drift = this.lane - car.position.x;
    return {
      steer: Math.max(-0.5, Math.min(0.5, drift * 0.5)),
      throttle: 1,
      brake: 0,
      handbrake: false,
      nitro: car.nitro > 55 && car.speed > 34 && car.position.z > 60,
    };
  }
}

/** A circuit rival: reads the racing line, brakes for the corner it can see, follows the player. */
export class RivalBrain {
  constructor(car, index) {
    this.car = car;
    this.index = index;
    this.nerve = 0.72 + (index % 5) * 0.07;
    this.linePhase = index * 1.7;
    this.lineWidth = 3.1 + (index % 3) * 0.9;
    this.avoid = 0;
    this.temper = 0.85 + (index % 4) * 0.06;
  }

  /** The input a driver gives this frame. */
  think(dt, player, cars) {
    const car = this.car;
    const speed = Math.max(2, car.speed);
    const looking = 11 + speed * 0.62;
    const aheadT = (car.progress * TRACK_LENGTH + looking) / TRACK_LENGTH;

    // The line drifts across the road through the lap, so the pack is not a train.
    const wander = Math.sin(car.progress * Math.PI * 4 + this.linePhase) * this.lineWidth;
    let lateral = wander;
    for (const other of cars) {
      if (other === car) continue;
      const gap = other.progress - car.progress;
      if (gap > 0 && gap < 26 / TRACK_LENGTH) {
        const side = other.position.clone().sub(car.position).dot(new THREE.Vector3(
          Math.cos(car.yaw), 0, -Math.sin(car.yaw),
        ));
        if (Math.abs(side) < 2.6) lateral += side > 0 ? -3.2 : 3.2;
      }
    }
    lateral = Math.max(-5.5, Math.min(5.5, lateral));
    const target = pointOnLine(aheadT, lateral);

    const toTarget = target.clone().sub(car.position);
    const wanted = Math.atan2(toTarget.x, toTarget.z);
    let difference = wanted - car.yaw;
    while (difference > Math.PI) difference -= Math.PI * 2;
    while (difference < -Math.PI) difference += Math.PI * 2;
    const steer = Math.max(-1, Math.min(1, difference * 1.9));

    // Brake for the tightest corner within the next stretch of road.
    let kappa = 0;
    const scan = Math.floor((14 + speed * 1.5) / SEGMENT_LENGTH);
    for (let i = 0; i < scan; i += 2) {
      const index = (car.sampleIndex + i) % samples.length;
      kappa = Math.max(kappa, curvature[index]);
    }
    const limit = cornerSpeed(kappa, this.nerve);

    // Keep station on the player: a rival far behind finds a little more, one far ahead eases.
    let handicap = 1;
    if (player) {
      const gap = (player.progress - car.progress) * TRACK_LENGTH;
      if (gap > 45) handicap = 1 + Math.min(0.13, (gap - 45) / 800);
      else if (gap < -55) handicap = 1 - Math.min(0.09, (-gap - 55) / 900);
    }
    const targetSpeed = limit * handicap * this.temper;

    const throttle = speed < targetSpeed ? 1 : speed < targetSpeed + 6 ? 0.35 : 0;
    const brake = speed > targetSpeed + 5 ? Math.min(1, (speed - targetSpeed) / 14) : 0;
    const handbrake = kappa > 0.055 && speed > 26;

    // If the car is pointing well away from the road, ease off and let it come round.
    const roadDistance = car.trackDistance(samples[car.sampleIndex]);
    const lost = roadDistance > 13;
    return {
      steer,
      throttle: lost ? 0.55 : throttle,
      brake: lost && speed > 18 ? 0.6 : brake,
      handbrake,
      nitro: kappa < 0.012 && speed > 32 && Math.random() < 0.004,
    };
  }
}
