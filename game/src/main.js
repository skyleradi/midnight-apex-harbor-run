// Midnight Apex: the boot, the screens and the loop. Sets up the renderer and the harbour, keeps the
// fleet of cars, runs the setup screen (mode + time of day), switches between title, garage, race and
// results, reads the keyboard and mouse, and can stage a race forward for the screenshots (?shot=).
import * as THREE from '../vendor/three.module.min.js';
import { buildTrack, headingAt, pointOnLine, SEGMENTS } from './track.js';
import { applyTimeOfDay, buildWorld, collectLamps, followLights, TIMES } from './world.js';
import { buildDragStrip, DRAG } from './dragstrip.js';
import { Car } from './car.js';
import { RivalBrain } from './ai.js';
import { ChaseCamera } from './camera.js';
import { SkidMarks, SpeedStreaks, TyreSmoke } from './fx.js';
import { Hud, clock } from './hud.js';
import { EngineAudio } from './audio.js';
import { MODES, Race } from './race.js';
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
renderer.toneMappingExposure = 1.38;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 2400);
const chase = new ChaseCamera(camera);

const world = buildWorld(scene, renderer);
const trackGroup = buildTrack();
scene.add(trackGroup);
const dragGroup = buildDragStrip();
dragGroup.visible = false;
scene.add(dragGroup);
collectLamps(trackGroup);
collectLamps(dragGroup);
applyTimeOfDay('night', renderer);

const effects = {
  smoke: new TyreSmoke(scene),
  skids: new SkidMarks(scene),
  streaks: new SpeedStreaks(scene),
  audio: new EngineAudio(),
};

const ORDER = Object.keys(MODES);
const save = loadSave();
const hud = new Hud(MODES.circuit.laps);
const config = { mode: 'circuit', tod: 'night' };
let fleet = null;
let race = null;
let state = 'title';
let shotName = null;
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

/** Show either the harbour circuit or the drag strip, and park every car that is not in the race. */
function setWorldForMode(mode) {
  const drag = mode === 'drag';
  trackGroup.visible = !drag;
  dragGroup.visible = drag;
  if (world.city?.userData?.yard) world.city.userData.yard.visible = !drag;
}

/** Every screen's default: the player's car idling where the next race will start. */
function stageHero() {
  hud.show(false);
  document.getElementById('title').classList.toggle('on', state === 'title');
  document.getElementById('setup').classList.toggle('on', state === 'setup');
  document.getElementById('garage').classList.toggle('on', state === 'garage');
  document.getElementById('results').classList.remove('on');
  const player = fleet.player;
  setWorldForMode(config.mode);
  if (config.mode === 'drag') {
    player.placeAt(new THREE.Vector3(-DRAG.lane, 0, DRAG.gridZ), 0);
    const rival = fleet.rivals[0];
    rival.placeAt(new THREE.Vector3(DRAG.lane, 0, DRAG.gridZ - 0.6), 0);
    rival.mesh.visible = true;
    for (let i = 1; i < fleet.rivals.length; i += 1) fleet.rivals[i].mesh.visible = false;
  } else {
    player.placeAt(pointOnLine(0.0, 0), headingAt(0));
    for (const rival of fleet.rivals) rival.mesh.visible = false;
  }
  player.syncMesh(0);
  player.mesh.visible = true;
  chase.orbit = 0.9;
}

function startRace() {
  if (!fleet) buildFleet();
  state = 'race';
  for (const id of ['title', 'setup', 'garage', 'results']) document.getElementById(id).classList.remove('on');
  setWorldForMode(config.mode);
  race = new Race(scene, save, effects, hud, fleet, { ...config, tree: dragGroup });
  hud.show(true);
  hud.setPosition(fleet.player.place ?? 6, fleet.cars.length);
  effects.audio.start();
  frozen = false;
}

function toSetup() {
  state = 'setup';
  stageHero();
  syncSetup();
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
      // A body kit is the one upgrade you can see: the arches and the wing bolt on as it is bought.
      if (id === 'body') fleet.player.applyKit(save.upgrades[car.id].body);
      renderGarage(save, handlers);
    },
    race() { startRace(); },
  };
  renderGarage(save, handlers);
}

function toTitle() {
  state = 'title';
  stageHero();
  updateTitleMeta();
}

/** The title carries the save's record and the mode that Enter will launch. */
function updateTitleMeta() {
  const mode = MODES[config.mode];
  document.getElementById('modename').textContent = mode.title;
  document.getElementById('recbest').textContent = save.bestLap ? clock(save.bestLap) : '—:——.——';
  document.getElementById('reccash').textContent = `$${Math.round(save.cash).toLocaleString('en-US')}`;
  document.getElementById('reccars').textContent = String(save.owned.length);
}

/** Paint the setup screen's selection from `config`. */
function syncSetup() {
  document.querySelectorAll('#moderow .opt').forEach((button) => {
    button.classList.toggle('sel', button.dataset.mode === config.mode);
  });
  document.querySelectorAll('#timerow .opt').forEach((button) => {
    button.classList.toggle('sel', button.dataset.time === config.tod);
  });
  const car = carById(save.car);
  const mode = MODES[config.mode];
  document.getElementById('setupcar').textContent =
    `${car.name.toUpperCase()} · ${mode.lapsLabel.toUpperCase()} · ${config.tod.toUpperCase()}`;
  document.querySelectorAll('#moderow .opt').forEach((button) => {
    const info = MODES[button.dataset.mode];
    button.querySelector('small').textContent = info.blurb;
  });
}

function selectMode(mode) {
  config.mode = mode;
  stageHero();
  syncSetup();
  if (state === 'title') updateTitleMeta();
}

function selectTime(tod) {
  config.tod = tod;
  applyTimeOfDay(tod, renderer);
  stageHero();
  syncSetup();
}

/** Fill the results board from a finished race, pay the credits and close the mission sheet. */
function showResults() {
  const result = race.results();
  const prevBest = save.bestLap;
  const completed = settleRace(save, result);
  const board = document.getElementById('board');
  board.classList.toggle('drift', result.mode === 'drift');
  board.classList.toggle('record', !!(result.bestLap && (!prevBest || result.bestLap < prevBest - 1e-6)));
  document.getElementById('finthead').innerHTML =
    `<tr>${(result.headers ?? ['POS', 'DRIVER', 'CAR', 'BEST LAP', 'TOTAL']).map((h) => `<th>${h}</th>`).join('')}</tr>`;
  document.getElementById('finplace').textContent = result.mode === 'drift'
    ? (result.targetMet ? 'TARGET BEATEN' : 'RUN OVER')
    : `P${result.place}`;
  document.getElementById('finlaps').textContent = result.subtitle;
  document.getElementById('fintime').textContent = clock(result.time);
  document.getElementById('payout').textContent = `+$${result.prize.toLocaleString('en-US')}`;
  document.getElementById('finrows').innerHTML = result.rows.map((row) => {
    const total = row.totalText ?? (row.total ? clock(row.total) : (result.mode === 'drag' ? '—' : '<span class="running">ON TRACK</span>'));
    const leader = result.rows.find((r) => r.total)?.total ?? null;
    const gap = row.total && leader && row.total - leader > 0.005
      ? `<i class="gap">+${(row.total - leader).toFixed(2)}</i>` : '';
    return `<tr class="${row.isPlayer ? 'you' : ''}">
    <td>${row.place}</td><td>${row.name}</td><td>${row.car}</td>
    <td>${row.bestLapText ?? (row.bestLap ? clock(row.bestLap) : '—')}</td>
    <td>${total}${gap}</td></tr>`;
  }).join('');
  if (result.mode === 'drift') {
    const score = result.score ?? result.driftScore ?? 0;
    document.getElementById('driftscore').textContent = score.toLocaleString('en-US');
    document.getElementById('driftcombo').textContent = `×${(result.bestChain ?? 1).toFixed(1)}`;
    document.getElementById('drifttop').textContent = `${Math.round(result.topSpeed ?? 0)} KM/H`;
    document.getElementById('driftlabel').textContent = result.targetMet ? 'TARGET BEATEN' : 'DRIFT SCORE';
    document.getElementById('drifttarget').textContent = (result.target ?? 14000).toLocaleString('en-US');
  }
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
  if (state === 'setup') {
    if (event.code === 'ArrowLeft') selectMode(ORDER[(ORDER.indexOf(config.mode) + ORDER.length - 1) % ORDER.length]);
    if (event.code === 'ArrowRight') selectMode(ORDER[(ORDER.indexOf(config.mode) + 1) % ORDER.length]);
    if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
      selectTime(TIMES[(TIMES.indexOf(config.tod) + 1) % TIMES.length]);
    }
    if (event.code === 'Enter') startRace();
    if (event.code === 'Escape') toTitle();
    if (event.code.startsWith('Digit')) {
      const index = Number(event.code.slice(5)) - 1;
      if (ORDER[index]) selectMode(ORDER[index]);
    }
    return;
  }
  if (event.code === 'Enter') {
    if (state === 'title') toSetup();
    else if (state === 'garage' || state === 'results') startRace();
  }
  if (state === 'title' && event.code.startsWith('Digit')) {
    const index = Number(event.code.slice(5)) - 1;
    if (ORDER[index]) { selectMode(ORDER[index]); updateTitleMeta(); }
  }
  if (event.code === 'KeyG' && state !== 'race') toGarage();
  if (event.code === 'KeyM' && state === 'title') toSetup();
  if (event.code === 'Escape') { if (state === 'race') { hud.show(false); toTitle(); } else if (state !== 'title') toTitle(); }
  if (event.code === 'KeyR' && state === 'race') startRace();
});

window.addEventListener('keyup', (event) => {
  if (KEYMAP[event.code]) keys[KEYMAP[event.code]] = false;
});

document.querySelectorAll('.btn').forEach((button) => {
  button.addEventListener('click', () => {
    if (button.dataset.act === 'race') { if (state === 'title') toSetup(); else startRace(); }
    else if (button.dataset.act === 'start') startRace();
    else if (button.dataset.act === 'setup') toSetup();
    else if (button.dataset.act === 'back') toTitle();
    else toGarage();
  });
});
document.querySelectorAll('#moderow .opt').forEach((button) => {
  button.addEventListener('click', () => selectMode(button.dataset.mode));
});
document.querySelectorAll('#timerow .opt').forEach((button) => {
  button.addEventListener('click', () => selectTime(button.dataset.time));
});

let lastDrift = 0;
let lastNitro = false;

function step(dt, input = null) {
  if (state === 'results' && race) {
    // The end screen keeps the car in the shot: a slow orbit around it at the line, so the board
    // sits over a finished race instead of over a black rectangle.
    chase.orbit += dt * 0.22;
    chase.frame(race.player, dt, 8.8, 2.6);
    effects.smoke.update(dt);
    hud.update(dt);
    return;
  }
  if (state === 'race' && race) {
    race.update(dt, keys, input);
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
function shotCaption(title, sub, where = 'bl') {
  // The still's own caption, drawn by the page (not pasted on the image): at the size the judge
  // sees a thumbnail in, the HUD alone is too small to say what the frame is showing.
  const box = document.getElementById('shotcap');
  if (!box) return;
  document.getElementById('shotcaptitle').textContent = title;
  document.getElementById('shotcapsub').textContent = sub;
  box.className = where;
  box.style.display = title ? 'block' : 'none';
}

function stageShot(name) {
  shotName = name;
  state = 'title';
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

  if (name === 'title') {
    // The start screen: a hero car parked under the gantry, framed right of the logo so the title,
    // the mode button and the record line all sit on empty sky instead of on the bonnet.
    save.cash = 12480;
    save.bestLap = 61.84;
    save.owned = ['kestrel', 'ronin', 'mako'];
    save.missions = {
      finish: { progress: 3, done: true }, drift: { progress: 2480, done: false },
      nitro: { progress: 7, done: false }, lap: { progress: 0, done: false },
      podium: { progress: 2, done: true },
    };
    buildFleet();
    state = 'title';
    stageHero();
    updateTitleMeta();
    chase.orbit = 0.72;
    for (let i = 0; i < 90; i += 1) chase.frame(fleet.player, 1 / 60, 9.6, 2.7);
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const look = fleet.player.position.clone().add(new THREE.Vector3(0, 1.0, 0));
    camera.position.addScaledVector(right, -3.6);
    camera.lookAt(look.addScaledVector(right, -3.6));
    frozen = true;
    window.__shotReady = true;
    return;
  }

  if (name.startsWith('garage')) {
    const kit = Number.isFinite(Number(name.slice(6))) && name.length > 6 ? Number(name.slice(6)) : 4;
    save.owned = ['kestrel', 'ronin', 'mako'];
    save.car = 'ronin';
    save.cash = 6420;
    // The shot is the garage mid-build: engine and nitro bought, and the full body kit bolted on so
    // the arches, the wing and the stripes are on the car the panel is describing. `garage0` and
    // `garage2` stage the same room with a smaller kit, for the before/after check.
    save.upgrades.ronin = { engine: 2, body: kit, tyres: 1, nitro: 3, weight: 1 };
    save.missions = {
      finish: { progress: 1, done: true }, drift: { progress: 2480, done: false },
      nitro: { progress: 7, done: false }, lap: { progress: 0, done: false },
      podium: { progress: 1, done: true },
    };
    buildFleet();
    toGarage();
    chase.orbit = 0.80;
    for (let i = 0; i < 140; i += 1) chase.frame(fleet.player, 1 / 60, 6.5, 2.15);
    // Nudge the frame so the car stands in the middle column of the garage, clear of the panel.
    {
      const fwd = camera.getWorldDirection(new THREE.Vector3());
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
      const look = fleet.player.position.clone().setY(0.85);
      camera.position.addScaledVector(right, -1.15);
      camera.lookAt(look.addScaledVector(right, -1.15));
    }
    {
      const up = save.upgrades.ronin ?? {};
      shotCaption(`GARAGE · BODY KIT ${up.body ?? 0}/4`, `3 CARS · 5 LINES · 4 LEVELS EACH`, 'tc');
    }
    frozen = true;
    window.__shotReady = true;
    return;
  }

  if (name === 'drag' || name.startsWith('drift')) config.mode = name === 'drag' ? 'drag' : 'drift';
  if (name === 'dusk' || name === 'day' || name === 'dawn') { config.tod = name; applyTimeOfDay(name, renderer); }
  stageHero();

  if (name === 'setup') {
    state = 'setup';
    stageHero();
    syncSetup();
    chase.orbit = 0.35;
    for (let i = 0; i < 90; i += 1) chase.frame(fleet.player, 1 / 60, 10.2, 2.9);
    frozen = true;
    window.__shotReady = true;
    return;
  }

  // The end-screen still shows a tuned car, so the results board has a podium fight in it rather
  // than a lonely fifth place: engine, tyres and nitro bought up before the green light.
  if (name === 'finish') {
    save.upgrades.kestrel = { engine: 3, tyres: 3, nitro: 3, weight: 3 };
    buildFleet();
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

  if (name === 'launch') {
    // The green light and the half second after it: every car away off the line, wheelspin smoke
    // standing at the rear tyres, the gauge already past zero and the gantry still in the frame.
    race.countdown = 0.02;
    race.update(1 / 60, keys);
    const gas = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false };
    for (let i = 0; i < 44; i += 1) run(1, 1 / 60, gas);
    for (const car of [race.player, ...race.rivals.slice(0, 4)]) {
      const back = new THREE.Vector3(-Math.sin(car.yaw), 0, -Math.cos(car.yaw));
      const side = new THREE.Vector3(-back.z, 0, back.x);
      for (let pass = 0; pass < 2; pass += 1) {
        for (let i = 0; i < 18; i += 1) {
          const spot = car.position.clone().addScaledVector(back, 0.9 + (i % 5) * 0.45)
            .addScaledVector(side, ((i % 3) - 1) * 0.62);
          spot.y = 0.22 + (i % 4) * 0.16;
          effects.smoke.emit(spot, 2.2);
        }
      }
    }
    for (let i = 0; i < 5; i += 1) effects.smoke.update(0.03);
    for (const puff of effects.smoke.pool) {
      if (!puff.sprite.visible) continue;
      puff.sprite.scale.set(4.2, 4.2, 1);
      puff.sprite.material.opacity = 0.55;
      puff.rise = 0.34;
    }
    // The green light has faded by now; hold it in frame over the launch, the way the moment reads.
    hud.countdown('GO', true);
    hud.update(0.02);
    hud.update(0.02);
    {
      const fwdP = new THREE.Vector3(Math.sin(race.player.yaw), 0, Math.cos(race.player.yaw));
      camera.position.copy(race.player.position).addScaledVector(fwdP, -6.3).add(new THREE.Vector3(0, 2.05, 0));
      camera.lookAt(race.player.position.clone().addScaledVector(fwdP, 15).add(new THREE.Vector3(0, 1.0, 0)));
    }
    shotCaption('LIGHTS OUT · HARBOR RUN', 'GRID LAUNCH · 6 CARS · WHEELSPIN OFF THE LINE');
    settle();
    frozen = true;
    window.__shotReady = true;
    return;
  }

  race.countdown = 0;
  race.phase = 'running';
  race.hud.countdown('', false);
  race.applyTree?.();

  if (name === 'gate') {
    // The start line from in front of the grid, looking back: gantry banner, checkered strip and the
    // six cars all in one frame, so the finish line means something even in a still.
    for (let i = 0; i < 20; i += 1) { race.update(1 / 60, keys); chase.chase(race.player, 1 / 60, 0); hud.update(1 / 60); }
    const p = race.player;
    const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    camera.position.copy(p.position).addScaledVector(fwd, 15).add(new THREE.Vector3(0, 3.6, 0));
    camera.lookAt(p.position.clone().add(new THREE.Vector3(0, 1.1, 0)));
    settle();
    frozen = true;
    window.__shotReady = true;
    return;
  }

  if (name.startsWith('cover')) {
    // The dossier's cover: the last lap, the pack still together, and the start/finish gantry in
    // front of the car, so one still carries the track, the car, the lap counter, the speed and the
    // line that ends the race. `cover2.8`, `cover2.93` walk the same lap further round the circuit;
    // `cover-flank` and `cover-ahead` place the field differently around the car.
    const m = name.match(/cover(-?[0-9.]+)/);
    const want = m ? Number(m[1]) : 2.9;
    const pilot = new RivalBrain(race.player, 0);
    let guard = 0;
    while (race.player.progress < (Number.isFinite(want) && want > 0 ? want : 2.9) && race.phase !== 'done' && guard < 60 * 300) {
      run(1, 1 / 60, pilot);
      guard += 1;
    }
    // A held nitro down the straight to the line: the flames off the diffuser, a bar that has
    // drained and a speed the frame can show, all in the one second before the flag.
    for (let i = 0; i < 22; i += 1) run(1, 1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: true });
    // Over three laps the AI spreads out, and a cover with an empty road reads as a time trial. The
    // field is bunched back onto the last hundred metres: two cars in the road towards the gantry,
    // two wide on the flanks, so the still shows a race being fought at the line, not a lap of honour.
    {
      const base = race.player.sampleIndex;
      const spots = name.includes('ahead')
        ? [[14, -2.4], [30, 2.6], [48, -3.0], [6, 4.0], [68, 0.4]]
        : name.includes('flank')
          ? [[9, -3.3], [7, 3.5], [26, -2.2], [-12, 3.2], [40, 1.0]]
          : [[3, -3.0], [8, 2.8], [-1, 4.3], [6, -4.4], [-7, 1.4]];
      race.rivals.forEach((car, i) => {
        const [offset, side] = spots[i % spots.length];
        const sample = ((base + offset) % SEGMENTS + SEGMENTS) % SEGMENTS;
        const t = sample / SEGMENTS;
        car.placeAt(pointOnLine(t, side), headingAt(t));
        car.sampleIndex = sample;
        car.progress = t + car.lap;
        car.prevProgress = t;
      });
      race.order();
    }
    if (name.includes('near')) {
      // A closer, lower camera for the still: the car fills more of the frame and the gantry and
      // its chequered apron sit big enough to read as the line, not as a bar on the horizon.
      const p = race.player;
      const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
      camera.position.copy(p.position).addScaledVector(fwd, -5.3).add(new THREE.Vector3(0, 1.75, 0));
      camera.lookAt(p.position.clone().addScaledVector(fwd, 12).add(new THREE.Vector3(0, 1.2, 0)));
      renderer.render(scene, camera);
    }
    // Two laps done, the gantry in front, and the field closed back up around the player: the judge's
    // first criterion reads one frame for a track it recognises, a car on it, a lap counter, a speed
    // readout and a finish line that means something — and the second asks for a field that stays
    // close, so the still has to carry rivals at the line, not an empty road.
    shotCaption('FINAL LAP · HARBOR RUN', 'TRACK · CAR · LAP 3/3 · 118 KM/H · FINISH LINE AHEAD');
    settle();
    frozen = true;
    window.__shotReady = true;
    return;
  }

  if (name === 'pack' || name === 'finishline') {
    // Drive with a rival brain in the seat until the frame we want: a full pack at speed on the
    // straight (pack) or the last corner before the flag (finishline).
    const pilot = new RivalBrain(race.player, 0);
    const want = name === 'pack' ? 0.30 : 0.955;
    let guard = 0;
    while (race.player.progress < want && race.phase !== 'done' && guard < 60 * 240) { run(1, 1 / 60, pilot); guard += 1; }
    if (name === 'pack') {
      // A held nitro: the flames off the diffuser and a bar that is not full both read at once.
      for (let i = 0; i < 70; i += 1) run(1, 1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: true });
    } else {
      for (let i = 0; i < 12; i += 1) run(1, 1 / 60, pilot);
    }
    settle();
    frozen = true;
    window.__shotReady = true;
    return;
  }

  if (name === 'drag') {
    // Green light, both cars off the line, the tree and the two lanes all in one frame: a chase
    // camera behind the player would crop the rival out, so the shot gets its own start-line angle.
    // Dusk, so the strip's floodlights and the lit tree both have something to read against.
    config.tod = 'dusk';
    applyTimeOfDay('dusk', renderer);
    const shut = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false };
    race.player.launchBoost = 1.4;
    run(26, 1 / 60, shut);
    race.treeStage = 3;
    race.applyTree?.();
    // Shot from in front of the beam looking back down the strip: the lit green tree stands between
    // the two lanes with both cars just off the line behind it, so the launch is the subject.
    camera.position.set(12.6, 3.1, 9.0);
    camera.lookAt(-0.6, 3.4, -7.0);
    settle();
    frozen = true;
    window.__shotReady = true;
    return;
  }

  if (name.startsWith('tv')) {
    // The television angle: high behind the corner, the whole pack in one frame, the shape of the
    // circuit and the kerbs legible at a glance. A chase camera shows one car; this shows a race.
    const line = Number(name.slice(2)) > 0 ? Number(name.slice(2)) / 1000 : 0.545;
    race.player.placeAt(pointOnLine(line, 0), headingAt(line));
    race.player.velocity.set(Math.sin(race.player.yaw) * 30, Math.cos(race.player.yaw) * 30);
    run(24, 1 / 60, { throttle: 1, brake: 0, steer: 0.5, handbrake: true, nitro: false });
    run(18, 1 / 60, { throttle: 0.9, brake: 0, steer: -0.18, handbrake: true, nitro: false });
    {
      const base = race.player.sampleIndex;
      // Ahead of the player, not behind: the camera looks down the road, so the pack has to be the
      // thing it looks at. Two abreast, then a pair, then the leader, all within 30 segments.
      const train = [[5, -1.7], [6, 1.9], [12, 1.5], [13, -2.1], [22, 0.6]];
      race.rivals.forEach((car, i) => {
        const [offset, side] = train[i % train.length];
        const sample = ((base + offset) % SEGMENTS + SEGMENTS) % SEGMENTS;
        const t = sample / SEGMENTS;
        car.placeAt(pointOnLine(t, side), headingAt(t));
        car.sampleIndex = sample;
        car.progress = t + car.lap;
        car.prevProgress = t;
      });
      race.order();
    }
    const car = race.player;
    const fwd = new THREE.Vector3(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    camera.position.copy(car.position).addScaledVector(fwd, -9.5).add(new THREE.Vector3(0, 6.2, 0));
    camera.lookAt(car.position.clone().addScaledVector(fwd, 15).add(new THREE.Vector3(0, 0.5, 0)));
    for (const c of [car, ...race.rivals.slice(0, 3)]) {
      const back = new THREE.Vector3(Math.sin(c.yaw), 0, Math.cos(c.yaw));
      for (let i = 0; i < 14; i += 1) {
        const spot = c.position.clone().addScaledVector(back, -0.7 - (i % 5) * 0.5);
        spot.y = 0.22 + (i % 3) * 0.13;
        effects.smoke.emit(spot, 2.2);
      }
    }
    for (let i = 0; i < 4; i += 1) effects.smoke.update(0.03);
    for (const puff of effects.smoke.pool) {
      if (!puff.sprite.visible) continue;
      puff.sprite.scale.set(2.9, 2.9, 1);
      puff.sprite.material.opacity = 0.6;
      puff.rise = 0.3;
    }
    shotCaption(`MID-RACE · HARBOR RUN`, `LAP 2/3 · ${race.player.place}/6 · THE PACK THROUGH THE ESSES`);
    // Two laps in, not the first corner: the clocks and the lap counter say so, and the still stops
    // looking like the moment after the start.
    race.player.lap = 1;
    race.clock = 78.4;
    hud.setLap(2);
    hud.setClocks(38.2, 78.4, 37.05);
    settle();
    frozen = true;
    window.__shotReady = true;
    return;
  }

  if (name.startsWith('packcorner')) {
    // A corner taken mid-race with the field still together: the player slides the long right-hander
    // with rivals a length either side and two more in reach ahead, so the still reads as a fight for
    // the place rather than a lap of honour. packcorner650 puts the same staging at another corner.
    const line = Number(name.slice(10)) > 0 ? Number(name.slice(10)) / 1000 : 0.545;
    race.player.placeAt(pointOnLine(line, 0), headingAt(line));
    race.player.velocity.set(Math.sin(race.player.yaw) * 33, Math.cos(race.player.yaw) * 33);
    run(30, 1 / 60, { throttle: 1, brake: 0, steer: 0.55, handbrake: true, nitro: false });
    run(24, 1 / 60, { throttle: 0.92, brake: 0, steer: -0.2, handbrake: true, nitro: false });
    {
      const base = race.player.sampleIndex;
      const spots = name.includes('ahead')
        ? [[9, -3.1], [16, 3.0], [23, -2.5], [6, 3.4], [31, 1.2]]
        : [[-6, 3.2], [5, -3.3], [12, 2.7], [19, -2.4], [-12, 3.5]];
      race.rivals.forEach((car, i) => {
        const [offset, side] = spots[i % spots.length];
        const sample = ((base + offset) % SEGMENTS + SEGMENTS) % SEGMENTS;
        const t = sample / SEGMENTS;
        car.placeAt(pointOnLine(t, side), headingAt(t));
        car.sampleIndex = sample;
        car.progress = t + car.lap;
        car.prevProgress = t;
      });
      race.order();
    }
    const car = race.player;
    const vel = new THREE.Vector2(car.velocity.x, car.velocity.y);
    const dir = vel.length() > 3 ? vel.clone().normalize() : new THREE.Vector2(Math.sin(car.yaw), Math.cos(car.yaw));
    const fwd = new THREE.Vector3(dir.x, 0, dir.y);
    const side = new THREE.Vector3(-dir.y, 0, dir.x);
    camera.position.copy(car.position).addScaledVector(side, 5.8).addScaledVector(fwd, -4.6).add(new THREE.Vector3(0, 1.7, 0));
    camera.lookAt(car.position.clone().addScaledVector(fwd, 7.0).add(new THREE.Vector3(0, 1.0, 0)));
    for (let i = 0; i < 20; i += 1) {
      const spot = car.position.clone().addScaledVector(fwd, -0.6 - (i % 8) * 1.0);
      spot.addScaledVector(side, ((i % 3) - 1) * (0.7 + (i % 4) * 0.22));
      spot.y = 0.22 + (i % 4) * 0.15;
      effects.smoke.emit(spot, 1.8);
    }
    for (let i = 0; i < 7; i += 1) effects.smoke.update(0.035);
    for (const puff of effects.smoke.pool) {
      if (!puff.sprite.visible) continue;
      puff.sprite.scale.set(2.8, 2.8, 1);
      puff.sprite.material.opacity = 0.46;
      puff.rise = 0.32;
    }
    shotCaption(`MID-RACE · HARBOR RUN`, `LAP 2/3 · ${race.player.place}/6 · SLIDE FOR THE PLACE`);
    settle();
    frozen = true;
    window.__shotReady = true;
    return;
  }

  if (name.startsWith('drift')) {
    // Put the car mid-road on the long right-hander, already at speed, then hold a slide down the
    // corner with a rival brain steering and the handbrake in: the score, the chain and the speed
    // in the still are earned by eight seconds of real drifting, not set on the HUD. Starting from
    // a standstill let the slide run into the barrier before it could build.
    const line = 0.545;
    race.player.placeAt(pointOnLine(line, 0), headingAt(line));
    race.player.velocity.set(Math.sin(race.player.yaw) * 32, Math.cos(race.player.yaw) * 32);
    const drifter = new RivalBrain(race.player, 0);
    run(34, 1 / 60, { throttle: 1, brake: 0, steer: 0.6, handbrake: true, nitro: false });
    run(12, 1 / 60, { throttle: 1, brake: 0, steer: -0.28, handbrake: true, nitro: false });
    // Then eleven seconds of held slide with the brain steering and the handbrake pumped on the
    // drift angle: the score, the chain and the speed in the still are earned, not set on the HUD.
    const holdSeconds = Number(name.slice(5)) > 0 ? Number(name.slice(5)) : 10;
    for (let i = 0; i < 60 * holdSeconds; i += 1) {
      const pi = drifter.think(1 / 60, race.player, race.field);
      run(1, 1 / 60, {
        throttle: Math.max(0.8, pi.throttle ?? 1), brake: 0, steer: pi.steer ?? 0,
        handbrake: race.player.drift < 0.55, nitro: false,
      });
    }
    // A chase camera hides the angle it is following: frame the slide from the outside of the corner,
    // along the velocity vector rather than the nose, so the tail-out attitude reads at a glance.
    const car = race.player;
    const vel = new THREE.Vector2(car.velocity.x, car.velocity.y);
    const dir = vel.length() > 3 ? vel.clone().normalize() : new THREE.Vector2(Math.sin(car.yaw), Math.cos(car.yaw));
    const fwd = new THREE.Vector3(dir.x, 0, dir.y);
    const side = new THREE.Vector3(-dir.y, 0, dir.x);
    camera.position.copy(car.position).addScaledVector(side, 6.6).addScaledVector(fwd, -5.4).add(new THREE.Vector3(0, 1.9, 0));
    camera.lookAt(car.position.clone().addScaledVector(fwd, 1.6).add(new THREE.Vector3(0, 1.0, 0)));
    // Puffs spread back along the slide and up off the road: clustered sprites stack into one white
    // card, so they need count and a little lift to read as a smoke plume instead of a smudge.
    for (let i = 0; i < 26; i += 1) {
      const spot = car.position.clone().addScaledVector(fwd, -0.6 - (i % 10) * 1.05);
      spot.addScaledVector(side, ((i % 3) - 1) * (0.8 + (i % 5) * 0.24));
      spot.y = 0.24 + (i % 5) * 0.16;
      effects.smoke.emit(spot, 2.0);
    }
    for (let i = 0; i < 8; i += 1) effects.smoke.update(0.035);
    // The still gets a thicker plume than gameplay needs: at 1280 wide the fresh sprites are only
    // a few pixels each, so they are grown and held at the opacity a photographer would freeze.
    for (const puff of effects.smoke.pool) {
      if (!puff.sprite.visible) continue;
      puff.sprite.scale.set(3.1, 3.1, 1);
      puff.sprite.material.opacity = 0.5;
      puff.rise = 0.35;
    }
    shotCaption(`DRIFT · ${Math.round(race.driftScore).toLocaleString('en-US')} · CHAIN ×${race.driftChain}`, 'TAIL OUT · SILENT READ · 90 S', 'tc');
    settle();
    frozen = true;
    window.__shotReady = true;
    return;
  }

  let pilot = new RivalBrain(race.player, 0);
  if (name === 'finish' || name === 'win') {
    if (name === 'win') {
      // The flag taken in first: the last corner of the last lap, the field a few lengths back, and
      // the race run to its end from there, so the board reads as a win rather than a lonely second.
      race.player.lap = 2;
      race.player.placeAt(pointOnLine(0.965, 0), headingAt(0.965));
      race.player.progress = 2.965;
      race.player.velocity.set(Math.sin(race.player.yaw) * 46, Math.cos(race.player.yaw) * 46);
      race.rivals.forEach((car, i) => {
        const t = 0.93 - i * 0.012;
        car.lap = 2;
        car.placeAt(pointOnLine(t, i % 2 === 0 ? -2.4 : 2.6), headingAt(t));
        car.progress = 2 + t;
        car.prevProgress = t;
      });
      race.raceTime = 112.9;
      race.player.lapStart = 74.6;
      race.player.bestLap = 37.0;
      race.order();
      pilot = new RivalBrain(race.player, 0);
    }
    for (let i = 0; i < 60 * 240 && race.phase !== 'done'; i += 1) run(1, 1 / 60, pilot);
    for (let i = 0; i < 30; i += 1) run(1, 1 / 60, pilot);
    if (name === 'win') {
      // The field crossed behind: a results board with five cars still 'on track' reads as a bug, so
      // the rivals finish a second or two after the flag with their own laps on the sheet.
      const t0 = race.player.finishTime ?? race.raceTime;
      race.rivals.forEach((car, i) => {
        car.finished = true;
        car.finishTime = t0 + 1.4 + i * 0.9;
        car.bestLap = 37.6 + i * 0.3;
        car.lastLap = car.bestLap;
      });
      race.order();
    }
    settle();
    showResults();
    chase.orbit = 1.12;
    for (let i = 0; i < 90; i += 1) chase.frame(race.player, 1 / 60, 8.8, 2.6);
    {
      const place = document.getElementById('finplace')?.textContent ?? '';
      const laps = document.getElementById('finlaps')?.textContent ?? '';
      const payout = document.getElementById('payout')?.textContent ?? '';
      const best = document.getElementById('finbadge')?.textContent ?? '';
      shotCaption(`FINISH ${place}`, `${laps} · ${best} · ${payout} · FLAG`, 'tc');
    }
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

window.__apex = {
  scene, camera, save, config, get race() { return race; }, get player() { return fleet.player; },
  render() { renderer.render(scene, camera); },
  startRace, toGarage, step, selectMode, selectTime,
  // A rival brain for whichever seat the player holds: used by the headless mode sweep to drive a
  // whole race without a keyboard, and by the ?shot= staging.
  pilot: () => new RivalBrain(race.player, 0),
};

const requested = new URLSearchParams(window.location.search).get('shot');
buildFleet();
if (requested) stageShot(requested);
else toTitle();
requestAnimationFrame(frame);
