// The driver's screen: lap and position, lap and race clocks, the speed and gear, the nitro bottle,
// the minimap of the circuit's shape, the countdown, drift shouts and the results board. It only reads
// the race; the race never reads it.
import { minimapPath } from './track.js';

const pad = (value, width = 2) => String(value).padStart(width, '0');

/** Race time as m:ss.hh, the way a stopwatch reads. */
export function clock(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.--';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${pad(Math.floor(rest))}.${pad(Math.floor((rest % 1) * 100))}`;
}

export class Hud {
  constructor(laps) {
    this.laps = laps;
    this.root = document.getElementById('hud');
    this.lapBig = document.getElementById('lapbig');
    this.posLine = document.getElementById('posline');
    this.lapTime = document.getElementById('laptime');
    this.raceTime = document.getElementById('racetime');
    this.bestLap = document.getElementById('bestlap');
    this.speed = document.getElementById('speed');
    this.gear = document.getElementById('gear');
    this.rpm = document.getElementById('rpmfill');
    this.nitro = document.getElementById('nitrofill');
    this.nitroVal = document.getElementById('nitroval');
    this.nitroBar = document.getElementById('nitrobar');
    this.count = document.getElementById('countdown');
    this.bannerEl = document.getElementById('banner');
    this.driftEl = document.getElementById('driftpop');
    this.toastEl = document.getElementById('toast');
    this.canvas = document.getElementById('minimapcv');
    this.ctx = this.canvas.getContext('2d');
    this.orderList = document.getElementById('orderlist');
    this.path = minimapPath();
    this.scoreNum = document.getElementById('scorenum');
    this.scoreMeta = document.getElementById('scoremeta');
    this.dragDist = document.getElementById('dragdist');
    this.dragMax = document.getElementById('dragmax');
    this.dragEt = document.getElementById('draget');
    this.driftTimer = 0;
    this.toastTimer = 0;
    this.bannerTimer = 0;
    this.countTimer = 0;
    this.lastDrift = 0;
    this.mode = 'circuit';
  }

  show(on) { this.root.classList.toggle('on', on); }

  /** Set the screen up for one mode: which panels exist and what the clocks are called. */
  configure(mode, laps, target) {
    this.mode = mode;
    this.laps = laps;
    this.target = target ?? 0;
    this.root.classList.toggle('drift', mode === 'drift');
    this.root.classList.toggle('drag', mode === 'drag');
    this.root.classList.toggle('solo', mode === 'timeattack' || mode === 'drift');
    document.getElementById('tlab1').textContent = mode === 'drift' ? 'RUN' : (mode === 'drag' ? 'DIST' : 'LAP');
    document.getElementById('tlab2').textContent = mode === 'drift' ? 'LEFT' : 'RACE';
    if (mode === 'drag') {
      this.setLapBig('QUARTER<small>MILE</small>');
      this.posLine.innerHTML = '402 METRES';
    } else if (mode === 'drift') {
      this.setLapBig(`TIME<small>${Math.ceil(90)}s</small>`);
      this.posLine.innerHTML = `TARGET <b>${this.target.toLocaleString('en-US')}</b>`;
    }
  }

  setLapBig(html) { this.lapBig.innerHTML = html; }

  setScore(score, chain, target) {
    if (this.mode !== 'drift' && this.mode !== 'circuit' && this.mode !== 'sprint') return;
    this.scoreNum.textContent = score.toLocaleString('en-US');
    this.scoreMeta.textContent = target > 0
      ? `DRIFT · TARGET ${target.toLocaleString('en-US')} · ×${chain}`
      : `DRIFT · ×${chain}`;
  }

  setDrag(distance, et, total) {
    this.dragDist.textContent = String(Math.round(distance));
    this.dragMax.textContent = String(total);
    this.dragEt.textContent = clock(et);
  }

  setLap(lap) { this.lapBig.innerHTML = `LAP ${Math.min(lap, this.laps)}<small>/${this.laps}</small>`; }

  setPosition(place, field) { this.posLine.innerHTML = `POSITION <b>${place}</b> / ${field}`; }

  /**
   * The field, top to bottom, as the race orders it: place, driver, and the gap to the leader.
   * Gaps come from the same progress the places do, turned into seconds with the pace the race has
   * run so far, so a still shows a pack rather than six unrelated dots.
   */
  setOrder(ranked, player, secondsPerLap) {
    if (!this.orderList) return;
    if (this.mode !== 'circuit' && this.mode !== 'sprint') { this.orderList.innerHTML = ''; return; }
    const pace = Number.isFinite(secondsPerLap) && secondsPerLap > 0 ? secondsPerLap : 42;
    const leader = ranked[0];
    let html = '';
    ranked.forEach((car, index) => {
      let gap = '—';
      if (index > 0) {
        const behind = Math.max(0, leader.progress - car.progress) * pace;
        gap = car.finished ? 'FIN' : `+${behind < 10 ? behind.toFixed(1) : behind.toFixed(0)}`;
      }
      const me = car === player ? ' me' : '';
      const nm = (car.name ?? '').slice(0, 7).toUpperCase();
      html += `<div class="row${me}"><span class="pl">${index + 1}</span>`
        + `<span class="nm">${nm}</span><span class="gp">${gap}</span></div>`;
    });
    this.orderList.innerHTML = html;
  }

  setClocks(lapTime, raceTime, best) {
    this.lapTime.textContent = clock(lapTime);
    this.raceTime.textContent = clock(raceTime);
    this.bestLap.textContent = clock(best);
  }

  setSpeed(kmh, gear, rpm, nitro, boosting = false) {
    this.speed.innerHTML = `${Math.round(kmh)}<small>KM/H</small>`;
    this.gear.textContent = gear;
    this.rpm.style.right = `${100 - Math.round(rpm * 100)}%`;
    this.nitro.style.transform = `scaleX(${Math.max(0, Math.min(1, nitro / 100))})`;
    if (this.nitroVal) this.nitroVal.textContent = `${Math.round(Math.max(0, Math.min(100, nitro)))}%`;
    if (this.nitroBar) this.nitroBar.classList.toggle('live', Boolean(boosting) || nitro > 92);
  }

  countdown(text, isGo = false) {
    this.count.textContent = text;
    this.count.classList.toggle('go', isGo);
    this.count.style.opacity = '1';
    this.countTimer = 1;
  }

  banner(text, seconds = 2.4) {
    this.bannerEl.textContent = text;
    this.bannerEl.style.opacity = '1';
    this.bannerTimer = seconds;
  }

  drift(points, chain = 1) {
    this.driftEl.innerHTML = `${points}<small>DRIFT &times;${chain}</small>`;
    this.driftEl.style.opacity = '1';
    this.driftEl.style.transform = 'translate(-50%, 0) scale(1.06)';
    this.driftTimer = 1.1;
  }

  toast(title, message, seconds = 4.5) {
    this.toastEl.innerHTML = `<b>${title}</b>${message}`;
    this.toastEl.style.opacity = '1';
    this.toastTimer = seconds;
  }

  update(dt) {
    if (this.countTimer > 0) {
      this.countTimer -= dt;
      if (this.countTimer <= 0.35) this.count.style.opacity = '0';
      this.count.style.transform = `scale(${1 + (1 - Math.min(1, this.countTimer)) * 0.12})`;
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerEl.style.opacity = '0';
    }
    if (this.driftTimer > 0) {
      this.driftTimer -= dt;
      if (this.driftTimer <= 0) this.driftEl.style.opacity = '0';
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.style.opacity = '0';
    }
  }

  /** The circuit, flat, with a dot for every car and the player larger and warm. */
  drawMap(cars, player, hidden = false) {
    if (hidden || this.canvas.offsetParent === null) return;
    const ctx = this.ctx;
    const size = this.canvas.width;
    const margin = 26;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(margin, margin);
    const scale = (size - margin * 2);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    this.path.forEach((point, index) => {
      const x = point.x * scale;
      const y = point.y * scale;
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(53,240,255,.85)';
    ctx.lineWidth = 9;
    ctx.shadowColor = 'rgba(53,240,255,.9)';
    ctx.shadowBlur = 16;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(6,12,20,.9)';
    ctx.lineWidth = 4;
    ctx.stroke();

    // The start/finish, as a short white tick at the first point.
    const startPoint = this.path[0];
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(startPoint.x * scale - 4, startPoint.y * scale - 4, 8, 8);

    for (const car of cars) {
      const x = car.mapX * scale;
      const y = car.mapY * scale;
      const isPlayer = car === player;
      ctx.beginPath();
      ctx.arc(x, y, isPlayer ? 7 : 4.4, 0, Math.PI * 2);
      ctx.fillStyle = isPlayer ? '#ffb340' : (car.dotColour ?? '#ff3d9a');
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = isPlayer ? 14 : 6;
      ctx.fill();
    }
    ctx.restore();
  }
}
