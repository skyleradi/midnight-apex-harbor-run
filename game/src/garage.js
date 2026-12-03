// The garage between races: three cars with their own silhouettes and handling, four upgrade paths
// that spend the credits a race pays, and the mission board that keeps a night's work moving. The
// save lives in localStorage; nothing here needs the network.
export const CARS = [
  {
    id: 'kestrel', name: 'KESTREL GT', style: 'coupe', price: 0, driver: 'YOU',
    colour: 0x2ec8e6, accent: 0x9ff6ff,
    desc: 'Balanced street coupe. Forgiving on the brakes, quick to point in.',
    stats: { topSpeed: 52, accel: 13.6, grip: 9.2 },
  },
  {
    id: 'ronin', name: 'RONIN 88', style: 'muscle', price: 1400, driver: 'YOU',
    colour: 0xff3560, accent: 0xff9ab5,
    desc: 'Long-geared muscle car. Uncatchable on the straights, heavy in the esses.',
    stats: { topSpeed: 57.5, accel: 12.0, grip: 7.7 },
  },
  {
    id: 'mako', name: 'MAKO RS', style: 'hatch', price: 2200, driver: 'YOU',
    colour: 0x8bff6a, accent: 0xd8ffb8,
    desc: 'Lightweight hatch. Changes direction like a kart; tops out early.',
    stats: { topSpeed: 49.5, accel: 15.8, grip: 10.7 },
  },
];

/** The five rivals, each a name, a silhouette and a colour the minimap can tell apart. */
export const RIVALS = [
  { name: 'VEX', car: 'TEMPEST', style: 'muscle', colour: 0x8a4bff, accent: 0xc7a8ff, dotColour: '#8a4bff', stats: { topSpeed: 55, accel: 12.6, grip: 8.6 } },
  { name: 'JUNO', car: 'COMET', style: 'hatch', colour: 0xffa02e, accent: 0xffd49a, dotColour: '#ffa02e', stats: { topSpeed: 51, accel: 14.4, grip: 9.6 } },
  { name: 'RAZOR', car: 'DAGGER', style: 'coupe', colour: 0x3d7bff, accent: 0xa8c4ff, dotColour: '#3d7bff', stats: { topSpeed: 54, accel: 13.2, grip: 9.4 } },
  { name: 'NIKA', car: 'HALCYON', style: 'hatch', colour: 0xff4fa8, accent: 0xffb3d8, dotColour: '#ff4fa8', stats: { topSpeed: 50, accel: 14.8, grip: 10.0 } },
  { name: 'SABLE', car: 'SHRIKE', style: 'muscle', colour: 0x9aa6b4, accent: 0xdfe7ef, dotColour: '#9aa6b4', stats: { topSpeed: 56, accel: 12.4, grip: 8.4 } },
];

export const UPGRADES = [
  { id: 'engine', name: 'ENGINE', note: 'top speed', prices: [500, 950, 1500, 2300] },
  { id: 'body', name: 'BODY KIT', note: 'aero · grip', prices: [600, 1150, 1800, 2700] },
  { id: 'tyres', name: 'TYRES', note: 'grip', prices: [450, 850, 1350, 2100] },
  { id: 'nitro', name: 'NITRO', note: 'bottle', prices: [400, 800, 1300, 2000] },
  { id: 'weight', name: 'WEIGHT', note: 'acceleration', prices: [550, 1000, 1600, 2400] },
];

export const MISSIONS = [
  { id: 'finish', title: 'First across the line', desc: 'Finish a 3-lap race', goal: 1, reward: 350, unit: '' },
  { id: 'drift', title: 'Slide city', desc: 'Score 2,500 drift points in one race', goal: 2500, reward: 450, unit: ' pts' },
  { id: 'nitro', title: 'Bottle fed', desc: 'Fire the nitro 10 times in one race', goal: 10, reward: 400, unit: '' },
  { id: 'lap', title: 'Harbor record', desc: 'Set a lap under 1:02.00', goal: 62, reward: 700, unit: 's' },
  { id: 'podium', title: 'Podium finish', desc: 'Finish in the top three', goal: 1, reward: 600, unit: '' },
];

const SAVE_KEY = 'midnight-apex-save-v1';

export function freshSave() {
  return {
    cash: 900,
    car: 'kestrel',
    owned: ['kestrel'],
    upgrades: { kestrel: {}, ronin: {}, mako: {} },
    missions: {},
    bestLap: null,
    races: 0,
  };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return freshSave();
    const save = { ...freshSave(), ...JSON.parse(raw) };
    for (const car of CARS) {
      save.upgrades[car.id] = save.upgrades[car.id] ?? {};
    }
    return save;
  } catch {
    return freshSave();
  }
}

export function storeSave(save) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* a private window may refuse; the night still runs */ }
}

export function carById(id) {
  return CARS.find((car) => car.id === id) ?? CARS[0];
}

export function upgradeLevel(save, carId, upgradeId) {
  return save.upgrades?.[carId]?.[upgradeId] ?? 0;
}

export function nextPrice(save, carId, upgradeId) {
  const def = UPGRADES.find((upgrade) => upgrade.id === upgradeId);
  const level = upgradeLevel(save, carId, upgradeId);
  return level >= def.prices.length ? null : def.prices[level];
}

/** Credits for a finish: every place pays, the win pays best. */
export function prizeFor(place) {
  return 320 + Math.max(0, 7 - place) * 130;
}

/**
 * Fold one race into the save: credits, best lap, mission progress. Returns the missions that just
 * completed, so the race screen can shout about them.
 */
export function settleRace(save, result) {
  save.cash += result.prize;
  save.races += 1;
  if (result.bestLap && (!save.bestLap || result.bestLap < save.bestLap)) save.bestLap = result.bestLap;
  const completed = [];
  const bump = (id, value) => {
    const def = MISSIONS.find((mission) => mission.id === id);
    const state = save.missions[id] ?? { progress: 0, done: false };
    if (state.done) return;
    state.progress = Math.max(state.progress, value);
    if (state.progress >= def.goal) {
      state.done = true;
      save.cash += def.reward;
      completed.push(def);
    }
    save.missions[id] = state;
  };
  bump('finish', 1);
  bump('drift', result.driftScore ?? 0);
  bump('nitro', result.nitroUses ?? 0);
  if (result.bestLap) bump('lap', result.bestLap <= 62 ? 62 : 0);
  bump('podium', result.place <= 3 ? 1 : 0);
  storeSave(save);
  return completed;
}

/** Draw the garage panels from the save and wire the buttons the player can press. */
export function renderGarage(save, handlers) {
  const cash = document.getElementById('cash');
  cash.innerHTML = `$${save.cash.toLocaleString('en-US')}<small>CREDITS</small>`;

  const list = document.getElementById('carlist');
  list.innerHTML = CARS.map((car) => {
    const owned = save.owned.includes(car.id);
    const selected = save.car === car.id;
    const bars = [
      ['SPD', car.stats.topSpeed / 60],
      ['ACC', car.stats.accel / 17],
      ['GRP', car.stats.grip / 11.5],
    ].map(([label, value]) => `<div class="bar"><i style="width:${Math.round(Math.min(1, value) * 100)}%"></i></div>`).join('');
    return `<div class="car ${selected ? 'sel' : ''}" data-car="${car.id}">
      <div class="nm">${car.name}<i>${owned ? (selected ? 'IN USE' : 'OWNED') : `$${car.price.toLocaleString('en-US')}`}</i></div>
      <div class="ds">${car.desc}</div>${bars}
    </div>`;
  }).join('');
  list.querySelectorAll('[data-car]').forEach((node) => {
    node.addEventListener('click', () => handlers.selectCar(node.dataset.car));
  });

  const upgrades = document.getElementById('upgrades');
  const car = carById(save.car);
  upgrades.innerHTML = `<h2 style="margin-top:22px">UPGRADES — ${car.name}</h2>` + UPGRADES.map((upgrade) => {
    const level = upgradeLevel(save, car.id, upgrade.id);
    const price = nextPrice(save, car.id, upgrade.id);
    const pips = upgrade.prices.map((_, index) => `<i class="${index < level ? 'f' : ''}"></i>`).join('');
    return `<div class="up"><span class="lb">${upgrade.name}<span style="color:#6f95a8"> · ${upgrade.note}</span></span>
      <span class="pips">${pips}</span>
      <button data-up="${upgrade.id}" ${price === null || save.cash < price ? 'disabled' : ''}>${price === null ? 'MAX' : `$${price}`}</button></div>`;
  }).join('');
  upgrades.querySelectorAll('[data-up]').forEach((node) => {
    node.addEventListener('click', () => handlers.upgrade(node.dataset.up));
  });

  const ms = document.getElementById('mslist');
  ms.innerHTML = MISSIONS.map((mission) => {
    const state = save.missions[mission.id] ?? { progress: 0, done: false };
    const shown = mission.unit === 's' ? (state.done ? 'set' : `${mission.goal.toFixed(2)} target`) : `${Math.min(state.progress, mission.goal).toLocaleString('en-US')} / ${mission.goal.toLocaleString('en-US')}${mission.unit}`;
    return `<div class="ms ${state.done ? 'done' : ''}">
      <div class="t">${mission.title}</div>
      <div class="p">${mission.desc}</div>
      <div class="r">${state.done ? 'COMPLETE' : `$${mission.reward}`} · ${shown}</div></div>`;
  }).join('');

  // The build plate under the car: the kit and the tune in words, so the garage reads as a garage
  // at a glance and not just as a car in the rain.
  const lv = (id) => upgradeLevel(save, car.id, id);
  const kit = lv('body');
  const kitName = kit === 0 ? 'STOCK' : kit >= 4 ? 'WIDEBODY · WORKS' : `WIDEBODY LV${kit}`;
  const hub = document.getElementById('hubcar');
  hub.innerHTML = `${car.name} — <b>${kitName}</b>`;
  document.getElementById('hubsub').textContent =
    `ENGINE ${lv('engine')}/4 · AERO ${kit}/4 · TYRES ${lv('tyres')}/4 · NITRO ${lv('nitro')}/4 · WEIGHT ${lv('weight')}/4`;
  document.getElementById('garagenote').textContent = 'ENTER — RACE · ESC — TITLE';
}
