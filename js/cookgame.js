// Cooking minigames for "The Recipe" memory: wash the chickens, mix Mamá's rub,
// set the oven, and (during dinner) pull the chicken out when it is golden.
// Each game is a promise-returning overlay; Max (Mateo) talks while you work.
import { sfx } from './sfx.js';

const W = 720, H = 380;
const bg = new URLSearchParams(location.search).has('bgtest');
const tick = bg ? (f) => setTimeout(() => f(performance.now()), 16) : requestAnimationFrame;
const rnd = (a, b) => a + Math.random() * (b - a);

let cur = null;   // { root, resolve, dead }

// Close any running minigame (called when a scene/convo is taken away).
export function abortCook() {
  if (!cur) return;
  const c = cur; cur = null; c.dead = true;
  c.cleanup?.(); c.root.remove(); c.resolve(null);
}

function open(step, title, hint, resolve) {
  abortCook();
  try { document.exitPointerLock?.(); } catch { /* ignore */ }
  const root = document.createElement('div');
  root.id = 'cook';
  root.innerHTML = `<div class="ck-card">
    <div class="ck-head"><span class="ck-step">${step}</span><b>${title}</b></div>
    <div class="ck-hint"></div>
    <div class="ck-body"></div>
    <div class="ck-talk"><b></b><span></span></div>
  </div>`;
  document.body.appendChild(root);
  const c = { root, resolve, dead: false, cleanup: null,
    body: root.querySelector('.ck-body'),
    hint(t) { root.querySelector('.ck-hint').textContent = t; },
    say(name, text) {
      const el = root.querySelector('.ck-talk');
      el.querySelector('b').textContent = name ? `${name}:` : '';
      el.querySelector('span').textContent = text.replace(/\*/g, '');
      el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    },
    finish(v, delay = 1.6) {
      if (c.dead) return; c.dead = true;
      setTimeout(() => { c.cleanup?.(); root.classList.add('out'); setTimeout(() => root.remove(), 350); if (cur === c) cur = null; resolve(v); }, delay * 1000);
    },
  };
  c.hint(hint);
  cur = c;
  return c;
}

function canvas(c) {
  const cv = document.createElement('canvas');
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = W * dpr; cv.height = H * dpr;
  c.body.appendChild(cv);
  const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pt = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  return { cv, x, pt };
}
// Space / click as a single "action" button.
function onAction(c, el, fn) {
  const key = (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) fn(); } };
  el.addEventListener('pointerdown', fn);
  addEventListener('keydown', key);
  const prev = c.cleanup; c.cleanup = () => { prev?.(); removeEventListener('keydown', key); };
}
function rr(x, X, Y, w, h, r) { x.beginPath(); x.roundRect(X, Y, w, h, r); }

// ------------------------------------------------------------ 1. wash
function drawChicken(x, cx, cy, s = 1, color = '#f3dcbc', edge = '#c9a27a') {
  x.save(); x.translate(cx, cy); x.scale(s, s);
  x.fillStyle = color; x.strokeStyle = edge; x.lineWidth = 3;
  for (const d of [-1, 1]) {   // drumsticks
    x.beginPath(); x.ellipse(d * 92, 40, 46, 26, d * 0.5, 0, Math.PI * 2); x.fill(); x.stroke();
    x.fillStyle = '#efe6d6'; x.beginPath(); x.arc(d * 132, 62, 11, 0, Math.PI * 2); x.fill(); x.stroke(); x.fillStyle = color;
  }
  x.beginPath(); x.ellipse(0, 0, 128, 82, 0, 0, Math.PI * 2); x.fill(); x.stroke();
  x.strokeStyle = 'rgba(150,100,60,.35)'; x.beginPath(); x.moveTo(-60, -40); x.quadraticCurveTo(0, -10, 60, -40); x.stroke();
  x.restore();
}
export function wash() {
  return new Promise((resolve) => {
    const c = open('1 / 3', 'Wash the chickens', 'Hold the mouse button and scrub the dirt off. Three chickens.', resolve);
    const { cv, x, pt } = canvas(c);
    let n = 0, spots = [], slide = 0, down = false, last = null, idle = 0, bubbles = [], mouse = { x: -99, y: -99 };
    const LINES = [
      ['Mateo', 'Careful, General. They are already dead. You do not have to interrogate them.'],
      ['Emilio', 'In the regiment we cleaned rifles like this. Every part. Every night.'],
      ['Mateo', 'That explains why nobody in the regiment wanted to eat with you.'],
    ];
    const make = () => {
      spots = [];
      for (let i = 0; i < 12; i++) {
        const a = rnd(0, Math.PI * 2), r = Math.sqrt(Math.random()) * 0.85;
        spots.push({ x: 360 + Math.cos(a) * 118 * r, y: 205 + Math.sin(a) * 74 * r, r: rnd(6, 11), hp: 1, f: Math.random() < 0.4, rot: rnd(0, 3) });
      }
    };
    make(); c.say(...LINES[0]);
    cv.addEventListener('pointerdown', (e) => { down = true; last = pt(e); cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointerup', () => { down = false; });
    cv.addEventListener('pointermove', (e) => {
      const p = pt(e); mouse = p;
      if (!down || slide) return;
      const d = Math.hypot(p.x - last.x, p.y - last.y); last = p;
      for (const s of spots) {
        if (s.hp > 0 && Math.hypot(s.x - p.x, s.y - p.y) < 36) {
          s.hp -= d * 0.011;
          if (Math.random() < 0.25) bubbles.push({ x: p.x + rnd(-20, 20), y: p.y + rnd(-14, 14), r: rnd(3, 8), t: 0 });
          if (s.hp <= 0) { sfx.tick(); idle = 0; }
        }
      }
    });
    let t0 = performance.now();
    const frame = (now) => {
      if (c.dead && !c.root.isConnected) return;
      const dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
      idle += dt;
      if (idle > 6 && !slide) { idle = -6; c.say('Mateo', 'Scrub, General. Hold the button down and scrub.'); }
      const left = spots.filter((s) => s.hp > 0).length;
      if (!left && !slide && !c.dead) { slide = 0.001; sfx.item(); }
      if (slide) {
        slide += dt * 1.6;
        if (slide >= 1) {
          n++; slide = 0;
          if (n >= 3) { c.hint('Clean. Every part.'); c.finish(true); }
          else { make(); c.say(...LINES[n]); }
        }
      }
      // sink
      x.clearRect(0, 0, W, H);
      x.fillStyle = '#3b2e22'; x.fillRect(0, 0, W, H);
      rr(x, 120, 70, 480, 280, 26); x.fillStyle = '#9aa1a6'; x.fill();
      rr(x, 140, 90, 440, 240, 20); const g = x.createLinearGradient(0, 90, 0, 330);
      g.addColorStop(0, '#6f8f9e'); g.addColorStop(1, '#3d5966'); x.fillStyle = g; x.fill();
      x.fillStyle = '#c8cdd0'; x.fillRect(340, 22, 40, 60); rr(x, 330, 70, 60, 18, 6); x.fill();
      // tray of washed chickens
      for (let i = 0; i < n; i++) drawChicken(x, 640, 110 + i * 70, 0.3, '#f6e6cf');
      const off = slide ? slide * slide * 420 : 0;
      if (n < 3) {
        drawChicken(x, 360 + off, 205);
        for (const s of spots) {
          if (s.hp <= 0) continue;
          x.globalAlpha = Math.max(0.15, s.hp);
          if (s.f) { x.strokeStyle = '#4a3220'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(s.x + off - Math.cos(s.rot) * s.r, s.y - Math.sin(s.rot) * s.r); x.lineTo(s.x + off + Math.cos(s.rot) * s.r, s.y + Math.sin(s.rot) * s.r); x.stroke(); }
          else { x.fillStyle = '#7a5a3a'; x.beginPath(); x.arc(s.x + off, s.y, s.r, 0, Math.PI * 2); x.fill(); }
          x.globalAlpha = 1;
        }
      }
      for (const b of bubbles) { b.t += dt; b.y -= dt * 20; x.strokeStyle = `rgba(255,255,255,${1 - b.t})`; x.lineWidth = 1.5; x.beginPath(); x.arc(b.x, b.y, b.r, 0, Math.PI * 2); x.stroke(); }
      bubbles = bubbles.filter((b) => b.t < 1);
      // sponge
      x.save(); x.translate(mouse.x, mouse.y); x.rotate(down ? Math.sin(now / 60) * 0.2 : 0);
      rr(x, -26, -16, 52, 32, 7); x.fillStyle = '#f2cf4a'; x.fill(); rr(x, -26, -16, 52, 11, 5); x.fillStyle = '#3f8a4a'; x.fill(); x.restore();
      x.fillStyle = '#f2e6cf'; x.font = '600 15px system-ui'; x.fillText(`Chicken ${Math.min(n + 1, 3)} of 3`, 140, 52);
      tick(frame);
    };
    tick(frame);
  });
}

// ------------------------------------------------------------ 2. spice rub
const NEED = [['ajo', 'Garlic', '#efe8d8'], ['comino', 'Cumin', '#a8742e'], ['oregano', 'Oregano', '#6c7d3a'],
  ['pimenton', 'Paprika', '#b8402a'], ['sal', 'Salt', '#f5f5f2'], ['limon', 'Lemon', '#e6cf3a']];
const WRONG = {
  canela: ['Cinnamon', '#7b4a26', 'Cinnamon? On chicken? Your mother is crying in heaven, Emilio.'],
  azucar: ['Sugar', '#fbfaf3', 'Sugar. Very good. Tomorrow we open a bakery instead.'],
  cafe: ['Coffee', '#3a2416', 'That is my coffee. Do not put my coffee on the chicken.'],
};
export function spice(hasPhoto) {
  return new Promise((resolve) => {
    const c = open('2 / 3', 'Mamá’s rub', 'Take what her recipe calls for from the shelf. Nothing else.', resolve);
    const jars = [...NEED.map(([id, n, col]) => ({ id, n, col, ok: true })), ...Object.entries(WRONG).map(([id, [n, col]]) => ({ id, n, col, ok: false }))]
      .sort(() => Math.random() - 0.5);
    c.body.innerHTML = `<div class="ck-spice">
      <div class="ck-recipe"><i>${hasPhoto ? 'Pollo asado — in Mamá’s handwriting' : 'Pollo asado — from memory'}</i>
        <ul>${NEED.map(([id, n]) => `<li data-r="${id}">${n}</li>`).join('')}</ul>
        <small>“Ají if you ever have the money, mijo.”</small></div>
      <div class="ck-right"><div class="ck-shelf">${jars.map((j) => `<button class="ck-jar" data-j="${j.id}" style="--c:${j.col}"><span></span>${j.n}</button>`).join('')}</div>
        <div class="ck-bowl"><div class="ck-mix"></div></div></div></div>`;
    let got = 0, wrong = 0;
    const mix = c.body.querySelector('.ck-mix');
    c.say('Mateo', 'Go on. I am only watching. I will not touch anything. …Maybe the salt.');
    c.body.querySelector('.ck-shelf').addEventListener('click', (e) => {
      const b = e.target.closest('.ck-jar'); if (!b || b.disabled) return;
      const id = b.dataset.j, need = NEED.find((n) => n[0] === id);
      if (need) {
        b.disabled = true; got++; sfx.item();
        c.body.querySelector(`[data-r="${id}"]`).classList.add('done');
        mix.style.setProperty('--h', `${(got / NEED.length) * 100}%`);
        const dot = document.createElement('i'); dot.style.background = need[2]; dot.style.left = `${rnd(10, 85)}%`; dot.style.top = `${rnd(10, 80)}%`; mix.appendChild(dot);
        if (got === 3) c.say('Mateo', 'You measure like a pharmacist. Mamá used her hand.');
        if (got === NEED.length) choose();
      } else {
        wrong++; sfx.block(); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
        c.say('Mateo', WRONG[id][2]);
      }
    });
    function choose() {
      c.hint('One more thing. She never had the money for ají.');
      const row = document.createElement('div'); row.className = 'ck-choice';
      row.innerHTML = '<button data-c="0">Follow her recipe exactly</button><button data-c="1">Add the ají she could never afford</button>';
      c.body.appendChild(row);
      row.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        row.remove(); grind(+b.dataset.c === 1);
      });
    }
    function grind(aji) {
      if (aji) { const dot = document.createElement('i'); dot.style.background = '#d4231a'; dot.style.left = '45%'; dot.style.top = '40%'; dot.style.transform = 'scale(2)'; mix.appendChild(dot); }
      c.hint('Grind it together — click the bowl or press Space, fast.');
      const bar = document.createElement('div'); bar.className = 'ck-bar'; bar.innerHTML = '<div></div>';
      c.body.appendChild(bar);
      const bowl = c.body.querySelector('.ck-bowl'); bowl.classList.add('grind');
      let v = 0, done = false, said = false, t0 = performance.now();
      onAction(c, bowl, () => {
        if (done) return; v = Math.min(1, v + 0.075); sfx.thud();
        bowl.classList.remove('hit'); void bowl.offsetWidth; bowl.classList.add('hit');
        if (v > 0.5 && !said) { said = true; c.say('Mateo', 'Harder, General. Pretend it is the man from the electricity company.'); }
        if (v >= 1) {
          done = true;
          if (aji) c.say('Mateo', '*He tastes it and coughs.* Okay. Okay! She would be proud and also very angry.');
          else c.say('Mateo', '*He tastes the rub off his thumb.* …Your mother was a genius. Do not change one thing.');
          c.hint('Rubbed into all three chickens.');
          c.finish({ aji, wrong }, 2.6);
        }
      });
      const loop = (now) => {
        if (done || c.dead) return;
        const dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
        v = Math.max(0, v - dt * 0.12); bar.firstChild.style.width = `${v * 100}%`;
        tick(loop);
      };
      tick(loop);
    }
  });
}

// ------------------------------------------------------------ 3. oven dial
function gauge(x, v, lo, hi, label) {
  const cx = 360, cy = 250, R = 150, a0 = Math.PI * 1.1, a1 = Math.PI * 1.9;
  const ang = (t) => a0 + (a1 - a0) * t;
  x.lineWidth = 26; x.lineCap = 'butt';
  x.strokeStyle = '#2a211a'; x.beginPath(); x.arc(cx, cy, R, a0, a1); x.stroke();
  x.strokeStyle = '#e0a33a'; x.beginPath(); x.arc(cx, cy, R, ang(lo), ang(hi)); x.stroke();
  x.fillStyle = '#c9b89a'; x.font = '600 14px system-ui'; x.textAlign = 'center';
  for (let i = 0; i <= 6; i++) { const t = i / 6, a = ang(t); x.fillText(`${100 + i * 30}°`, cx + Math.cos(a) * (R + 30), cy + Math.sin(a) * (R + 30) + 5); }
  const a = ang(v);
  x.strokeStyle = '#f4ead6'; x.lineWidth = 5; x.lineCap = 'round';
  x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6)); x.stroke();
  x.fillStyle = '#8b6a3e'; x.beginPath(); x.arc(cx, cy, 16, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#f2e6cf'; x.font = '600 18px system-ui'; x.fillText(label, cx, cy + 60); x.textAlign = 'left';
}
export function oven() {
  return new Promise((resolve) => {
    const c = open('3 / 3', 'Heat the oven', 'The needle swings. Stop it in the gold — click or press Space.', resolve);
    const { cv, x } = canvas(c);
    let v = 0, dir = 1, misses = 0, hold = 0, done = false, t0 = performance.now();
    const LO = 0.5, HI = 0.62;   // 190°–212°
    c.say('Mateo', 'Her oven was a tin box over coals. This one has a dial. Very modern.');
    onAction(c, cv, () => {
      if (done || hold) return;
      if (v >= LO && v <= HI) { done = true; sfx.ding(); c.say('Mateo', 'Perfect. Like Cerro Barón, but with electricity.'); c.hint('The oven door shuts.'); c.finish({ misses }, 2.2); }
      else {
        misses++; hold = 0.7; sfx.block();
        c.say('Mateo', v < LO ? 'Too cold. You want to serve the whole street sashimi chicken?' : 'Too hot! The Valparaíso fire brigade is already on its way.');
        if (misses >= 3) { done = true; c.say('Mateo', 'Close enough, General. Nobody will know. *He nudges the dial himself.*'); c.finish({ misses }, 2.4); }
      }
    });
    const frame = (now) => {
      if (c.dead && !c.root.isConnected) return;
      const dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
      if (hold > 0) hold = Math.max(0, hold - dt);
      else if (!done) { v += dir * dt * (0.85 + misses * 0.08); if (v > 1) { v = 1; dir = -1; } if (v < 0) { v = 0; dir = 1; } }
      x.clearRect(0, 0, W, H); x.fillStyle = '#3b2e22'; x.fillRect(0, 0, W, H);
      gauge(x, v, LO, HI, done ? `${Math.round(100 + v * 180)}°` : 'Set it to 200°');
      tick(frame);
    };
    tick(frame);
  });
}

// ------------------------------------------------------------ 4. take it out (during dinner)
const lerp = (a, b, t) => a + (b - a) * t;
function mixHex(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], t))).join(',')})`;
}
const SHADES = ['#f3dcbc', '#e8b979', '#d48a32', '#8a4d1c', '#2e1a0c'];
const shade = (t) => { const s = Math.min(0.999, t) * (SHADES.length - 1), i = Math.floor(s); return mixHex(SHADES[i], SHADES[i + 1], s - i); };
export function pull() {
  return new Promise((resolve) => {
    const c = open('Ding', 'Take it out', 'Watch the skin. Pull it out when it is golden — click or press Space.', resolve);
    const { cv, x } = canvas(c);
    let t = 0, done = false, early = 0, t0 = performance.now(), spark = 0;
    const GOOD = [0.45, 0.62];
    c.say('Mateo', 'Not yet… not yet… you will know. She always knew without looking.');
    onAction(c, cv, () => {
      if (done) return;
      if (t < GOOD[0]) {
        early++; sfx.block();
        c.say('Mateo', early > 1 ? 'Emilio. It is pink. You were a general, not a chef. Patience.' : 'Still pale. Patience, General.');
        return;
      }
      done = true; sfx.ding();
      if (t <= GOOD[1]) { c.say('Mateo', 'Look at that. Look at that! Cerro Barón.'); c.finish('golden', 2); }
      else { c.say('Mateo', 'Crispy. Very crispy. …We will tell them it is a Chilean specialty.'); c.finish('burnt', 2.2); }
    });
    const frame = (now) => {
      if (c.dead && !c.root.isConnected) return;
      const dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
      if (!done) {
        t += dt / 9;
        if (t >= 1) { done = true; sfx.block(); c.say('Mateo', '*Smoke.* …We will tell them it is a Chilean specialty.'); c.finish('burnt', 2.2); }
      }
      spark += dt;
      x.clearRect(0, 0, W, H); x.fillStyle = '#3b2e22'; x.fillRect(0, 0, W, H);
      rr(x, 150, 40, 420, 300, 18); x.fillStyle = '#5b5550'; x.fill();
      rr(x, 185, 80, 350, 220, 12); x.fillStyle = '#140d08'; x.fill();
      const glow = x.createRadialGradient(360, 200, 20, 360, 200, 220); glow.addColorStop(0, 'rgba(255,150,50,.55)'); glow.addColorStop(1, 'rgba(255,120,40,0)');
      x.fillStyle = glow; x.fillRect(185, 80, 350, 220);
      x.fillStyle = '#7d7d7d'; x.fillRect(200, 250, 320, 6);
      drawChicken(x, 360, 210, 0.85, shade(t), 'rgba(60,30,10,.6)');
      if (t > 0.62) { x.fillStyle = `rgba(90,90,90,${Math.min(0.6, (t - 0.62) * 2)})`; for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(300 + i * 30, 120 - ((spark * 30 + i * 17) % 40), 14, 0, Math.PI * 2); x.fill(); } }
      if (t >= GOOD[0] && t <= GOOD[1] && !done) { x.fillStyle = `rgba(255,220,120,${0.4 + 0.3 * Math.sin(spark * 8)})`; x.font = '600 15px system-ui'; x.textAlign = 'center'; x.fillText('golden', 360, 120); x.textAlign = 'left'; }
      x.fillStyle = '#9a9a9a'; x.beginPath(); x.arc(200, 60, 8, 0, Math.PI * 2); x.arc(520, 60, 8, 0, Math.PI * 2); x.fill();
      tick(frame);
    };
    tick(frame);
  });
}
