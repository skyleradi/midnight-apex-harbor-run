// What the tyres leave behind: smoke that rolls out of the rear arches, black marks that stay on the
// tarmac for a while, dust when a car runs wide, and the streaks that cross the frame at top speed.
import * as THREE from '../vendor/three.module.min.js';
import { glowTexture, smokeTexture } from './world.js';

/** A fixed pool of sprites, so drifting for a whole lap costs no allocation. */
export class TyreSmoke {
  constructor(scene, count = 260) {
    this.pool = [];
    for (let i = 0; i < count; i += 1) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: smokeTexture, color: 0xdfe9f5, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.NormalBlending,
      }));
      sprite.visible = false;
      sprite.scale.set(1.4, 1.4, 1);
      scene.add(sprite);
      this.pool.push({ sprite, life: 0, age: 0, grow: 1, rise: 0 });
    }
    this.cursor = 0;
  }

  /** One puff at a world point, with a size and a tint (white smoke, brown dust). */
  emit(position, strength = 1, colour = 0xdfe9f5) {
    const particle = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    particle.sprite.visible = true;
    particle.sprite.position.copy(position);
    particle.sprite.position.x += (Math.random() - 0.5) * 0.6;
    particle.sprite.position.z += (Math.random() - 0.5) * 0.6;
    particle.sprite.position.y = 0.25 + Math.random() * 0.2;
    particle.sprite.material.color.setHex(colour);
    particle.sprite.material.opacity = 0.42 * strength;
    particle.life = 0.75 + Math.random() * 0.55;
    particle.age = 0;
    particle.grow = 2.2 + strength * 1.6;
    particle.rise = 0.5 + Math.random() * 0.7;
  }

  update(dt) {
    for (const particle of this.pool) {
      if (!particle.sprite.visible) continue;
      particle.age += dt;
      const k = particle.age / particle.life;
      if (k >= 1) { particle.sprite.visible = false; continue; }
      const scale = 1.1 + k * particle.grow;
      particle.sprite.scale.set(scale, scale, 1);
      particle.sprite.material.opacity = 0.34 * (1 - k) * (1 - k);
      particle.sprite.position.y += particle.rise * dt;
    }
  }
}

/** Black marks laid down where the rear tyres slide, recycled after a while. */
export class SkidMarks {
  constructor(scene, count = 420) {
    this.marks = [];
    const geometry = new THREE.PlaneGeometry(0.42, 1.05);
    const material = new THREE.MeshBasicMaterial({
      color: 0x01020a, transparent: true, opacity: 0.8, depthWrite: false,
    });
    for (let i = 0; i < count; i += 1) {
      const mesh = new THREE.Mesh(geometry, material.clone());
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.position.y = 0.05;
      scene.add(mesh);
      this.marks.push({ mesh, life: 0 });
    }
    this.cursor = 0;
  }

  stamp(x, z, yaw, strength = 1) {
    const mark = this.marks[this.cursor];
    this.cursor = (this.cursor + 1) % this.marks.length;
    mark.mesh.visible = true;
    mark.mesh.position.set(x, 0.05, z);
    mark.mesh.rotation.set(-Math.PI / 2, 0, -yaw);
    mark.mesh.material.opacity = 0.62 * strength;
    mark.life = 9;
  }

  update(dt) {
    for (const mark of this.marks) {
      if (!mark.mesh.visible) continue;
      mark.life -= dt;
      if (mark.life <= 0) { mark.mesh.visible = false; continue; }
      mark.mesh.material.opacity = Math.min(0.42, mark.life * 0.06);
    }
  }
}

/** Streaks that flick past the lens at speed: the cheapest, clearest "fast" the eye knows. */
export class SpeedStreaks {
  constructor(scene, count = 90) {
    const positions = new Float32Array(count * 6);
    this.count = count;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 7 + Math.random() * 16;
      const x = Math.cos(angle) * radius;
      const y = 1 + Math.random() * 7;
      const z = -6 - Math.random() * 34;
      positions.set([x, y, z, x, y, z - 3 - Math.random() * 4], i * 6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.material = new THREE.LineBasicMaterial({
      color: 0xbfe9ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.lines = new THREE.LineSegments(geometry, this.material);
    this.lines.frustumCulled = false;
    scene.add(this.lines);
    this.speed = 0;
  }

  update(dt, car, camera) {
    this.speed = car.speed;
    const intensity = Math.max(0, (car.speed / car.topSpeed - 0.45) / 0.55);
    this.material.opacity = Math.min(0.55, intensity * 0.5 + (car.nitroOn ? 0.25 : 0));
    this.lines.visible = this.material.opacity > 0.02;
    if (!this.lines.visible) return;
    const positions = this.lines.geometry.attributes.position.array;
    const forward = new THREE.Vector3(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    const right = new THREE.Vector3(Math.cos(car.yaw), 0, -Math.sin(car.yaw));
    const travel = car.speed * 3.2 * dt;
    for (let i = 0; i < this.count; i += 1) {
      const k = i * 6;
      positions[k + 2] += travel;
      positions[k + 5] += travel;
      if (positions[k + 2] > 12) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 6 + Math.random() * 18;
        const x = Math.cos(angle) * radius;
        const y = 0.8 + Math.random() * 8;
        positions[k] = x; positions[k + 1] = y; positions[k + 2] = -46;
        positions[k + 3] = x; positions[k + 4] = y; positions[k + 5] = -52;
      }
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
    this.lines.position.copy(camera.position);
    this.lines.quaternion.copy(camera.quaternion);
  }
}

/** A single burst used for the nitro ignition and the finish line flash. */
export function flashSprite(scene, colour = 0x35f0ff) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture, color: colour, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  sprite.scale.set(18, 18, 1);
  scene.add(sprite);
  return sprite;
}
