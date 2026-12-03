// The night: sky, fog, the harbour skyline, warehouse blocks inside the loop, dock cranes, the
// container yard, street lamps, neon signage and the wet-air look the cars reflect in. Everything
// here is generated at boot from the canvas — no models, no textures on disk — and the two lights
// that matter are returned so the race can keep the moonlight's shadow box on the car.
import * as THREE from '../vendor/three.module.min.js';
import { curve, samples, TRACK_LENGTH } from './track.js';

/** The scene's real lights, filled in by buildWorld so the race can follow the player. */
export const lights = { moon: null, dock: null, hemi: null, scene: null, renderer: null, sunOffset: null };

/**
 * The four times of day the harbour runs through. Each carries its own sky gradient, fog, key light,
 * exposure and how hard the street lamps and the office windows work, so one track is four tracks.
 */
export const SKIES = {
  dawn: {
    stops: ['#0d1530', '#22305c', '#6d4b78', '#c1715f', '#f2a868', '#2a2233'],
    fog: 0x3a3450, fogDensity: 0.0013, hemi: [0xffd2b8, 0x3a3040, 1.25],
    sun: [0xffc08c, 2.2, [-140, 40, -40]], dock: [0xff9a5c, 0.8],
    exposure: 1.3, env: 0.75, lamps: 0.6, windows: 0.5, stars: 0.18, water: 0x1b2a3a,
  },
  day: {
    stops: ['#1f6fc4', '#4d9be0', '#8ec4ee', '#cfe6f7', '#dceef9', '#8fa8bb'],
    fog: 0xa8c1d4, fogDensity: 0.00085, hemi: [0xd6e8ff, 0x4a4335, 1.7],
    sun: [0xfff3d6, 3.0, [-90, 130, 40]], dock: [0xffd2a0, 0.35],
    exposure: 1.02, env: 1.0, lamps: 0, windows: 0.1, stars: 0, water: 0x2a4a63,
  },
  dusk: {
    stops: ['#0a0f24', '#2b1740', '#6e2a52', '#c4554a', '#f19a5a', '#221a2a'],
    fog: 0x4a2e42, fogDensity: 0.0011, hemi: [0xffbb90, 0x33262f, 1.4],
    sun: [0xffa864, 2.6, [-130, 46, -70]], dock: [0xff8a4c, 1.0],
    exposure: 1.34, env: 0.85, lamps: 0.9, windows: 0.8, stars: 0.35, water: 0x1b2a3a,
  },
  night: {
    stops: ['#05060f', '#0b0e24', '#2a1140', '#5b1a48', '#1b1330', '#07080f'],
    fog: 0x1a2434, fogDensity: 0.0009, hemi: [0x9db6ff, 0x3a3048, 1.85],
    sun: [0xcfe0ff, 3.0, [-58, 88, -46]], dock: [0xff9a5c, 1.25],
    exposure: 1.52, env: 0.95, lamps: 1.2, windows: 1.0, stars: 1, water: 0x0a1220,
  },
};

export const TIMES = ['dawn', 'day', 'dusk', 'night'];


const NEON = [0x35f0ff, 0xff3d9a, 0x7c5cff, 0xffb340, 0x3ddc84];

/** A soft round glow, drawn once and reused by every lamp, sign and headlight. */
export const glowTexture = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.22, 'rgba(255,255,255,.55)');
  gradient.addColorStop(0.55, 'rgba(255,255,255,.14)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();

/** A smoky soft dot for tyre smoke and dust. */
export const smokeTexture = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gradient = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,.85)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();

/** The sky canvas shared by every time of day; painting it again is the whole "weather" system. */
let skyCanvas = null;
let skyTexture = null;
let pmrem = null;
let currentSky = 'night';

/** Repaint the sky for one time of day: the gradient, the stars and the harbour's neon haze. */
function paintSky(name) {
  const preset = SKIES[name] ?? SKIES.night;
  currentSky = name;
  const g = skyCanvas.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, preset.stops[0]);
  sky.addColorStop(0.42, preset.stops[1]);
  sky.addColorStop(0.62, preset.stops[2]);
  sky.addColorStop(0.74, preset.stops[3]);
  sky.addColorStop(0.82, preset.stops[4]);
  sky.addColorStop(1, preset.stops[5]);
  g.fillStyle = sky;
  g.fillRect(0, 0, 1024, 512);

  if (preset.stars > 0) {
    for (let i = 0; i < 90; i += 1) {
      const x = Math.random() * 1024;
      const y = Math.random() * 300;
      const r = Math.random() * 1.6 + 0.4;
      g.fillStyle = `rgba(220,240,255,${(0.15 + Math.random() * 0.5) * preset.stars})`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  }
  // The city's own glow on the horizon: faint by day, strong once the signs are the only light.
  if (preset.lamps > 0.2) {
    for (let i = 0; i < 26; i += 1) {
      const x = Math.random() * 1024;
      const w = 60 + Math.random() * 220;
      const colour = NEON[Math.floor(Math.random() * NEON.length)];
      const glow = g.createRadialGradient(x, 508, 0, x, 508, w);
      glow.addColorStop(0, `rgba(${(colour >> 16) & 255},${(colour >> 8) & 255},${colour & 255},${0.30 * preset.lamps})`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = glow;
      g.fillRect(x - w, 400, w * 2, 112);
    }
  }
  if (skyTexture) skyTexture.needsUpdate = true;
}

/** The sky and the image-based light every shiny surface reflects. */
export function buildSky(scene, renderer) {
  skyCanvas = document.createElement('canvas');
  skyCanvas.width = 1024; skyCanvas.height = 512;
  paintSky('night');

  skyTexture = new THREE.CanvasTexture(skyCanvas);
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  skyTexture.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = skyTexture;
  scene.fog = new THREE.FogExp2(0x121a26, 0.0011);

  pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(skyTexture).texture;
  scene.environmentIntensity = 0.55;

  const hemi = new THREE.HemisphereLight(0x8fa6ff, 0x1a1020, 0.95);
  scene.add(hemi);

  // The key light is the moon (or the sun) and swings round with the car so its shadow map stays
  // sharp; the fill is the warm sodium glow of the dock bouncing back off the tarmac.
  const moon = new THREE.DirectionalLight(0xbfd4ff, 2.0);
  moon.position.set(-60, 90, -40);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.left = -42;
  moon.shadow.camera.right = 42;
  moon.shadow.camera.top = 42;
  moon.shadow.camera.bottom = -42;
  moon.shadow.camera.near = 10;
  moon.shadow.camera.far = 260;
  moon.shadow.bias = -0.0009;
  moon.shadow.radius = 2.4;
  scene.add(moon);
  scene.add(moon.target);

  const dock = new THREE.DirectionalLight(0xff9a5c, 0.6);
  dock.position.set(120, 40, 90);
  scene.add(dock);

  lights.moon = moon;
  lights.dock = dock;
  lights.hemi = hemi;
  lights.scene = scene;
  lights.renderer = renderer;
  lights.sunOffset = new THREE.Vector3(-58, 88, -46);
}

/**
 * Switch the whole harbour to another hour. Everything that reads as light is repainted here: the
 * sky texture, the fog, the three lights, the exposure, the street lamps and the office windows.
 */
export function applyTimeOfDay(name) {
  const preset = SKIES[name] ?? SKIES.night;
  paintSky(name);
  const { scene, renderer, hemi, moon, dock } = lights;
  if (!scene) return;
  scene.fog.color.setHex(preset.fog);
  scene.fog.density = preset.fogDensity;
  hemi.color.setHex(preset.hemi[0]);
  hemi.groundColor.setHex(preset.hemi[1]);
  hemi.intensity = preset.hemi[2];
  moon.color.setHex(preset.sun[0]);
  moon.intensity = preset.sun[1];
  lights.sunOffset.set(preset.sun[2][0], preset.sun[2][1], preset.sun[2][2]);
  dock.color.setHex(preset.dock[0]);
  dock.intensity = preset.dock[1];
  scene.environmentIntensity = preset.env;
  renderer.toneMappingExposure = preset.exposure;
  scene.environment?.dispose?.();
  scene.environment = pmrem.fromEquirectangular(skyTexture).texture;
  for (const entry of lights.glows ?? []) entry.material.opacity = entry.base * preset.lamps;
  for (const entry of lights.boards ?? []) entry.material.opacity = 0.35 + 0.65 * preset.lamps;
  for (const head of lights.lampHeads ?? []) head.material.color.setHex(preset.lamps > 0.4 ? 0xfff0c8 : 0x767f8c);
  for (const point of lights.points ?? []) point.light.intensity = point.base * preset.lamps;
  if (lights.windowMaterial) lights.windowMaterial.emissiveIntensity = preset.windows;
  if (lights.waterMaterial) {
    lights.waterMaterial.color.setHex(preset.water);
    lights.waterMaterial.roughness = name === 'day' ? 0.18 : 0.08;
  }
}

/**
 * Register a built scenery group's lamps so `applyTimeOfDay` can dim them. Anything the group marks
 * with `userData.glow`, `userData.lampHead` or that is a PointLight joins the lighting rig.
 */
export function collectLamps(root) {
  lights.glows = lights.glows ?? [];
  lights.lampHeads = lights.lampHeads ?? [];
  lights.points = lights.points ?? [];
  root.traverse((node) => {
    if (node.userData?.glow && node.material) lights.glows.push({ material: node.material, base: node.userData.glow });
    else if (node.userData?.lampHead && node.material) lights.lampHeads.push({ material: node.material });
    if (node.isPointLight) lights.points.push({ light: node, base: node.intensity });
  });
}

/** Keeps the moon's (or the sun's) shadow box centred on the car that matters. */
export function followLights(target) {
  if (!lights.moon) return;
  const offset = lights.sunOffset ?? { x: -58, y: 88, z: -46 };
  lights.moon.position.set(target.x + offset.x, offset.y, target.z + offset.z);
  lights.moon.target.position.set(target.x, 0, target.z);
  lights.moon.target.updateMatrixWorld();
}


/** A lit-window texture for the towers: dark glass with warm and cold offices left on. */
function windowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#0a0e16'; g.fillRect(0, 0, 128, 256);
  const cols = 8; const rows = 22;
  for (let x = 0; x < cols; x += 1) {
    for (let y = 0; y < rows; y += 1) {
      const lit = Math.random();
      if (lit < 0.52) continue;
      const warm = Math.random() < 0.55;
      g.fillStyle = warm
        ? `rgba(255,206,140,${0.35 + Math.random() * 0.6})`
        : `rgba(150,215,255,${0.28 + Math.random() * 0.5})`;
      g.fillRect(x * 16 + 3, y * 11.6 + 3, 10, 6);
    }
  }
  const texture = new THREE.CanvasTexture(c);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A neon board with a word on it — the signs the dock is named for. */
function signTexture(text, colour) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(6,8,16,.92)';
  g.fillRect(0, 0, 512, 160);
  g.strokeStyle = colour; g.lineWidth = 5;
  g.strokeRect(8, 8, 496, 144);
  g.font = '800 74px Bahnschrift, "DIN Alternate", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = colour; g.shadowBlur = 30;
  g.fillStyle = colour;
  g.fillText(text, 256, 84);
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.fillText(text, 256, 84);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The city: towers outside the circuit, warehouse blocks and containers inside it. */
export function buildCity(scene) {
  const group = new THREE.Group();
  group.name = 'harbour-city';
  const windows = windowTexture();
  const material = new THREE.MeshStandardMaterial({
    map: windows, emissiveMap: windows, emissive: 0xffffff, emissiveIntensity: 0.85,
    color: 0x6a7a92, roughness: 0.72, metalness: 0.25,
  });
  lights.windowMaterial = material;
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const count = 190;
  const towers = new THREE.InstancedMesh(geometry, material, count);
  towers.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const dummy = new THREE.Object3D();
  const colour = new THREE.Color();
  let placed = 0;
  let guard = 0;
  while (placed < count && guard < 4000) {
    guard += 1;
    const angle = Math.random() * Math.PI * 2;
    const radius = 250 + Math.pow(Math.random(), 0.7) * 330;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius * 0.9;
    let clear = true;
    for (let i = 0; i < samples.length; i += 4) {
      if (samples[i].point.distanceToSquared(new THREE.Vector3(x, 0, z)) < 150 * 150) { clear = false; break; }
    }
    if (!clear) continue;
    // Keep the strip corridor clear where the drag strip runs, all the way out past the finish.
    if (Math.abs(x) < 74 && z > -60 && z < 620) continue;
    const height = 16 + Math.pow(Math.random(), 1.8) * 92;
    const width = 12 + Math.random() * 20;
    dummy.position.set(x, height / 2, z);
    dummy.scale.set(width, height, width * (0.7 + Math.random() * 0.7));
    dummy.rotation.y = Math.random() * Math.PI;
    dummy.updateMatrix();
    towers.setMatrixAt(placed, dummy.matrix);
    const tint = 0.55 + Math.random() * 0.4;
    colour.setRGB(tint * 0.72, tint * 0.8, tint);
    towers.setColorAt(placed, colour);
    placed += 1;
  }
  towers.count = placed;
  towers.instanceMatrix.needsUpdate = true;
  group.add(towers);

  // Rooftop beacons: red aircraft lights on the tallest towers, read as depth at a glance.
  const beaconMaterial = new THREE.MeshBasicMaterial({ color: 0xff2a3c });
  for (let i = 0; i < placed; i += 9) {
    const m = new THREE.Matrix4();
    towers.getMatrixAt(i, m);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 6, 5), beaconMaterial);
    beacon.position.set(p.x, p.y * 2 + 1, p.z);
    group.add(beacon);
  }

  // Warehouse blocks and stacked containers inside the loop: the harbour's own skyline, low.
  const yard = new THREE.Group();
  const containerColours = [0xb33a3a, 0x2f6f9e, 0xc9852a, 0x3f7a52, 0x6a4b8f, 0x8d8d94];
  for (let i = 0; i < 46; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 24 + Math.random() * 62;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius * 0.9;
    const stack = 1 + Math.floor(Math.random() * 3);
    for (let level = 0; level < stack; level += 1) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(12.2, 2.6, 5.1),
        new THREE.MeshStandardMaterial({
          color: containerColours[Math.floor(Math.random() * containerColours.length)],
          roughness: 0.72, metalness: 0.35,
        }),
      );
      box.position.set(x, 1.3 + level * 2.62, z);
      box.rotation.y = Math.random() < 0.5 ? 0 : Math.PI / 2;
      yard.add(box);
    }
  }
  const shed = new THREE.Mesh(
    new THREE.BoxGeometry(96, 13, 30),
    new THREE.MeshStandardMaterial({ color: 0x2b3444, roughness: 0.8, metalness: 0.3 }),
  );
  shed.position.set(-18, 6.5, 4);
  yard.add(shed);
  const shedSign = new THREE.Mesh(new THREE.PlaneGeometry(58, 18), new THREE.MeshBasicMaterial({
    map: signTexture('HARBOR 9', '#35f0ff'), transparent: true, toneMapped: false,
  }));
  shedSign.position.set(-18, 10, 19.2);
  yard.add(shedSign);
  group.add(yard);

  // Dock cranes on the far side, silhouettes against the sky.
  const craneMaterial = new THREE.MeshStandardMaterial({ color: 0x161f2c, roughness: 0.6, metalness: 0.6 });
  for (let i = 0; i < 4; i += 1) {
    const crane = new THREE.Group();
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 46, 1.6), craneMaterial);
      leg.position.set(side * 7, 23, 0);
      crane.add(leg);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(52, 1.8, 2.2), craneMaterial);
    top.position.set(12, 46, 0);
    crane.add(top);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(2, 9, 2), craneMaterial);
    tip.position.set(37, 41, 0);
    crane.add(tip);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.7, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff5a3c }));
    lamp.position.set(38, 36.5, 0);
    crane.add(lamp);
    const angle = (i / 4) * Math.PI * 2 + 0.4;
    crane.position.set(Math.cos(angle) * 420, 0, Math.sin(angle) * 380 - 60);
    crane.rotation.y = -angle + Math.PI / 2;
    group.add(crane);
  }

  // Water beyond the dock wall: a flat, dark, slightly reflective sheet.
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 2400, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x050a14, roughness: 0.08, metalness: 0.95, envMapIntensity: 1.4 }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.8;
  group.add(water);
  lights.waterMaterial = water.material;

  scene.add(group);
  group.userData.yard = yard;
  return group;
}

/** Street lamps down both sides of the circuit, each with its own pool of light on the tarmac. */
export function buildStreetLights(scene) {
  const group = new THREE.Group();
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x28323f, roughness: 0.4, metalness: 0.8 });
  const lampMaterial = new THREE.MeshBasicMaterial({ color: 0xfff0c8, toneMapped: false });
  lights.glows = lights.glows ?? [];
  lights.lampHeads = lights.lampHeads ?? [];
  lights.lampHeads.push({ material: lampMaterial });
  const poolMaterial = new THREE.MeshBasicMaterial({
    map: glowTexture, color: 0xffd79a, transparent: true, opacity: 0.20,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const spacing = 26;
  const total = Math.floor(TRACK_LENGTH / spacing);
  for (let i = 0; i < total; i += 1) {
    const side = i % 2 === 0 ? 1 : -1;
    const sample = samples[Math.floor((i / total) * samples.length) % samples.length];
    const base = sample.point.clone().addScaledVector(sample.left, side * 13.6);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 8.2, 6), poleMaterial);
    pole.position.copy(base).setY(4.1);
    group.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.24, 0.7), lampMaterial);
    head.position.copy(base).setY(8.1).addScaledVector(sample.left, -side * 1.1);
    group.add(head);

    const spriteMaterial = new THREE.SpriteMaterial({
      map: glowTexture, color: 0xfff0c8, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const sprite = new THREE.Sprite(spriteMaterial);
    sprite.position.copy(head.position);
    sprite.scale.set(6.5, 6.5, 1);
    group.add(sprite);
    lights.glows.push({ material: spriteMaterial, base: 0.85 });

    const pool = new THREE.Mesh(new THREE.PlaneGeometry(17, 17), poolMaterial);
    pool.rotation.x = -Math.PI / 2;
    pool.position.copy(base).setY(0.06);
    group.add(pool);
  }
  lights.glows.push({ material: poolMaterial, base: 0.20 });
  scene.add(group);
  return group;
}

/** Big neon boards on the buildings that face the circuit, plus a couple of gantries over it. */
export function buildSigns(scene) {
  const group = new THREE.Group();
  const words = [
    ['APEX', '#35f0ff'], ['NITRO', '#ff3d9a'], ['DRIFT', '#7c5cff'],
    ['TUNER', '#ffb340'], ['HARBOR 9', '#35f0ff'], ['SLIDE', '#3ddc84'],
    ['MIDNIGHT', '#ff3d9a'],
  ];
  words.forEach(([text, colour], i) => {
    const sample = samples[Math.floor((i / words.length) * samples.length)];
    const side = i % 2 === 0 ? 1 : -1;
    const pos = sample.point.clone().addScaledVector(sample.left, side * (46 + (i % 3) * 14));
    const boardMaterial = new THREE.MeshBasicMaterial({ map: signTexture(text, colour), transparent: true, toneMapped: false });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(26, 8.1), boardMaterial);
    board.position.copy(pos).setY(20 + (i % 3) * 7);
    board.rotation.y = Math.atan2(-side * sample.left.x, -side * sample.left.z);
    group.add(board);
    lights.boards = lights.boards ?? [];
    lights.boards.push({ material: boardMaterial });
  });

  // Hanging light strings over the start straight: the "it's a race tonight" cue.
  const stringMaterial = new THREE.MeshBasicMaterial({ color: 0xffd0a0, toneMapped: false });
  for (let row = 0; row < 3; row += 1) {
    const sample = samples[(row * 5) % samples.length];
    for (let i = -6; i <= 6; i += 1) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 5, 4), stringMaterial);
      bulb.position.copy(sample.point).addScaledVector(sample.left, i * 2.2).setY(7.4 + Math.sin(i * 0.9) * 0.5);
      group.add(bulb);
    }
  }
  scene.add(group);
  return group;
}

/** Sparks and dust that hang in the floodlights, so the air reads as wet and lit. */
export function buildDust(scene) {
  const count = 420;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 40 + Math.random() * 200;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = 1 + Math.random() * 26;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    size: 0.35, map: glowTexture, color: 0x9fd8ff, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'air-dust';
  scene.add(points);
  return points;
}

/** Assemble the whole night scene and return the groups that animate. */
export function buildWorld(scene, renderer) {
  buildSky(scene, renderer);
  const city = buildCity(scene);
  const lamps = buildStreetLights(scene);
  const signs = buildSigns(scene);
  const dust = buildDust(scene);
  return { city, lamps, signs, dust };
}
