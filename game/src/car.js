// The cars: a lofted low-poly body per model (each with its own silhouette), wheels that steer and
// spin, lights that answer the throttle, and an arcade drift model where the rear steps out under
// braking or the handbrake, then grips again as the tyres catch. One class drives the player and the
// rivals alike; the garage's upgrades arrive here as numbers.
import * as THREE from '../vendor/three.module.min.js';
import { ROAD_WIDTH } from './track.js';
import { glowTexture } from './world.js';

const HALF = ROAD_WIDTH / 2;

let steel = null;
/** One shared brushed-steel material for rims, exhaust tips and the odd bracket. */
function rimSteel() {
  if (!steel) steel = new THREE.MeshStandardMaterial({ color: 0xc9d4e0, metalness: 0.95, roughness: 0.22 });
  return steel;
}

/** Ring of points around a car's cross-section, flattened underneath and wider at the shoulders. */
function sectionRing(halfWidth, height, sill) {
  const points = [];
  const steps = 10;
  for (let i = 0; i < steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const x = Math.cos(angle) * halfWidth;
    const y = sill + (Math.sin(angle) * 0.5 + 0.5) * height;
    points.push(x, Math.max(sill * 0.55, y));
  }
  return points;
}

/** A hull lofted through `sections` (front to back): each `{ z, halfWidth, height, sill, top }`. */
function loftGeometry(sections) {
  const steps = 10;
  const positions = [];
  const indices = [];
  sections.forEach((section, index) => {
    const ring = sectionRing(section.halfWidth, section.height, section.sill ?? 0.28);
    for (let i = 0; i < steps; i += 1) {
      const x = ring[i * 2];
      const y = ring[i * 2 + 1];
      positions.push(x, y + (section.top ?? 0), section.z);
    }
    if (index > 0) {
      const base = (index - 1) * steps;
      const next = index * steps;
      for (let i = 0; i < steps; i += 1) {
        const a = base + i;
        const b = base + ((i + 1) % steps);
        const c = next + i;
        const d = next + ((i + 1) % steps);
        indices.push(a, c, b, b, c, d);
      }
    }
  });
  // Cap the nose and the tail.
  for (const [index, flip] of [[0, true], [sections.length - 1, false]]) {
    const base = index * steps;
    for (let i = 1; i < steps - 1; i += 1) {
      if (flip) indices.push(base, base + i + 1, base + i);
      else indices.push(base, base + i, base + i + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const SILHOUETTES = {
  coupe: [
    { z: 2.30, halfWidth: 0.38, height: 0.16, sill: 0.30 },
    { z: 2.05, halfWidth: 0.70, height: 0.30, sill: 0.28 },
    { z: 1.55, halfWidth: 0.82, height: 0.42, sill: 0.26 },
    { z: 0.70, halfWidth: 0.87, height: 0.50, sill: 0.26 },
    { z: -0.40, halfWidth: 0.89, height: 0.54, sill: 0.26 },
    { z: -1.60, halfWidth: 0.86, height: 0.48, sill: 0.28 },
    { z: -2.10, halfWidth: 0.74, height: 0.34, sill: 0.30 },
    { z: -2.35, halfWidth: 0.46, height: 0.18, sill: 0.32 },
  ],
  muscle: [
    { z: 2.45, halfWidth: 0.50, height: 0.20, sill: 0.28 },
    { z: 2.20, halfWidth: 0.84, height: 0.30, sill: 0.26 },
    { z: 1.60, halfWidth: 0.95, height: 0.40, sill: 0.26 },
    { z: 0.70, halfWidth: 0.98, height: 0.48, sill: 0.26 },
    { z: -0.60, halfWidth: 0.98, height: 0.50, sill: 0.26 },
    { z: -1.75, halfWidth: 0.93, height: 0.46, sill: 0.28 },
    { z: -2.30, halfWidth: 0.84, height: 0.34, sill: 0.32 },
    { z: -2.55, halfWidth: 0.56, height: 0.18, sill: 0.34 },
  ],
  hatch: [
    { z: 1.92, halfWidth: 0.36, height: 0.18, sill: 0.32 },
    { z: 1.70, halfWidth: 0.68, height: 0.32, sill: 0.30 },
    { z: 1.25, halfWidth: 0.79, height: 0.46, sill: 0.28 },
    { z: 0.55, halfWidth: 0.83, height: 0.54, sill: 0.28 },
    { z: -0.55, halfWidth: 0.83, height: 0.56, sill: 0.28 },
    { z: -1.45, halfWidth: 0.79, height: 0.52, sill: 0.30 },
    { z: -1.78, halfWidth: 0.70, height: 0.42, sill: 0.34 },
    { z: -1.86, halfWidth: 0.54, height: 0.28, sill: 0.36 },
  ],
};

/** Where the lamps and the plate sit on each body, so they sit on the panel and not in it. */
const LAMP_ANCHORS = {
  coupe: { frontZ: 2.06, frontY: 0.50, rearZ: -2.11, rearY: 0.56, halfW: 0.50, wheelX: 0.95 },
  muscle: { frontZ: 2.21, frontY: 0.50, rearZ: -2.31, rearY: 0.56, halfW: 0.62, wheelX: 1.03 },
  hatch: { frontZ: 1.71, frontY: 0.52, rearZ: -1.79, rearY: 0.58, halfW: 0.48, wheelX: 0.90 },
};

const CABINS = {
  coupe: [{ z: 0.85, halfWidth: 0.70, height: 0.30, sill: 0.80 }, { z: 0.30, halfWidth: 0.78, height: 0.44, sill: 0.86 }, { z: -0.75, halfWidth: 0.74, height: 0.42, sill: 0.84 }, { z: -1.25, halfWidth: 0.62, height: 0.24, sill: 0.80 }],
  muscle: [{ z: 0.95, halfWidth: 0.80, height: 0.26, sill: 0.78 }, { z: 0.35, halfWidth: 0.86, height: 0.40, sill: 0.84 }, { z: -0.85, halfWidth: 0.82, height: 0.38, sill: 0.82 }, { z: -1.30, halfWidth: 0.70, height: 0.22, sill: 0.78 }],
  hatch: [{ z: 0.80, halfWidth: 0.74, height: 0.34, sill: 0.86 }, { z: 0.20, halfWidth: 0.80, height: 0.46, sill: 0.92 }, { z: -0.95, halfWidth: 0.78, height: 0.46, sill: 0.90 }, { z: -1.45, halfWidth: 0.68, height: 0.28, sill: 0.86 }],
};

/** The shell's top surface at a given z, so bolted-on parts sit on the panel and not above it. */
function deckHeight(sections, z) {
  for (let i = 0; i < sections.length - 1; i += 1) {
    const a = sections[i];
    const b = sections[i + 1];
    if (z <= a.z && z >= b.z) {
      const t = (z - a.z) / (b.z - a.z);
      return (a.sill + a.height) + ((b.sill + b.height) - (a.sill + a.height)) * t;
    }
  }
  const edge = z > sections[0].z ? sections[0] : sections[sections.length - 1];
  return edge.sill + edge.height;
}

/**
 * The body kit, built level by level so the garage can show what the credits bought: a chin and
 * canards, then wide arches, then a full wing, then stripes, a roof scoop and diffuser fins. Every
 * part hangs off the same anchors as the base shell, so a kit fits all three silhouettes.
 */
function buildKitParts(style, level, trim, accent, livery, surfaceAt) {
  const group = new THREE.Group();
  group.name = 'body-kit';
  group.userData.level = level;
  if (level <= 0) return group;

  const bodyHalf = Math.max(...SILHOUETTES[style].map((section) => section.halfWidth));
  const anchor = LAMP_ANCHORS[style];
  const wingY = style === 'hatch' ? 1.14 : 1.02;
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a232f, roughness: 0.34, metalness: 0.88 });
  const add = (mesh, x, y, z) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Level 1 — street: a deeper splitter, bumper canards and a lit lip that reads head-on.
  const chin = new THREE.Mesh(new THREE.BoxGeometry(bodyHalf * 2.06, 0.06, 0.42), dark);
  add(chin, 0, 0.20, anchor.frontZ + 0.02);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(bodyHalf * 2.0, 0.02, 0.06), accent);
  add(lip, 0, 0.238, anchor.frontZ + 0.23);
  for (const side of [-1, 1]) {
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.03, 0.20), dark);
    canard.rotation.z = side * 0.22;
    add(canard, side * bodyHalf * 0.62, 0.52, anchor.frontZ - 0.02);
  }

  if (level >= 2) {
    // Level 2 — club: wide arches over all four wheels and a blade along each sill.
    // The arch has to reach past the tyre (1.20 out) and still bite into the hull, so it is a slab
    // from deep inside the flank out over the wheel, not a ring floating beside it.
    const wheelOut = anchor.wheelX + 0.20;
    const archIn = bodyHalf - 0.42;
    for (const side of [-1, 1]) {
      for (const z of [1.42, -1.42]) {
        const flare = new THREE.Mesh(new THREE.BoxGeometry(wheelOut - archIn, 0.34, 0.94), dark);
        add(flare, side * (wheelOut + archIn) / 2, 0.60, z);
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.98), accent);
        add(edge, side * (wheelOut - 0.01), 0.74, z);
      }
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.20, 2.60), dark);
      add(blade, side * (bodyHalf - 0.20), 0.26, 0);
    }
  }

  if (level >= 3) {
    // Level 3 — track: a real wing on endplates. The uprights are measured from the boot deck up to
    // the plane, so they touch both: a wing that hovers over the lid reads as a bug, not a part.
    const deck = deckHeight(SILHOUETTES[style], anchor.rearZ + 0.16);
    const planeY = wingY + 0.18;
    const plane = new THREE.Mesh(new THREE.BoxGeometry(bodyHalf * 2.16, 0.05, 0.46), dark);
    add(plane, 0, planeY, anchor.rearZ + 0.20);
    const underside = new THREE.Mesh(new THREE.BoxGeometry(bodyHalf * 2.1, 0.02, 0.10), accent);
    add(underside, 0, planeY - 0.03, anchor.rearZ + 0.42);
    for (const side of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.34, 0.50), dark);
      add(plate, side * bodyHalf * 1.07, planeY - 0.04, anchor.rearZ + 0.20);
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.08, planeY - deck + 0.04, 0.16), dark);
      add(upright, side * bodyHalf * 0.72, (planeY + deck) / 2 - 0.01, anchor.rearZ + 0.16);
    }
  }

  if (level >= 4) {
    // Level 4 — pro: livery bars down both flanks where the camera can see them, racing stripes
    // that follow the deck, a roof scoop and diffuser fins. This is the works car.
    for (const side of [-1, 1]) {
      const flank = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.10, 1.45), livery);
      add(flank, side * (bodyHalf + 0.005), 0.60, -0.30);
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.62), livery);
      add(cheek, side * (bodyHalf + 0.005), 0.50, -1.30);
      const bonnet = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.015, 1.20), livery);
      add(bonnet, side * 0.21, surfaceAt(side * 0.21, 1.35) + 0.012, 1.35);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.015, 0.80), livery);
      add(boot, side * 0.21, surfaceAt(side * 0.21, -1.90) + 0.012, -1.90);
    }
    // The scoop sits on the flat of the roof, not over the windscreen where it would hang in air.
    const roofY = surfaceAt(0, -0.15);
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.46), dark);
    add(scoop, 0, roofY + 0.035, -0.15);
    const scoopLip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.05), accent);
    add(scoopLip, 0, roofY + 0.095, 0.05);
    for (let i = -2; i <= 2; i += 1) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.36), dark);
      add(fin, i * 0.24, 0.16, anchor.rearZ + 0.02);
    }
  }

  return group;
}

/** Build one car's meshes. Returns the group and the parts the driver animates. */
export function buildCar(spec) {
  const group = new THREE.Group();
  const style = spec.style ?? 'coupe';
  const paint = new THREE.MeshPhysicalMaterial({
    color: spec.colour, metalness: 0.52, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08,
    envMapIntensity: 1.5,
  });

  const body = new THREE.Mesh(loftGeometry(SILHOUETTES[style]), paint);
  group.add(body);

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x16283c, metalness: 0.55, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0,
    transparent: true, opacity: 0.88, envMapIntensity: 2.2, emissive: 0x08131f, emissiveIntensity: 0.8,
  });
  const cabin = new THREE.Mesh(loftGeometry(CABINS[style]), glass);
  group.add(cabin);

  const trim = new THREE.MeshStandardMaterial({ color: 0x0c1119, roughness: 0.55, metalness: 0.7 });
  const accent = new THREE.MeshBasicMaterial({ color: spec.accent, toneMapped: false });

  // The garage's body kit grows on the shell: level 0 is the stock car, 4 is the works car.
  // A downward probe onto the shell, so bolt-on parts sit on the panel the hull actually has.
  const probe = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const surfaceAt = (x, z, fallback = 0.62) => {
    probe.set(new THREE.Vector3(x, 4, z), down);
    const hit = probe.intersectObjects([body, cabin], false)[0];
    return hit ? hit.point.y : fallback;
  };

  // Livery is the accent pulled towards white: a stripe in the accent alone vanishes on a red car.
  const livery = new THREE.MeshBasicMaterial({
    color: new THREE.Color(spec.accent).lerp(new THREE.Color(0xffffff), 0.62), toneMapped: false,
  });
  const kit = buildKitParts(style, Math.max(0, Math.min(4, spec.bodykit ?? 0)), trim, accent, livery, surfaceAt);
  group.add(kit);

  const anchor = LAMP_ANCHORS[style];

  const splitter = new THREE.Mesh(new THREE.BoxGeometry(anchor.halfW * 3.0, 0.08, 0.52), trim);
  splitter.position.set(0, 0.24, anchor.frontZ + 0.06);
  group.add(splitter);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(anchor.halfW * 3.2, 0.18, 0.44), trim);
  diffuser.position.set(0, 0.27, anchor.rearZ - 0.06);
  group.add(diffuser);

  // The wing sits high enough to read against the sky in a chase camera.
  const wingY = style === 'hatch' ? 1.14 : 1.02;
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(anchor.halfW * 3.5, 0.07, 0.46), trim);
  spoiler.position.set(0, wingY, anchor.rearZ + 0.16);
  group.add(spoiler);
  const wingLip = new THREE.Mesh(new THREE.BoxGeometry(anchor.halfW * 3.5, 0.02, 0.06), accent);
  wingLip.position.set(0, wingY + 0.045, anchor.rearZ + 0.38);
  group.add(wingLip);
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, wingY - 0.58, 0.14), trim);
    strut.position.set(side * anchor.halfW * 1.1, (wingY + 0.58) / 2, anchor.rearZ + 0.16);
    group.add(strut);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.12), trim);
    mirror.position.set(side * 0.86, 0.84, 0.72);
    group.add(mirror);
  }

  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.13, 2.4), trim);
    skirt.position.set(side * (anchor.halfW + 0.05), 0.31, 0);
    group.add(skirt);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 2.15), accent);
    stripe.position.set(side * (anchor.halfW + 0.09), 0.36, 0.02);
    group.add(stripe);
  }

  // A number plate the size of a real one, so the tail has something to focus on.
  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = 128; plateCanvas.height = 32;
  const plateInk = plateCanvas.getContext('2d');
  plateInk.fillStyle = '#0d1420'; plateInk.fillRect(0, 0, 128, 32);
  plateInk.strokeStyle = '#8fa6c4'; plateInk.lineWidth = 3; plateInk.strokeRect(2, 2, 124, 28);
  plateInk.fillStyle = '#e8f2ff'; plateInk.font = 'bold 20px monospace'; plateInk.textAlign = 'center';
  plateInk.fillText('APEX 01', 64, 24);
  const plateTex = new THREE.CanvasTexture(plateCanvas);
  plateTex.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.15), new THREE.MeshBasicMaterial({
    map: plateTex, toneMapped: false,
  }));
  plate.position.set(0, anchor.rearY - 0.13, anchor.rearZ - 0.03);
  plate.rotation.y = Math.PI;
  group.add(plate);

  const headlights = [];
  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.10, 0.06), new THREE.MeshBasicMaterial({
      color: 0xfff4d8, toneMapped: false,
    }));
    lamp.position.set(side * anchor.halfW * 0.74, anchor.frontY, anchor.frontZ + 0.03);
    group.add(lamp);
    headlights.push(lamp);
    const beam = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture, color: 0xffeccc, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    beam.scale.set(1.6, 1.6, 1);
    beam.position.copy(lamp.position);
    group.add(beam);
    headlights.push(beam);
  }

  const brakeLights = [];
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(anchor.halfW * 2.9, 0.07, 0.06), new THREE.MeshBasicMaterial({
    color: 0x50101a, toneMapped: false,
  }));
  tailBar.position.set(0, anchor.rearY, anchor.rearZ - 0.02);
  group.add(tailBar);
  brakeLights.push(tailBar);
  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.12, 0.06), new THREE.MeshBasicMaterial({
      color: 0x50101a, toneMapped: false,
    }));
    lamp.position.set(side * anchor.halfW * 0.92, anchor.rearY + 0.02, anchor.rearZ - 0.02);
    group.add(lamp);
    brakeLights.push(lamp);

    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.2, 10), rimSteel());
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(side * 0.34, 0.34, anchor.rearZ - 0.12);
    group.add(pipe);
  }

  const wheels = [];
  for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const hub = new THREE.Group();
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.34, 16), new THREE.MeshStandardMaterial({
      color: 0x111318, roughness: 0.9, metalness: 0.05,
    }));
    tyre.rotation.z = Math.PI / 2;
    hub.add(tyre);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.36, 12), rimSteel());
    rim.rotation.z = Math.PI / 2;
    hub.add(rim);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.028, 6, 16), accent);
    ring.rotation.y = Math.PI / 2;
    hub.add(ring);
    hub.position.set(x * anchor.wheelX, 0.42, z * 1.42);
    hub.rotation.order = 'YXZ';
    group.add(hub);
    wheels.push(hub);
  }

  // Underglow: a coloured pool under the car, a signature every night racer here shares.
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 5.6), new THREE.MeshBasicMaterial({
    map: glowTexture, color: spec.accent, transparent: true, opacity: 0.26,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.06;
  group.add(glow);

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 5.4), new THREE.MeshBasicMaterial({
    map: glowTexture, color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  group.add(shadow);

  const flames = [];
  for (const side of [-1, 1]) {
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture, color: 0x66c8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    flame.scale.set(1, 1, 1);
    flame.position.set(side * 0.45, 0.4, -2.45);
    group.add(flame);
    flames.push(flame);
  }

  // Every solid part throws a shadow onto the tarmac; the flat glow cards under the car do not.
  group.traverse((child) => {
    if (child.isMesh && child.geometry?.type !== 'PlaneGeometry') child.castShadow = true;
  });
  group.userData = { paint, accent, trim, livery, surfaceAt, wheels, brakeLights, flames, glow, body, kit };
  return group;
}

/** One car's state on the road: the arcade drift model and everything the HUD reads off it. */
export class Car {
  constructor(spec, upgrades = {}, isPlayer = false) {
    this.spec = spec;
    this.isPlayer = isPlayer;
    this.name = spec.driver ?? spec.name;
    this.carName = spec.car ?? spec.name;
    this.style = spec.style ?? 'coupe';
    this.bodykit = Math.max(0, Math.min(4, upgrades.body ?? 0));
    this.mesh = buildCar({ ...spec, bodykit: this.bodykit });
    // The player's lamps actually light the road: two spots that ride with the car, so the tarmac
    // ahead reads at night instead of dissolving into the fog.
    if (isPlayer) {
      const anchor = LAMP_ANCHORS[this.style];
      for (const side of [-1, 1]) {
        const beam = new THREE.SpotLight(0xfff1cf, 46, 78, 0.62, 0.62, 1.1);
        beam.position.set(side * anchor.halfW * 0.74, anchor.frontY + 0.1, anchor.frontZ + 0.05);
        beam.target.position.set(side * anchor.halfW * 0.2, 0.05, anchor.frontZ + 26);
        beam.castShadow = false;
        this.mesh.add(beam);
        this.mesh.add(beam.target);
      }
      const wash = new THREE.PointLight(0xffe6bf, 9, 16, 1.4);
      wash.position.set(0, 0.7, anchor.frontZ + 2.2);
      this.mesh.add(wash);
    }
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector2();
    this.yaw = 0;
    this.steer = 0;
    this.drift = 0;
    this.slip = 0;
    this.nitro = 100;
    this.nitroOn = false;
    this.lap = 0;
    this.sampleIndex = 0;
    this.progress = 0;
    this.lapStart = 0;
    this.bestLap = null;
    this.lastLap = null;
    this.finished = false;
    this.finishTime = 0;
    this.offRoad = 0;
    this.gear = 1;
    this.rpm = 0;
    // Slipstream, a launch window and a bogged start: the three NFS-style multipliers on the engine.
    this.draft = 0;
    this.launchBoost = 0;
    this.bog = 0;
    this.crash = 0;
    this.setup(upgrades);
  }

  /** Turn garage upgrades into numbers: engine, tyres, nitro bottle, weight and the aero kit. */
  setup(upgrades) {
    const base = this.spec.stats;
    this.topSpeed = base.topSpeed * (1 + 0.055 * (upgrades.engine ?? 0));
    this.accel = base.accel * (1 + 0.075 * (upgrades.weight ?? 0)) * (1 + 0.02 * (upgrades.engine ?? 0));
    this.grip = base.grip * (1 + 0.13 * (upgrades.tyres ?? 0)) * (1 + 0.04 * (upgrades.body ?? 0));
    this.nitroPower = 1 + 0.16 * (upgrades.nitro ?? 0);
    this.nitroMax = 100;
    this.nitro = 100;
  }

  /** Swap the body kit on the shell in place — no reload, the arches and wing appear as bought. */
  applyKit(level) {
    const want = Math.max(0, Math.min(4, level));
    if (want === this.bodykit) return this.bodykit;
    const { trim, accent, livery, surfaceAt, kit } = this.mesh.userData;
    this.mesh.remove(kit);
    kit.traverse((part) => { if (part.isMesh) part.geometry.dispose(); });
    const fresh = buildKitParts(this.style, want, trim, accent, livery, surfaceAt);
    this.mesh.add(fresh);
    this.mesh.userData.kit = fresh;
    this.bodykit = want;
    return want;
  }

  placeAt(position, yaw) {
    this.position.copy(position);
    this.position.y = 0;
    this.yaw = yaw;
    this.velocity.set(0, 0);
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.yaw;
  }

  get speed() { return this.velocity.length(); }
  get speedKmh() { return this.speed * 3.6; }

  /** Forward and right in world space, from the car's yaw. */
  axes() {
    return {
      forward: new THREE.Vector2(Math.sin(this.yaw), Math.cos(this.yaw)),
      right: new THREE.Vector2(Math.cos(this.yaw), -Math.sin(this.yaw)),
    };
  }

  update(dt, input, opponent = null) {
    const { forward, right } = this.axes();
    let vLong = this.velocity.dot(forward);
    let vLat = this.velocity.dot(right);
    const throttle = input.throttle ?? 0;
    const brake = input.brake ?? 0;
    this.brake = brake;
    const handbrake = input.handbrake ? 1 : 0;
    const boosting = input.nitro && this.nitro > 1;

    // Engine and brakes. Top speed falls away with the square, so the last km/h take real road.
    const limit = this.topSpeed * (boosting ? 1.22 : 1);
    if (throttle > 0) {
      // Slipstream pulls a car along; a clean launch pushes it; a jumped start drowns it.
      const pull = 1 + this.draft + (this.launchBoost > 0 ? 0.9 : 0);
      const drown = this.bog > 0 ? 0.22 : 1;
      // Clamp the ratio: a negative vLong (braking into a spin, or reversing) would make
      // Math.pow(negative, 2.2) NaN and poison the whole car state.
      const ratio = Math.max(0, Math.min(1, vLong / limit));
      vLong += this.accel * throttle * pull * drown * Math.max(0, 1 - Math.pow(ratio, 2.2)) * dt;
      if (this.launchBoost > 0) this.launchBoost = Math.max(0, this.launchBoost - dt);
      if (this.bog > 0) this.bog = Math.max(0, this.bog - dt);
    }
    if (brake > 0) {
      if (vLong > 0.6) vLong -= 27 * brake * dt;
      else vLong -= 11 * brake * dt;
    }
    if (!throttle && !brake) vLong -= Math.sign(vLong) * Math.min(Math.abs(vLong), 4.2 * dt);
    vLong -= (0.35 * vLong + 0.0016 * vLong * Math.abs(vLong)) * dt * 0.6;
    vLong = Math.min(vLong, limit);

    // Nitro: a hard shove that also loosens the rear a little.
    if (boosting) {
      vLong += 15 * this.nitroPower * dt;
      this.nitro = Math.max(0, this.nitro - 26 * dt);
      this.nitroOn = true;
    } else {
      this.nitroOn = false;
      this.nitro = Math.min(this.nitroMax, this.nitro + 5.5 * dt);
    }

    // Steering: the wheel bites less as speed climbs, and the rear steps out when the tyre lets go.
    const steerTarget = input.steer ?? 0;
    this.steer += (steerTarget - this.steer) * Math.min(1, dt * 9);
    const bite = Math.min(1, Math.abs(vLong) / 7) * (1 - 0.34 * Math.min(1, Math.abs(vLong) / this.topSpeed));
    const yawRate = this.steer * 1.75 * bite * (1 + 0.10 * Math.min(1, Math.abs(vLat) / 8));
    this.yaw += yawRate * dt * (vLong < -0.5 ? -1 : 1);

    // Lateral grip: high on clean tarmac, low on the handbrake, lower still once sliding.
    const surface = this.offRoad > 0 ? 0.55 : 1;
    let grip = this.grip * surface;
    if (handbrake) grip = 0.85;
    grip *= 1 / (1 + Math.abs(vLat) * 0.075);
    vLat *= Math.exp(-grip * dt);
    vLat += yawRate * vLong * dt * 0.34;

    this.velocity.set(forward.x * vLong + right.x * vLat, forward.y * vLong + right.y * vLat);
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.y * dt;

    this.slip = Math.abs(vLat);
    // Drift is judged on the car's actual pace and how far the tail is out, so a slide that keeps
    // its speed through the corner keeps scoring even as the forward component drops.
    const pace = this.speed;
    this.drift = this.slip > 2.4 && pace > 8 ? Math.min(1, (this.slip - 2.4) / 9) : 0;
    if (!Number.isFinite(this.velocity.x) || !Number.isFinite(this.velocity.y)
      || !Number.isFinite(this.position.x) || !Number.isFinite(this.position.z)) {
      // A degenerate frame must never strand the car: drop the velocity and keep the position.
      this.velocity.set(0, 0);
      this.position.x = Number.isFinite(this.position.x) ? this.position.x : 0;
      this.position.z = Number.isFinite(this.position.z) ? this.position.z : 0;
      this.slip = 0;
      this.drift = 0;
    }

    if (opponent) this.separate(opponent);

    this.gear = Math.max(1, Math.min(6, Math.floor((Math.abs(vLong) / this.topSpeed) * 6) + 1));
    this.rpm = Math.min(1, (Math.abs(vLong) % (this.topSpeed / 6)) / (this.topSpeed / 6) * 0.75 + 0.25);
  }

  /** Nudge two cars apart so the pack can rub without merging. */
  separate(other) {
    const dx = this.position.x - other.position.x;
    const dz = this.position.z - other.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 4.1 || distance < 0.001) return;
    const push = (4.1 - distance) * 0.5;
    this.position.x += (dx / distance) * push;
    this.position.z += (dz / distance) * push;
    other.position.x -= (dx / distance) * push;
    other.position.z -= (dz / distance) * push;
    this.velocity.multiplyScalar(0.985);
    other.velocity.multiplyScalar(0.985);
  }

  /** Put the mesh where the body is, roll it into the drift and spin the wheels. */
  syncMesh(dt) {
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.yaw;
    const lean = -this.steer * Math.min(1, this.speed / 30) * 0.055;
    const roll = Math.min(0.13, this.slip * 0.012);
    this.mesh.rotation.z = lean;
    this.mesh.rotation.x = -roll * 0.4;
    const parts = this.mesh.userData;
    const spin = (this.velocity.length() / 0.42) * dt;
    for (const wheel of parts.wheels) {
      wheel.rotation.x -= spin;
      wheel.rotation.y = this.steer * 0.42;
    }
    const braking = this.velocity.length() > 1 && this.brake > 0;
    for (const lamp of parts.brakeLights) {
      lamp.material.color.setHex(braking ? 0xff2a3c : 0x50101a);
    }
    for (const flame of parts.flames) {
      flame.material.opacity = this.nitroOn ? 0.85 : 0;
      const scale = this.nitroOn ? 1.4 + Math.random() * 0.7 : 0;
      flame.scale.set(scale * 0.8, scale, 1);
    }
    parts.glow.material.opacity = 0.30 + (this.nitroOn ? 0.35 : 0) + this.drift * 0.2;
  }

  /** Distance from the centre of the road, given a nearest sample, for off-road drag. */
  trackDistance(sample) {
    const dx = this.position.x - sample.point.x;
    const dz = this.position.z - sample.point.z;
    return Math.hypot(dx, dz);
  }

  applyOffRoad(distance) {
    const over = distance - (HALF - 0.4);
    this.offRoad = over > 0 ? 1 : 0;
    if (over > 0) {
      this.velocity.multiplyScalar(Math.exp(-0.9 * Math.min(1, over) * 0.016));
    }
  }
}
