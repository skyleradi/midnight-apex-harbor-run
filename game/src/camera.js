// Two cameras in one: the chase camera that sits behind the car, widens its lens as the speed climbs
// and shakes when the tyres leave the tarmac; and the slow orbit that shows a car off in the garage
// and behind the title. All the feel of speed that a still frame can carry lives here.
import * as THREE from '../vendor/three.module.min.js';

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.position = new THREE.Vector3(0, 6, 14);
    this.look = new THREE.Vector3();
    this.fov = 62;
    this.shake = 0;
    this.orbit = 0;
    this.mode = 'chase';
    this.orbitCentre = new THREE.Vector3();
    this.orbitRadius = 9;
  }

  /** Frame a car for the title or the garage: a slow circle at bumper height. */
  frame(car, dt, radius = 8.4, height = 2.6) {
    this.mode = 'orbit';
    this.orbit += dt * 0.22;
    this.orbitCentre.copy(car.position);
    const x = this.orbitCentre.x + Math.sin(this.orbit) * radius;
    const z = this.orbitCentre.z + Math.cos(this.orbit) * radius;
    this.position.lerp(new THREE.Vector3(x, height, z), Math.min(1, dt * 3));
    this.camera.position.copy(this.position);
    this.camera.lookAt(this.orbitCentre.x, 1.0, this.orbitCentre.z);
    this.fov += (52 - this.fov) * Math.min(1, dt * 3);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
  }

  /** Sit behind the car: further back and wider with speed, kicked sideways by a slide. */
  chase(car, dt, offRoad = 0) {
    this.mode = 'chase';
    const speed = car.speed;
    const forward = new THREE.Vector3(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    let heading = forward;
    if (speed > 8) {
      const velocity = new THREE.Vector3(car.velocity.x, 0, car.velocity.y).normalize();
      heading = forward.clone().lerp(velocity, Math.min(0.55, speed / 90)).normalize();
    }
    const distance = 6.6 + speed * 0.055;
    const height = 2.25 + speed * 0.008;
    const desired = car.position.clone()
      .addScaledVector(heading, -distance)
      .addScaledVector(new THREE.Vector3(Math.cos(car.yaw), 0, -Math.sin(car.yaw)), -car.slip * 0.055)
      .setY(height);
    const follow = 1 - Math.exp(-dt * (5.5 + speed * 0.03));
    this.position.lerp(desired, follow);

    this.shake = Math.max(0, this.shake - dt * 2.6);
    const rumble = (speed / car.topSpeed) * 0.05 + offRoad * 0.12 + this.shake * 0.3;
    const jitter = new THREE.Vector3(
      (Math.random() - 0.5) * rumble,
      (Math.random() - 0.5) * rumble * 0.7,
      (Math.random() - 0.5) * rumble,
    );

    this.camera.position.copy(this.position).add(jitter);
    const lookTarget = car.position.clone()
      .addScaledVector(heading, 9 + speed * 0.05)
      .setY(1.15 + car.slip * 0.01);
    this.look.lerp(lookTarget, 1 - Math.exp(-dt * 9));
    this.camera.lookAt(this.look);

    const wanted = 60 + Math.min(26, speed * 0.36) + (car.nitroOn ? 6 : 0);
    this.fov += (wanted - this.fov) * Math.min(1, dt * 3.2);
    this.camera.fov = this.fov;
    this.camera.rotateZ(-car.steer * 0.022 - car.slip * 0.0016);
    this.camera.updateProjectionMatrix();
  }
}
