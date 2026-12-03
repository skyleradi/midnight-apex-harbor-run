// The Harbor Run circuit: a closed, gently lobed street loop laid along the dock, with the
// start/finish gantry under the floodlights at the harbour end. This module owns the racing line
// (a sampled Catmull-Rom curve), the road surface, kerbs, guard rails, neon edge strips, the
// chequered finish line and the gantry, and answers "where am I on the track?" for lap counting.
import * as THREE from '../vendor/three.module.min.js';

export const ROAD_WIDTH = 17;
const HALF = ROAD_WIDTH / 2;
export const SEGMENTS = 720;
const KERB = 1.5;

/** The loop in metres: a rounded harbour circuit with three lobes and a tight esses section. */
function controlPoints() {
  const points = [];
  const lobes = [0.4, 1.15, 2.05];
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2;
    const r = 176 + 46 * Math.sin(2 * a + lobes[0]) + 24 * Math.sin(3 * a + lobes[1]) + 9 * Math.sin(5 * a + lobes[2]);
    points.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r * 0.88));
  }
  return points;
}

export const curve = new THREE.CatmullRomCurve3(controlPoints(), true, 'catmullrom', 0.5);

/** The sampled racing line: point, forward tangent and left normal at each of SEGMENTS steps. */
export const samples = [];
for (let i = 0; i < SEGMENTS; i += 1) {
  const t = i / SEGMENTS;
  const point = curve.getPointAt(t);
  const tangent = curve.getTangentAt(t).setY(0).normalize();
  const left = new THREE.Vector3(-tangent.z, 0, tangent.x);
  samples.push({ t, point, tangent, left });
}
export const TRACK_LENGTH = curve.getLength();

/** How sharply the line turns at each sample, in radians per metre (smoothed), for AI corner speeds. */
export const curvature = samples.map((sample, index) => {
  const next = samples[(index + 8) % SEGMENTS].tangent;
  const angle = Math.acos(Math.min(1, Math.max(-1, sample.tangent.dot(next))));
  return angle / (8 * (TRACK_LENGTH / SEGMENTS));
});

const ASPHALT_ART = (() => {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#1a1f28';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i += 1) {
    const v = 22 + Math.random() * 30;
    g.fillStyle = `rgba(${v},${v + 4},${v + 10},${0.25 + Math.random() * 0.5})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1.4, 1.4);
  }
  for (let i = 0; i < 26; i += 1) {
    g.strokeStyle = 'rgba(8,10,16,.5)';
    g.lineWidth = 1 + Math.random() * 2;
    g.beginPath();
    const y = Math.random() * 256;
    g.moveTo(0, y);
    g.bezierCurveTo(80, y + (Math.random() - 0.5) * 22, 170, y + (Math.random() - 0.5) * 26, 256, y);
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(c);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
})();

const KERB_ART = (() => {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#e8eef5'; g.fillRect(0, 0, 64, 32);
  g.fillStyle = '#c8233c'; g.fillRect(0, 0, 32, 32);
  const texture = new THREE.CanvasTexture(c);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
})();

/** A ribbon following the track: `inner`/`outer` are offsets from the centreline, `lift` its height. */
function ribbon(innerOffset, outerOffset, lift, vRepeat) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= SEGMENTS; i += 1) {
    const s = samples[i % SEGMENTS];
    const a = s.point.clone().addScaledVector(s.left, innerOffset);
    const b = s.point.clone().addScaledVector(s.left, outerOffset);
    positions.push(a.x, lift, a.z, b.x, lift, b.z);
    uvs.push(0, (i / SEGMENTS) * vRepeat, 1, (i / SEGMENTS) * vRepeat);
    if (i < SEGMENTS) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** A vertical ribbon (a wall) at one offset from the centreline, `height` tall. */
function wall(offset, height, vRepeat) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= SEGMENTS; i += 1) {
    const s = samples[i % SEGMENTS];
    const p = s.point.clone().addScaledVector(s.left, offset);
    positions.push(p.x, 0, p.z, p.x, height, p.z);
    uvs.push((i / SEGMENTS) * vRepeat, 0, (i / SEGMENTS) * vRepeat, 1);
    if (i < SEGMENTS) {
      const k = i * 2;
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** The chequered banner texture on the gantry. */
function bannerTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#070a12'; g.fillRect(0, 0, 1024, 256);
  const cell = 32;
  for (let x = 0; x < 1024; x += cell) {
    for (let y = 0; y < 48; y += cell) {
      const on = ((x / cell) + (y / cell)) % 2 === 0;
      g.fillStyle = on ? '#e9f4ff' : '#0a0e18';
      g.fillRect(x, y, cell, cell);
      g.fillRect(x, 256 - 48 + y, cell, cell);
    }
  }
  g.fillStyle = '#35f0ff';
  g.fillRect(0, 48, 1024, 3);
  g.fillRect(0, 205, 1024, 3);
  g.font = '800 92px Bahnschrift, "DIN Alternate", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = '#35f0ff';
  g.shadowBlur = 26;
  g.fillStyle = '#ffffff';
  g.fillText('MIDNIGHT APEX', 512, 128);
  g.shadowBlur = 0;
  g.font = '500 26px Bahnschrift, sans-serif';
  g.fillStyle = '#ff3d9a';
  g.fillText('START  /  FINISH', 512, 186);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Build every static piece of the circuit and return the group plus the gantry's world transform. */
export function buildTrack() {
  const group = new THREE.Group();
  group.name = 'harbor-circuit';

  const road = new THREE.Mesh(
    ribbon(-HALF, HALF, 0.02, 46),
    new THREE.MeshStandardMaterial({
      map: ASPHALT_ART, color: 0xc6d3e2, roughness: 0.58, metalness: 0.16,
      envMapIntensity: 1.15,
    }),
  );
  road.receiveShadow = true;
  group.add(road);

  const laneTexture = (() => {
    const c = document.createElement('canvas');
    c.width = 16; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(0,0,0,0)'; g.fillRect(0, 0, 16, 256);
    g.fillStyle = 'rgba(236,246,255,.92)';
    g.fillRect(3, 0, 10, 150);
    return new THREE.CanvasTexture(c);
  })();
  laneTexture.wrapS = laneTexture.wrapT = THREE.RepeatWrapping;
  const centreLine = new THREE.Mesh(
    ribbon(-0.18, 0.18, 0.035, 60),
    new THREE.MeshBasicMaterial({ map: laneTexture, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  group.add(centreLine);

  const kerbMaterial = new THREE.MeshStandardMaterial({ map: KERB_ART, roughness: 0.65, metalness: 0.15 });
  kerbMaterial.map.repeat.set(1, 1);
  for (const side of [-1, 1]) {
    const geometry = ribbon(side * (HALF - 0.1), side * (HALF + KERB), 0.05, 210);
    const kerb = new THREE.Mesh(geometry, kerbMaterial);
    group.add(kerb);
  }

  const railMaterial = new THREE.MeshStandardMaterial({ color: 0x1d2a38, roughness: 0.5, metalness: 0.8 });
  for (const side of [-1, 1]) {
    const barrier = new THREE.Mesh(wall(side * (HALF + KERB + 0.2), 1.05, 160), railMaterial);
    barrier.material.side = THREE.DoubleSide;
    group.add(barrier);
    const neon = new THREE.Mesh(
      ribbon(side * (HALF + KERB + 0.1), side * (HALF + KERB + 0.32), 1.09, 160),
      new THREE.MeshBasicMaterial({ color: side > 0 ? 0x35f0ff : 0xff3d9a, transparent: true, opacity: 0.95 }),
    );
    group.add(neon);
  }

  // The finish line, painted on the road just past the gantry.
  const finishArt = (() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    for (let x = 0; x < 64; x += 1) {
      for (let y = 0; y < 16; y += 1) {
        g.fillStyle = (x + y) % 2 === 0 ? '#f2f8ff' : '#0b0f18';
        g.fillRect(x * 4, y * 4, 4, 4);
      }
    }
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  })();
  const start = samples[0];
  const finish = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, 2.6), new THREE.MeshStandardMaterial({
    map: finishArt, roughness: 0.5, metalness: 0.3,
  }));
  finish.rotation.x = -Math.PI / 2;
  finish.rotation.z = Math.atan2(start.tangent.x, start.tangent.z);
  finish.position.copy(start.point).setY(0.045);
  group.add(finish);

  // The gantry: two towers, a beam, the banner and a light bar over the road.
  const gantry = new THREE.Group();
  const towerMaterial = new THREE.MeshStandardMaterial({ color: 0x121a26, roughness: 0.35, metalness: 0.85 });
  const beamLength = ROAD_WIDTH + 8;
  for (const side of [-1, 1]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.5, 10.5, 1.5), towerMaterial);
    tower.position.set(side * beamLength / 2, 5.25, 0);
    gantry.add(tower);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 9.4, 0.22), new THREE.MeshBasicMaterial({ color: 0x35f0ff }));
    strip.position.set(side * (beamLength / 2 - 0.85), 5.2, 0.4);
    gantry.add(strip);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(beamLength, 0.9, 1.2), towerMaterial);
  beam.position.set(0, 10.2, 0);
  gantry.add(beam);
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(beamLength - 1, (beamLength - 1) / 4),
    new THREE.MeshBasicMaterial({ map: bannerTexture(), side: THREE.FrontSide, toneMapped: false }),
  );
  banner.position.set(0, 8.2, 0.02);
  gantry.add(banner);
  // The same banner on the back of the beam, so the text reads whichever way you approach.
  const bannerBack = banner.clone();
  bannerBack.rotation.y = Math.PI;
  bannerBack.position.set(0, 8.2, -0.02);
  gantry.add(bannerBack);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(beamLength - 2, 0.16, 0.3),
    new THREE.MeshBasicMaterial({ color: 0xffffff }));
  bar.position.set(0, 7.30, 0.5);
  gantry.add(bar);
  const glow = new THREE.PointLight(0x35f0ff, 90, 60, 2);
  glow.position.set(0, 9, 0);
  gantry.add(glow);

  const angle = Math.atan2(start.tangent.x, start.tangent.z);
  gantry.position.copy(start.point);
  gantry.rotation.y = angle;
  group.add(gantry);

  // Dock lamps: a mast every twenty samples with a long arm over the tarmac. The head is a hot
  // little box and the pool beneath it is a painted disc — cheap, and it is what actually lets you
  // read the next corner at night.
  const poolArt = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const rad = g.createRadialGradient(64, 64, 3, 64, 64, 64);
    rad.addColorStop(0, 'rgba(255,222,178,0.62)');
    rad.addColorStop(0.42, 'rgba(255,190,130,0.24)');
    rad.addColorStop(1, 'rgba(255,170,96,0)');
    g.fillStyle = rad; g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  const poolMaterial = new THREE.MeshBasicMaterial({
    map: poolArt, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false,
  });
  const mastMaterial = new THREE.MeshStandardMaterial({ color: 0x2c3542, roughness: 0.5, metalness: 0.6 });
  const headMaterial = new THREE.MeshBasicMaterial({ color: 0xffe3bd, toneMapped: false });
  const mastGeometry = new THREE.BoxGeometry(0.34, 8.6, 0.34);
  const armGeometry = new THREE.BoxGeometry(0.22, 0.22, ROAD_WIDTH * 0.62);
  const lampHeadGeometry = new THREE.BoxGeometry(0.7, 0.26, 2.4);
  const poolGeometry = new THREE.PlaneGeometry(30, 30);
  const lamps = new THREE.Group();
  lamps.name = 'dock-lamps';
  let lampIndex = 0;
  for (let i = 0; i < SEGMENTS; i += 20) {
    const sample = samples[i];
    const side = lampIndex % 2 === 0 ? 1 : -1;
    lampIndex += 1;
    const foot = sample.point.clone().addScaledVector(sample.left, side * (HALF + KERB + 1.1));
    const mast = new THREE.Mesh(mastGeometry, mastMaterial);
    mast.position.copy(foot).setY(4.3);
    mast.castShadow = true;
    const arm = new THREE.Mesh(armGeometry, mastMaterial);
    arm.position.copy(foot).addScaledVector(sample.left, -side * ROAD_WIDTH * 0.31).setY(8.4);
    arm.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);
    const head = new THREE.Mesh(lampHeadGeometry, headMaterial);
    head.position.copy(foot).addScaledVector(sample.left, -side * ROAD_WIDTH * 0.55).setY(8.3);
    head.userData.lampHead = true;
    const pool = new THREE.Mesh(poolGeometry, poolMaterial);
    pool.rotation.x = -Math.PI / 2;
    pool.position.copy(foot).addScaledVector(sample.left, -side * ROAD_WIDTH * 0.5).setY(0.06);
    pool.userData.glow = 0.22;
    lamps.add(mast, arm, head, pool);
    if (i % 180 === 0) {
      const light = new THREE.PointLight(0xffc98a, 55, 70, 2);
      light.position.copy(head.position).setY(7.6);
      lamps.add(light);
    }
  }
  group.add(lamps);

  group.userData.gantry = gantry;
  group.userData.startAngle = angle;
  return group;
}

/** The nearest sample to a world position, searching around the last known index for speed. */
export function nearestSample(position, hint = -1) {
  let best = 0;
  let bestDistance = Infinity;
  if (hint >= 0) {
    for (let d = -26; d <= 26; d += 1) {
      const index = (hint + d + SEGMENTS) % SEGMENTS;
      const distance = samples[index].point.distanceToSquared(position);
      if (distance < bestDistance) { bestDistance = distance; best = index; }
    }
    if (bestDistance < 90 * 90) return best;
  }
  bestDistance = Infinity;
  for (let index = 0; index < SEGMENTS; index += 1) {
    const distance = samples[index].point.distanceToSquared(position);
    if (distance < bestDistance) { bestDistance = distance; best = index; }
  }
  return best;
}

/** Bounding box of the circuit, so a world point can be placed on the minimap. */
const BOUNDS = (() => {
  let minX = Infinity; let maxX = -Infinity; let minZ = Infinity; let maxZ = -Infinity;
  for (const sample of samples) {
    minX = Math.min(minX, sample.point.x); maxX = Math.max(maxX, sample.point.x);
    minZ = Math.min(minZ, sample.point.z); maxZ = Math.max(maxZ, sample.point.z);
  }
  const scale = 1 / Math.max(maxX - minX, maxZ - minZ);
  return { minX, minZ, scale, padX: (1 - (maxX - minX) * scale) / 2, padZ: (1 - (maxZ - minZ) * scale) / 2 };
})();

/** A world position as a 0..1 point on the minimap. */
export function mapPoint(position) {
  return {
    x: BOUNDS.padX + (position.x - BOUNDS.minX) * BOUNDS.scale,
    y: BOUNDS.padZ + (position.z - BOUNDS.minZ) * BOUNDS.scale,
  };
}

/** Two-dimensional points of the racing line, normalised to 0..1, for the minimap. */
export function minimapPath() {
  return samples.filter((_, index) => index % 6 === 0).map((sample) => mapPoint(sample.point));
}

/** A point on the racing line, offset sideways, for AI targets and grid slots. */
export function pointOnLine(t, lateral = 0, lift = 0) {
  const wrapped = ((t % 1) + 1) % 1;
  const sample = samples[Math.floor(wrapped * SEGMENTS) % SEGMENTS];
  return sample.point.clone().addScaledVector(sample.left, lateral).setY(lift);
}

/** The direction the circuit runs at t, as a yaw angle for a car sitting on the grid. */
export function headingAt(t) {
  const sample = samples[Math.floor((((t % 1) + 1) % 1) * SEGMENTS) % SEGMENTS];
  return Math.atan2(sample.tangent.x, sample.tangent.z);
}
