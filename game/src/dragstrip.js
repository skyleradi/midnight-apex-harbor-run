// The drag strip: a quarter-mile of straight asphalt laid across the harbour apron, with two lanes,
// a christmas tree, a finish gantry and the distance boards down the side. It is built once at boot
// and only shown in drag mode, so the circuit and the strip never occupy the same corner.
import * as THREE from '../vendor/three.module.min.js';

export const DRAG = { length: 402, half: 13, lane: 5.7, startZ: 0, gridZ: -9.5 };

const ASPHALT = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#1c212a';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6200; i += 1) {
    const v = 24 + Math.random() * 32;
    g.fillStyle = `rgba(${v},${v + 4},${v + 10},${0.2 + Math.random() * 0.5})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
  }
  for (let i = 0; i < 22; i += 1) {
    g.strokeStyle = 'rgba(8,10,16,.45)';
    g.lineWidth = 1 + Math.random() * 2;
    const x = Math.random() * 256;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + (Math.random() - 0.5) * 30, 90, x + (Math.random() - 0.5) * 30, 170, x, 256);
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(c);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
})();

/** A chequered square, drawn once for the start and finish lines. */
function chequerTexture() {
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
}

/** A painted word on the tarmac, for the lane boxes and the finish. */
function paintTexture(text, colour, width = 512, height = 128) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(6,8,16,0)';
  g.clearRect(0, 0, width, height);
  g.font = `800 ${Math.round(height * 0.62)}px Bahnschrift, "DIN Alternate", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = colour;
  g.shadowBlur = 24;
  g.fillStyle = colour;
  g.fillText(text, width / 2, height / 2);
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(255,255,255,.92)';
  g.fillText(text, width / 2, height / 2);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A gantry over the strip: two towers, a beam and whatever banner hangs under it. */
function gantry(beamMaterial, towers, height, bannerMaterial = null) {
  const group = new THREE.Group();
  const span = DRAG.half * 2 + 6;
  for (const side of [-1, 1]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.1, height, 1.1), towers);
    tower.position.set(side * span / 2, height / 2, 0);
    tower.castShadow = true;
    group.add(tower);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(span, 1.0, 1.4), beamMaterial);
  beam.position.set(0, height - 0.5, 0);
  group.add(beam);
  if (bannerMaterial) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(span - 4, 15), 2.4), bannerMaterial);
    banner.position.set(0, height - 1.15, 0.08);
    group.add(banner);
    const back = banner.clone();
    back.rotation.y = Math.PI;
    back.position.z = -0.08;
    group.add(back);
  }
  return group;
}

/** Build the strip and return the group plus the lights that make up the christmas tree. */
export function buildDragStrip() {
  const group = new THREE.Group();
  group.name = 'drag-strip';

  const roadMaterial = new THREE.MeshStandardMaterial({
    map: ASPHALT, color: 0x9aa8bb, roughness: 0.42, metalness: 0.6, envMapIntensity: 0.9,
  });
  roadMaterial.map.repeat.set(4, 30);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(DRAG.half * 2, 640), roadMaterial);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, 250);
  road.receiveShadow = true;
  group.add(road);

  // The apron either side: darker, unlit service tarmac, so the strip reads as a ribbon.
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(240, 720), new THREE.MeshStandardMaterial({
    color: 0x2a3038, roughness: 0.8, metalness: 0.25,
  }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.005, 240);
  apron.receiveShadow = true;
  group.add(apron);

  // Lane divider, dashed down the middle.
  const dashMaterial = new THREE.MeshBasicMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.55 });
  for (let z = -40; z < 520; z += 14) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 7), dashMaterial);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.04, z);
    group.add(dash);
  }

  // Solid edge lines.
  for (const side of [-1, 1]) {
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 660), new THREE.MeshBasicMaterial({
      color: 0xffe9c0, transparent: true, opacity: 0.4,
    }));
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(side * (DRAG.half - 0.4), 0.04, 250);
    group.add(edge);
  }

  const chequer = new THREE.MeshStandardMaterial({ map: chequerTexture(), roughness: 0.55, metalness: 0.25 });
  for (const [z, width] of [[DRAG.startZ, DRAG.half * 2], [DRAG.length, DRAG.half * 2]]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(width, 3.2), chequer);
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.05, z);
    group.add(line);
  }

  // The burnout box behind the start: a darker scrub of rubber where everyone lights them up.
  const burnout = new THREE.Mesh(new THREE.PlaneGeometry(DRAG.half * 1.7, 26), new THREE.MeshBasicMaterial({
    color: 0x0a0c11, transparent: true, opacity: 0.55, depthWrite: false,
  }));
  burnout.rotation.x = -Math.PI / 2;
  burnout.position.set(0, 0.045, DRAG.gridZ - 8);
  group.add(burnout);

  // Guard rails and tyre walls down both sides.
  const railMaterial = new THREE.MeshStandardMaterial({ color: 0x1d2a38, roughness: 0.5, metalness: 0.85 });
  const tyreMaterial = new THREE.MeshStandardMaterial({ color: 0x12151b, roughness: 0.9, metalness: 0.05 });
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.0, 660), railMaterial);
    rail.position.set(side * (DRAG.half + 1.6), 0.5, 250);
    group.add(rail);
    const neon = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 660), new THREE.MeshBasicMaterial({
      color: side > 0 ? 0x35f0ff : 0xff3d9a, transparent: true, opacity: 0.9,
    }));
    neon.position.set(side * (DRAG.half + 1.5), 1.02, 250);
    group.add(neon);
    for (let z = -30; z < 520; z += 26) {
      const stack = 2 + Math.floor(Math.random() * 3);
      for (let level = 0; level < stack; level += 1) {
        const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.18, 6, 10), tyreMaterial);
        tyre.rotation.y = Math.PI / 2;
        tyre.position.set(side * (DRAG.half + 0.6), 0.2 + level * 0.32, z);
        group.add(tyre);
      }
    }
  }

  // Start and finish gantries, plus the christmas tree mounted on the start beam.
  const towerMaterial = new THREE.MeshStandardMaterial({ color: 0x121a26, roughness: 0.35, metalness: 0.85 });
  const startBanner = new THREE.MeshBasicMaterial({
    map: paintTexture('QUARTER MILE', '#35f0ff', 1024, 192), transparent: true, toneMapped: false,
  });
  const startGantry = gantry(towerMaterial, towerMaterial, 9.4, startBanner);
  startGantry.position.set(0, 0, DRAG.startZ - 6);
  group.add(startGantry);

  const finishBanner = new THREE.MeshBasicMaterial({
    map: paintTexture('FINISH', '#ffb340', 1024, 192), transparent: true, toneMapped: false,
  });
  const finishGantry = gantry(towerMaterial, towerMaterial, 8.2, finishBanner);
  finishGantry.position.set(0, 0, DRAG.length + 4);
  group.add(finishGantry);

  // The tree: three amber bulbs, three more, then green. Each gets its own material so the race can
  // light them one at a time.
  const bulbs = [];
  const tree = new THREE.Group();
  const treeBody = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3.6, 0.4), new THREE.MeshStandardMaterial({
    color: 0x0a0e16, roughness: 0.5, metalness: 0.6,
  }));
  tree.add(treeBody);
  for (let i = 0; i < 6; i += 1) {
    const material = new THREE.MeshBasicMaterial({ color: 0x2a1a08, toneMapped: false });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), material);
    bulb.position.set(i % 2 === 0 ? -0.24 : 0.24, 1.2 - Math.floor(i / 2) * 0.55, 0.24);
    tree.add(bulb);
    bulbs.push(material);
  }
  const greenMaterial = new THREE.MeshBasicMaterial({ color: 0x0d2a12, toneMapped: false });
  const green = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), greenMaterial);
  green.position.set(0, -0.75, 0.26);
  tree.add(green);
  bulbs.push(greenMaterial);
  tree.position.set(0, 5.2, DRAG.startZ - 5.6);
  group.add(tree);

  // Distance boards every hundred metres, and floodlight masts that actually throw a pool.
  const boardMaterial = new THREE.MeshBasicMaterial({
    map: paintTexture('100', '#d8f3ff', 256, 128), transparent: true, toneMapped: false,
  });
  for (const distance of [100, 200, 300, 400]) {
    const material = boardMaterial.clone();
    material.map = paintTexture(String(distance), '#d8f3ff', 256, 128);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.7), material);
    board.position.set(DRAG.half + 3.4, 3.4, distance);
    board.rotation.y = -Math.PI / 2;
    group.add(board);
  }

  const mastMaterial = new THREE.MeshStandardMaterial({ color: 0x2c3542, roughness: 0.5, metalness: 0.6 });
  const poolMaterial = new THREE.MeshBasicMaterial({
    map: (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      const rad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
      rad.addColorStop(0, 'rgba(255,226,186,0.55)');
      rad.addColorStop(0.45, 'rgba(255,198,140,0.2)');
      rad.addColorStop(1, 'rgba(255,180,110,0)');
      g.fillStyle = rad; g.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    })(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const poolTexture = poolMaterial.map;
  poolTexture.colorSpace = THREE.SRGBColorSpace;
  for (let i = 0; i < 16; i += 1) {
    const side = i % 2 === 0 ? 1 : -1;
    const z = -20 + i * 34;
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.3, 9, 0.3), mastMaterial);
    mast.position.set(side * (DRAG.half + 4.6), 4.5, z);
    group.add(mast);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.24, 0.6), new THREE.MeshBasicMaterial({
      color: 0xffe3bd, toneMapped: false,
    }));
    head.position.set(side * (DRAG.half + 3.9), 8.9, z);
    head.userData.lampHead = true;
    group.add(head);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), poolMaterial);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(side * (DRAG.half + 1), 0.055, z);
    pool.userData.glow = 0.9;
    group.add(pool);
    if (i % 4 === 0) {
      const light = new THREE.PointLight(0xffc98a, 45, 60, 2);
      light.position.set(side * (DRAG.half - 1), 8, z);
      group.add(light);
    }
  }

  // A grandstand of crates and floodlit containers behind the start, so the strip has a crowd wall.
  const crateColours = [0xb33a3a, 0x2f6f9e, 0xc9852a, 0x3f7a52, 0x6a4b8f];
  for (let i = 0; i < 26; i += 1) {
    const side = i % 2 === 0 ? 1 : -1;
    const box = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.6, 12.2), new THREE.MeshStandardMaterial({
      color: crateColours[i % crateColours.length], roughness: 0.72, metalness: 0.35,
    }));
    box.position.set(side * (DRAG.half + 11 + (i % 3) * 6), 1.3 + (i % 4) * 0.0, -26 + i * 18);
    box.rotation.y = Math.PI / 2;
    group.add(box);
  }

  group.visible = false;
  group.userData.bulbs = bulbs;
  return group;
}

/** Light the tree: -1 dark, 0..2 amber countdown, 3 green. */
export function setTree(group, stage) {
  const bulbs = group.userData.bulbs;
  if (!bulbs) return;
  const amber = 0xffa62e;
  const dim = 0x2a1a08;
  bulbs.forEach((material, index) => {
    if (index < 6) {
      const lit = stage >= 0 && Math.floor(index / 2) <= stage;
      material.color.setHex(lit ? amber : dim);
    } else {
      material.color.setHex(stage >= 3 ? 0x3dff7a : 0x0d2a12);
    }
  });
}
