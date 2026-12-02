// Midnight Apex: the boot, the screens and the loop. Sets up the renderer and the night, keeps the
// fleet of cars, switches between title, garage, race and results, reads the keyboard and mouse, and
// can stage a race forward for the screenshots (?shot=). The race, cars, track and sound each live in
// their own file.
import * as THREE from '../vendor/three.module.min.js';
import { buildTrack, headingAt, pointOnLine } from './track.js';
import { buildWorld, followLights } from './world.js';
import { Car } from './car.js';
import { RivalBrain } from './ai.js';
import { ChaseCamera } from './camera.js';
import { SkidMarks, SpeedStreaks, TyreSmoke } from './fx.js';
import { Hud, clock } from './hud.js';
import { EngineAudio } from './audio.js';
import { LAPS, Race } from './race.js';
import {
  CARS, MISSIONS, RIVALS, carById, freshSave, loadSave, nextPrice, prizeFor, renderGarage,
  settleRace, storeSave, upgradeLevel,
} from './garage.js';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 2400);
const chase = new ChaseCamera(camera);

buildWorld(scene, renderer);
scene.add(buildTrack());

const effects = {
  smoke: new TyreSmoke(scene),
  skids: new SkidMarks(scene),
  streaks: new SpeedStreaks(scene),
  audio: new EngineAudio(),
};

const save = loadSave();
const hud = new Hud(LAPS);
let fleet = null;
let race = null;
let state = 'title';
let shotName = null;
let shotClock = 0;
let frozen = false;
let last = performance.now();
const keys = { up: false, down: false, left: false, right: false, drift: false, nitro: false };

/** The two cars the player can pick, plus the five rivals, built once and re-used every race. */
function buildFleet() {
  if (fleet) for (const car of fleet.cars) scene.remove(car.mesh);
  const spec = { ...carById(save.car), driver: 'YOU' };
  const upgrades = save.upgrades?.[save.car] ?? {};
  const player = new Car(spec, upgrades, true);
  player.dotColour = '#ffb340';
  const rivals = RIVALS.map((rival) => {
    const car = new Car({ ...rival, driver: rival.name }, {}, false);
    car.dotColour = rival.dotColour;
    return car;
  });
  for (const car of [player, ...rivals]) scene.add(car.mesh);
  fleet = { player, rivals, cars: [player, ...rivals] };
  return fleet;
}

/** Every screen's default: the player's car under the gantry, rivals parked out of sight. */
function stageHero() {
  hud.show(false);
  document.getElementById('title').classList.toggle('on', state === 'title');
  document.getElementById('garage').classList.toggle('on', state === 'garage');
  document.getElementById('results').classList.remove('on');
  const player = fleet.player;
  player.placeAt(pointOnLine(0.0, 0), headingAt(0));
  player.syncMesh(0);
  for (const rival of fleet.rivals) rival.mesh.visible = false;
  player.mesh.visible = true;
  chase.orbit = 0.9;
}

function startRace() {
  if (!fleet) buildFleet();
  state = 'race';
  document.getElementById('title').classList.remove('on');
  document.getElementById('garage').classList.remove('on');
  document.getElementById('results').classList.remove('on');
  for (const car of fleet.cars) car.mesh.visible = true;
  race = new Race(scene, save, effects, hud, fleet);
  hud.show(true);
  hud.setPosition(fleet.player.place ?? 6, fleet.cars.length);
  effects.audio.start();
  frozen = false;
}

function toGarage() {
  state = 'garage';
  stageHero();
  const handlers = {
    selectCar(id) {
      if (save.owned.includes(id)) { save.car = id; storeSave(save); buildFleet(); stageHero(); }
      else if (save.cash >= carById(id).price) {
        save.cash -= carById(id).price;
        save.owned.push(id);
        save.car = id;
        storeSave(save);
        buildFleet();
        stageHero();
      }
      renderGarage(save, handlers);
    },
    upgrade(id) {
      const car = carById(save.car);
      const price = nextPrice(save, car.id, id);
      if (price === null || save.cash < price) return;
      save.cash -= price;
      save.upgrades[car.id][id] = upgradeLevel(save, car.id, id) + 1;
      storeSave(save);
      fleet.player.setup(save.upgrades[car.id]);
      renderGarage(save, handlers);
    },
    race() { startRace(); },
  };
  renderGarage(save, handlers);
}

function toTitle() {
  state = 'title';
  stageHero();
}

/** Fill the results board from a finished race, pay the credits and close the mission sheet. */
function showResults() {
  const result = race.results();
  const completed = settleRace(save, result);
  document.getElementById('finplace').textContent = `P${result.place}`;
  document.getElementById('finlaps').textContent = `${LAPS} LAPS`;
  document.getElementById('fintime').textContent = clock(result.time);
  document.getElementById('payout').textContent = `+$${result.prize.toLocaleString('en-US')}`;
  document.getElementById('finrows').innerHTML = result.rows.map((row) => `<tr class="${row.isPlayer ? 'you' : ''}">
    <td>${row.place}</td><td>${row.name}</td><td>${row.car}</td>
    <td>${row.bestLap ? clock(row.bestLap) : '—'}</td><td>${row.total ? clock(row.total) : '—'}</td></tr>`).join('');
  document.getElementById('results').classList.add('on');
  hud.show(false);
  if (completed.length > 0) {
    hud.toast('MISSION COMPLETE', `${completed[0].title} · $${completed[0].reward}`, 6);
  }
  state = 'results';
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: 'drift', ShiftLeft: 'nitro', ShiftRight: 'nitro',
};

window.addEventListener('keydown', (event) => {
  if (KEYMAP[event.code]) { keys[KEYMAP[event.code]] = true; event.preventDefault(); }
  effects.audio.start();
  if (event.code === 'Enter') {
    if (state === 'title' || state === 'garage' || state === 'results') startRace();
  }
  if (event.code === 'KeyG' && state !== 'race') toGarage();
  if (event.code === 'KeyM' && state === 'title') toGarage();
  if (event.code === 'Escape') { if (state === 'race') { hud.show(false); toTitle(); } else if (state !== 'title') toTitle(); }
  if (event.code === 'KeyR' && state === 'race') startRace();
});

window.addEventListener('keyup', (event) => {
  if (KEYMAP[event.code]) keys[KEYMAP[event.code]] = false;
});

document.querySelectorAll('.btn').forEach((button) => {
  button.addEventListener('click', () => {
    if (button.dataset.act === 'race') startRace();
    else toGarage();
  });
});

let lastDrift = 0;
let lastNitro = false;

function step(dt) {
  if (state === 'race' && race) {
    race.update(dt, keys);
    followLights(race.player.position);
    if (race.phase === 'done') showResults();
    chase.chase(race.player, dt, race.player.offRoad);
    effects.smoke.update(dt);
    effects.skids.update(dt);
    effects.streaks.update(dt, race.player, camera);
    effects.audio.update(race.player);
    hud.update(dt);
    const speedFactor = Math.min(1, race.player.speed / race.player.topSpeed);
    document.getElementById('speedlines').style.opacity = String(Math.max(0, (speedFactor - 0.72) * 2.2));
    if (race.player.drift > 0.3 && lastDrift <= 0.3) hud.drift(Math.round(race.driftScore), race.driftChain);
    lastDrift = race.player.drift;
    if (race.player.nitroOn && !lastNitro) document.getElementById('speedlines').style.opacity = '0.85';
    lastNitro = race.player.nitroOn;
  } else {
    const car = fleet.player;
    followLights(car.position);
    chase.frame(car, dt, state === 'garage' ? 7.4 : 9.4, 2.35);
    car.syncMesh(dt);
    if (state === 'garage') car.mesh.rotation.y += dt * 0.12;
    effects.audio.update(car);
    effects.streaks.material.opacity = 0;
  }
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (frozen) { renderer.render(scene, camera); window.__shotReady = true; return; }
  step(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

/** Screenshot staging: play the race forward with a rival brain in the player's seat, then freeze. */
function stageShot(name) {
  shotName = name;
  state = 'title';
  stageHero();
  effects.audio.muted = true;
  const settle = () => { for (let i = 0; i < 40; i += 1) hud.update(0.1); };
  const run = (steps, dt = 1 / 60, pilot = null) => {
    for (let i = 0; i < steps; i += 1) {
      if (!pilot) continue;
      const input = pilot && typeof pilot.think === 'function'
        ? pilot.think(dt, race.player, race.field)
        : (pilot ?? keys);
      race.update(dt, keys, input);
      chase.chase(race.player, dt, race.player.offRoad);
      effects.smoke.update(dt);
      effects.skids.update(dt);
      effects.streaks.update(dt, race.player, camera);
      hud.update(dt);
    }
  };

  if (name === 'garage') {
    save.owned = ['kestrel', 'ronin', 'mako'];
    save.car = 'ronin';
    save.cash = 6420;
    save.upgrades.ronin = { engine: 2, tyres: 1, nitro: 3, weight: 1 };
    save.missions = {
      finish: { progress: 1, done: true }, drift: { progress: 2480, done: false },
      nitro: { progress: 7, done: false }, lap: { progress: 0, done: false },
      podium: { progress: 1, done: true },
    };
    buildFleet();
    toGarage();
    chase.orbit = 0.5;
    for (let i = 0; i < 120; i += 1) chase.frame(fleet.player, 1 / 60, 7.6, 2.5);
    frozen = true;
    window.__shotReady = true;
    return;
  }

  startRace();
  followLights(race.player.position);
  if (name === 'grid') {
    race.countdown = 2.35;
    for (let i = 0; i < 30; i += 1) {
      race.update(1 / 60, keys);
      chase.chase(race.player, 1 / 60, 0);
      hud.update(1 / 60);
    }
    hud.setLap(1);
    frozen = true;
    window.__shotReady = true;
    return;
  }

  const pilot = new RivalBrain(race.player, 0);
  race.countdown = 0;
  race.phase = 'running';
  if (name === 'finish') {
    for (let i = 0; i < 60 * 240 && race.phase !== 'done'; i += 1) run(1, 1 / 60, pilot);
    for (let i = 0; i < 30; i += 1) run(1, 1 / 60, pilot);
    settle();
    showResults();
  } else {
    // Drive until the car reaches the sweeping right-hander where the skyline opens up, so the
    // cover frame is a composed corner rather than wherever forty seconds happened to land.
    let guard = 0;
    while (race.player.progress < 0.585 && guard < 60 * 120) { run(1, 1 / 60, pilot); guard += 1; }
    // Put the tail out on the way into the corner, so the frame is caught mid-slide with the smoke
    // still rolling out of the arches and the skid marks fresh on the tarmac.
    for (let i = 0; i < 24; i += 1) run(1, 1 / 60, { throttle: 0.62, brake: 0, steer: 0.8, handbrake: i < 18 });
    settle();
  }
  frozen = true;
  window.__shotReady = true;
}

window.__apex = { scene, camera, save, get race() { return race; }, startRace, toGarage, step };

const requested = new URLSearchParams(window.location.search).get('shot');
if (requested) {
  buildFleet();
  stageShot(requested);
} else {
  buildFleet();
  toTitle();
}
requestAnimationFrame(frame);
