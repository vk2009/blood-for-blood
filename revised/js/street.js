// FREE ROAM (present day): what Gus can do on his own, outside the ledger.
//   G      draw / holster the pistol anywhere. Aim (right-click / Q), fire (click / F), reload (R).
//          Shooting people in public brings witnesses, heat and the police.
//          Aim at someone up close and press E to shake them down.
//   E      by a stopped car: hijack it. Gun out (or enough fear) and the driver gets out.
//          The fewer people who see it, the cleaner the money.
//   H      call your crew (Victor, Tyrus, Mike once recruited — hired muscle before that).
//          They follow you and fight beside you in every gunfight.
//   Salamanca corner crews deal on Central Avenue; clear them for their stash and fear.
// In the city (Albuquerque, see city.js):
//   Stolen cars sell at Del Norte Auto Salvage — Ramón's wanted list pays ×1.8, dents cost you.
//   With the empire running, stop a stolen car at the Madrigal loading dock for a supply run
//   to a drop across town (+product, money, no heat if nobody stops you).
//   Heat while driving brings APD cruisers instead of foot patrols: outrun them, or get boxed in.
//   In a fight with the police, a car close by is a getaway (E).
// Everything feeds the empire's numbers (fear, reputation, heat, money). The story
// still moves only through the ledger and the story objectives.
import * as THREE from 'three';
import { NPC } from './npc.js';
import { PED_LINES, randomLook } from './looks.js';
import { createPistol } from './gunplay.js';
import { fallYaw } from './combat.js';
import { CRIME } from './sidejobs.js';
import { sfx } from './sfx.js';
import { createCar } from './kit.js';
import { CITY, TRAFFIC_COLORS } from './city.js';

const MAG = 8;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
const fmt = (t) => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0')}`;
const CREW_LOOK = { victor: 'victor', tyrus: 'tyrus', mike: 'mike', muscle: 'thug2' };
const CREW_NAME = { victor: 'Victor', tyrus: 'Tyrus', mike: 'Mike', muscle: 'Madrigal muscle' };
const FORMATION = [[-1.4, -1.6], [1.4, -1.6]];

function flashMesh() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd27a' }));
  m.scale.set(1, 1, 2); m.visible = false;
  m.add(new THREE.PointLight('#ffb050', 6, 5, 2));
  return m;
}

export class Street {
  constructor(G, ow) {
    this.G = G; this.ow = ow;
    this.armed = false; this.ammo = MAG; this.reloadT = 0; this.cool = 0; this.flashT = 0;
    this.pistol = createPistol(); this.pistol.position.set(-0.2, 1.32, 0.42);
    this.pflash = flashMesh(); this.pflash.position.set(0, 0.01, 0.2); this.pistol.add(this.pflash);
    this.ray = new THREE.Raycaster();
    this.tracers = [];
    this.bodies = [];          // pedestrians who went down: { n, L, t }
    this.cars = [];            // cars Gus has taken: traffic records, now parked or driven
    this.respawns = [];        // traffic to put back on the road: { L, rec, t }
    this.crew = [];            // { id, n }
    this.corner = null; this.cornerT = 45; this.cornerN = 0;
    this.shotHeatT = 0; this.drawHeatT = 0; this.gunT = 999;
    this.wanted = [];          // Del Norte's wanted list: { color, style, text }
    this.supply = null;        // Madrigal supply run: { car, drop, kilos, t }
    this.supplyT = 0;          // cooldown between runs
    this.pursuit = null;       // APD cruisers chasing the car
    this.recycleT = 0;
    this.driveHud = document.getElementById('drivehud');
    this.cross = document.getElementById('crosshair');
    this.hud = document.getElementById('ammo');
  }
  get S() { return this.G.S; }
  get L() { return this.G.loc; }
  get aiming() { return this.armed && this.G.mode === 'play' && this.G.input.down('Mouse2', 'KeyQ'); }
  // Recently armed: the police come with guns.
  get hot() { return this.armed || this.gunT < 90; }

  // ------------------------------------------------ rules
  blocked() {
    const G = this.G;
    if (!this.S.present()) return 'Not in the memories.';
    if (G.mode !== 'play') return 'Not now.';
    if (this.ow.run || this.ow.chase || this.ow.run?.station) return 'Not during this.';
    if (G.driving) return 'Not while driving.';
    return null;
  }
  witnesses(r = 18, at = this.G.player.pos) {
    return this.L.npcs.filter((n) => n.isPed && Math.hypot(n.pos.x - at.x, n.pos.z - at.z) < r).length;
  }
  // Consequences: money, empire numbers, police stars.
  consequence(fx, why, stars = 0) {
    const G = this.G, E = G.empire?.E;
    const { money, ...rest } = fx;
    if (money) G.addPesos(money, why);
    if (E && Object.keys(rest).length) G.empire.apply(rest, why);
    if (stars && CRIME[this.L.id]?.police) {
      const ow = this.ow;
      ow.heat = Math.min(3, ow.heat + stars); ow.heatT = 0; ow.renderHeat();
      if (ow.heat >= 2 && !ow.police) ow.callPolice();
    }
  }
  panic(r, t = 8, at = this.G.player.pos) {
    for (const n of this.L.npcs) if (n.isPed && Math.hypot(n.pos.x - at.x, n.pos.z - at.z) < r) this.ow.flee(n, t);
  }

  // ------------------------------------------------ the gun
  draw() {
    const why = this.blocked();
    if (why) { this.G.ui.toast(why, 'Gun', true); return; }
    this.armed = true; this.gunT = 0;
    this.G.hero.root.add(this.pistol);
    this.cross.classList.add('show', 'hip');
    this.renderAmmo();
    sfx.click();
    if (!this.S.flag('tip:streetgun')) {
      this.G.setFlag('tip:streetgun');
      this.G.ui.toast('Right-click / Q aim · Click / F fire · R reload · G holster. Aim at someone close and press E to shake them down. Witnesses mean heat.', 'Gun out');
    }
    const wit = this.witnesses(14);
    this.panic(14, 5);
    if (wit >= 3 && this.drawHeatT <= 0) { this.drawHeatT = 40; this.consequence({ heat: 1 }, 'Gun drawn in public'); }
  }
  holster(silent = false) {
    if (!this.armed) return;
    this.armed = false;
    this.pistol.parent?.remove(this.pistol);
    this.G.hero.pose.point = 0;
    this.cross.classList.remove('show', 'hip', 'hit');
    if (!document.body.classList.contains('gunfight')) this.hud.classList.remove('show');
    if (!silent) sfx.click();
  }
  renderAmmo() {
    this.hud.classList.add('show');
    this.hud.innerHTML = this.reloadT > 0 ? '<b>Reloading…</b>' : `<b>${this.ammo}</b> / ${MAG}<small>R reload · G holster</small>`;
  }
  pedHit(n) {
    if (!n.hitMesh) {
      n.hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.8, 8), new THREE.MeshBasicMaterial({ visible: false }));
      n.hitMesh.position.y = 0.9; n.hitMesh.userData.ped = n;
      n.char.root.add(n.hitMesh);
    }
    return n.hitMesh;
  }
  fire(aiming) {
    const G = this.G, L = this.L, p = G.player;
    this.ammo--; this.cool = 0.26; this.flashT = 0.05; this.gunT = 0;
    sfx.gunshot(); G.shake = Math.max(G.shake, 0.12);
    if (!aiming) p.modelYaw = p.yaw;
    const spread = aiming ? 0 : 0.012;
    this.ray.setFromCamera({ x: (Math.random() - 0.5) * spread * 2, y: (Math.random() - 0.5) * spread * 2 }, G.camera);
    this.ray.far = 120;
    const peds = L.npcs.filter((n) => n.isPed).map((n) => this.pedHit(n));
    const hits = this.ray.intersectObjects([...peds, ...L.occluders], true);
    const R = this.ray.ray;
    const skip = Math.max(1.2, new THREE.Vector3(p.pos.x, 1.3, p.pos.z).sub(R.origin).dot(R.direction) + 0.4);
    const h = hits.find((x) => x.distance > skip);
    const end = h ? h.point : R.origin.clone().addScaledVector(R.direction, 60);
    this.tracer(new THREE.Vector3(p.pos.x + Math.sin(p.modelYaw) * 0.5, 1.4, p.pos.z + Math.cos(p.modelYaw) * 0.5), end);
    let ped = h?.object.userData.ped;
    if (!ped) {   // aim assist, as in gunfights: a shot just beside someone in plain view still hits
      const wall = h?.distance ?? Infinity;
      let best = Infinity;
      for (const n of L.npcs) {
        if (!n.isPed) continue;
        const c = new THREE.Vector3(n.pos.x, 1.1, n.pos.z), to = c.clone().sub(R.origin), d = to.length();
        if (d > wall + 0.5 || d < skip) continue;
        const ang = to.normalize().angleTo(R.direction);
        if (ang < (aiming ? 0.04 : 0.06) + Math.atan(0.4 / d) && ang < best) { best = ang; ped = n; }
      }
    }
    // gunfire empties the street and draws attention
    const wit = this.witnesses(24);
    this.panic(26, 9);
    if (ped) this.downPed(ped, 'shot');
    else if (wit >= 1 && this.shotHeatT <= 0) { this.shotHeatT = 8; this.consequence({ heat: 1 }, 'Shots fired in public', wit >= 3 ? 1 : 0); }
    // armed crews nearby hear it and come for you
    for (const d of L.dangers) {
      if (!d.transient || !d.guns || this.G.S.flag('cleared:' + d.id)) continue;
      const cx = (d.minX + d.maxX) / 2, cz = (d.minZ + d.maxZ) / 2;
      if (Math.hypot(cx - p.pos.x, cz - p.pos.z) < 26) { this.G.startFight(d); return; }
    }
    this.renderAmmo();
  }
  tracer(a, b) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: '#ffe0a0', transparent: true, opacity: 0.75 }));
    this.L.root.add(line);
    this.tracers.push({ line, t: 0.06 });
  }
  // A pedestrian goes down (shot or hit by the car). No blood: they just fall.
  downPed(n, how) {
    const L = this.L, i = L.npcs.indexOf(n);
    if (i < 0) return;
    L.npcs.splice(i, 1);
    n.char.pose.hurt = 1;
    n.fallYaw = fallYaw(L, n.pos, n.yaw);
    this.bodies.push({ n, L, t: 0 });
    sfx.thud();
    this.ow.addStat('assaults');
    this.panic(30, 10, n.pos);
    const wit = this.witnesses(26, n.pos);
    this.consequence({ heat: wit >= 2 ? 7 : 4, rep: -4, fear: 2 }, how === 'car' ? 'Ran someone down' : 'A civilian shot', wit >= 2 ? 2 : 1);
  }

  // ------------------------------------------------ shake-downs and car-jackings (E prompts)
  targets() {
    if (this.G.mode !== 'play' || !this.S.present() || this.G.driving) return [];
    const p = this.G.player.pos, out = [];
    if (this.aiming) {
      for (const n of this.L.npcs) {
        if (!n.isPed || n.robbed || n.fleeT > 0) continue;
        const d = Math.hypot(n.pos.x - p.x, n.pos.z - p.z);
        const ang = Math.abs(Math.atan2(Math.sin(Math.atan2(n.pos.x - p.x, n.pos.z - p.z) - this.G.player.yaw), Math.cos(Math.atan2(n.pos.x - p.x, n.pos.z - p.z) - this.G.player.yaw)));
        if (d < 6 && ang < 0.35) out.push({ score: d / 6, label: 'Shake him down', run: () => this.rob(n) });
      }
    }
    for (const c of this.L.traffic || []) {
      const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
      if (d < 3.6 && c.speed < 3) out.push({ score: d / 3.6, label: `Hijack the car${this.armed ? '' : ' (no gun out)'}`, run: () => this.hijack(c) });
    }
    for (const c of this.cars) {
      if (c.L !== this.L) continue;
      const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
      if (d < 3.4) out.push({ score: d / 3.4, label: 'Get in your car', run: () => this.G.enterCar(c) });
    }
    return out;
  }
  rob(n) {
    n.robbed = true;
    n.state = 'idle'; n.timer = 2;
    n.char.pose.handsUp = 1;
    n.yaw = Math.atan2(this.G.player.pos.x - n.pos.x, this.G.player.pos.z - n.pos.z);
    const wit = this.witnesses(18) - 1;
    const cash = Math.round(rnd(60, 380) / 10) * 10;
    sfx.whoosh();
    setTimeout(() => { n.char.pose.handsUp = 0; this.ow.flee(n, 9); }, 1300);
    this.consequence({ money: cash, fear: 1, rep: -1, ...(wit >= 2 ? { heat: 2 } : {}) }, 'Shook down a stranger', wit >= 3 ? 1 : 0);
  }
  hijack(rec, force = false) {
    const G = this.G, L = this.L, E = G.empire?.E;
    const scared = force || this.armed || (E && E.fear >= 45);
    if (!scared) {
      rec.speed = 14; rec.p += 3;
      G.ui.toast('The driver locks the doors and floors it. Draw your gun (G) — or be feared enough (45+ Fear) — and they get out.', 'Car-jacking', true);
      return;
    }
    const i = L.traffic.indexOf(rec);
    if (i < 0) return;
    L.traffic.splice(i, 1);
    rec.L = L;
    rec.dmg = 0;
    rec.value = Math.round(rnd(1800, 4200) * (rec.style === 'suv' ? 1.3 : 1) / 100) * 100;
    this.cars.push(rec);
    this.respawns.push({ L, rec, t: 40 });
    // the driver gets out and runs
    const side = new THREE.Vector3(-rec.heading.z, 0, rec.heading.x).multiplyScalar(1.6);
    const dx = rec.pos.x + side.x, dz = rec.pos.z + side.z;
    const lines = PED_LINES[L.pedLines] || PED_LINES.santiago || ['…'];
    const driver = new NPC(L.root, { look: randomLook(), x: dx, z: dz, lines: [pick(lines)], wander: 30 });
    driver.isPed = true; L.npcs.push(driver);
    this.ow.flee(driver, 10);
    // what's in the glovebox now; the car itself is worth money at the chop shop
    const wit = this.witnesses(18) - 1;
    const cash = Math.round(rnd(150, 600) / 10) * 10;
    if (wit <= 1) this.consequence({ money: cash, fear: 1, heat: 1 }, 'Clean car-jacking — nobody saw');
    else if (wit <= 4) this.consequence({ money: cash, heat: 5, rep: -2 }, `Car-jacking — ${wit} people saw it`, 1);
    else this.consequence({ money: cash, heat: 9, rep: -4, fear: 2 }, `Car-jacking in front of ${wit} people`, 2);
    // old cars get towed
    while (this.cars.length > 3) { const old = this.cars.shift(); old.mesh.parent?.remove(old.mesh); }
    G.enterCar(rec);
    const w = this.wantedMatch(rec);
    if (L.city) {
      if (w) G.ui.toast(`Del Norte Auto Salvage wants ${w.text}. Drive it to the chop shop in the south-east (orange on the map) for a big payout.`, 'On the list', true);
      else if (!this.S.flag('tip:chop')) { G.setFlag('tip:chop'); G.ui.toast('Sell stolen cars at Del Norte Auto Salvage (south-east, orange on the map) — the cleaner the car, the better the price. M opens the city map.', 'Car-jacking'); }
    }
  }

  // ------------------------------------------------ Del Norte Auto Salvage: the chop shop
  carName(rec) { return `${rec.colorName || 'grey'} ${rec.style === 'suv' ? 'SUV' : 'sedan'}`; }
  wantedMatch(rec) { return this.wanted.find((w) => w.color === rec.colorName && (!w.style || w.style === rec.style)); }
  refreshWanted(L = this.L) {
    const pool = (L.traffic || []).filter((c) => c.colorName);
    let guard = 0;
    while (this.wanted.length < 3 && pool.length && guard++ < 40) {
      const c = pick(pool);
      const any = Math.random() < 0.35;
      const w = { color: c.colorName, style: any ? null : c.style };
      if (this.wanted.some((o) => o.color === w.color && o.style === w.style)) continue;
      if (this.lastSold && this.lastSold.color === w.color && this.lastSold.style === w.style) continue;
      const art = /^[aeiou]/.test(w.color) ? 'an' : 'a';
      w.text = any ? `any ${w.color} car` : `${art} ${w.color} ${w.style === 'suv' ? 'SUV' : 'sedan'}`;
      this.wanted.push(w);
    }
  }
  condition(rec) { return Math.max(0.35, 1 - (rec.dmg || 0) / 160); }
  async chopTalk(T) {
    this.refreshWanted();
    await T.say('Ramón', 'Mr. Chicken. You need a car to disappear, you bring it here. No paperwork, no questions.');
    await T.say('Ramón', `This week I have buyers for ${this.wanted.map((w) => w.text).join(', ')}. Bring me one of those and I pay almost double.`);
    await T.say('Ramón', 'Everything else I still take — but bring it in one piece. Dents come off your price. And never bring me a car with cops on it.');
  }
  sell(rec) {
    const G = this.G;
    const w = this.wantedMatch(rec);
    const cond = this.condition(rec);
    const pay = Math.round(rec.value * cond * (w ? 1.8 : 1) / 50) * 50;
    G.exitCar();
    rec.mesh.parent?.remove(rec.mesh);
    this.cars.splice(this.cars.indexOf(rec), 1);
    if (this.supply?.car === rec) this.failSupply('You sold the car with Madrigal’s product still in the trunk. Ramón is very happy. Mike is not.');
    if (w) { this.wanted.splice(this.wanted.indexOf(w), 1); this.lastSold = w; }
    this.consequence({ money: pay, rep: w ? 2 : 1 }, `Del Norte bought the ${this.carName(rec)}${w ? ' — it was on the list' : ''}`);
    G.ui.toast(`${usd(pay)} for the ${this.carName(rec)} (${Math.round(cond * 100)}% condition${w ? ', on the wanted list ×1.8' : ''}).`, 'Del Norte Auto Salvage');
    sfx.objective();
    this.refreshWanted();
  }

  // ------------------------------------------------ Madrigal supply runs (needs the empire)
  supplyReady() {
    const E = this.G.empire?.E;
    return E && this.L.city && this.supplyT <= 0 && !this.supply && !this.pursuit;
  }
  startSupply(rec) {
    const G = this.G, p = G.player.pos;
    const far = CITY.drops.filter((d) => Math.hypot(d.x - p.x, d.z - p.z) > 150);
    const drop = pick(far.length ? far : CITY.drops);
    const dist = Math.hypot(drop.x - p.x, drop.z - p.z);
    const kilos = 4 + Math.floor(Math.random() * 5);
    this.supply = { car: rec, drop, kilos, t: Math.round(dist / 10 + 40) };
    sfx.objective();
    G.ui.toast(`Madrigal's men load ${kilos} kilos into the trunk. Deliver to ${drop.place} (green on the map) in ${fmt(this.supply.t)}. A stolen car keeps your trucks clean — but don't get stopped.`, 'Supply run', true);
  }
  deliverSupply() {
    const G = this.G, s = this.supply;
    this.supply = null; this.supplyT = 150;
    const cond = this.condition(s.car);
    const pay = Math.round((s.kilos * 1000 + rnd(500, 1500)) * (0.7 + 0.3 * cond) / 100) * 100;
    this.consequence({ money: pay, product: s.kilos, rep: 1 }, `Supply run — ${s.kilos} kilos delivered to ${s.drop.place}`);
    G.ui.toast(`${usd(pay)}, +${s.kilos} product. Nobody looked twice at a ${this.carName(s.car)}.`, 'Supply run delivered');
    sfx.objective();
  }
  failSupply(msg, heat = 3) {
    if (!this.supply) return;
    this.supply = null; this.supplyT = 120;
    this.consequence({ heat, rep: -1 }, 'Supply run lost');
    this.G.ui.toast(msg, 'Supply run failed', true);
  }
  // where the green marker points
  goal() {
    if (this.supply) return this.supply.drop;
    return null;
  }

  // ------------------------------------------------ APD pursuit (heat while you drive)
  startPursuit() {
    const G = this.G, L = this.L;
    if (!L || L.interior || !G.driving) return false;
    const first = !this.pursuit;
    this.pursuit ||= { cops: [], lostT: 0, bustT: 0, L };
    const want = Math.max(1, Math.min(3, this.ow.heat));
    while (this.pursuit.cops.length < want) this.spawnCruiser();
    if (first) G.ui.toast('APD cruisers are after you. Floor it (Shift), break line of sight and get far away — stop and they drag you out.', 'Pursuit!', true);
    return true;
  }
  spawnCruiser() {
    const G = this.G, L = this.L, p = G.player.pos;
    let x = p.x, z = p.z;
    for (let k = 0; k < 80; k++) {
      const a = Math.random() * Math.PI * 2, r = rnd(50, 80);
      const tx = p.x + Math.cos(a) * r, tz = p.z + Math.sin(a) * r;
      if (L.isFree(tx, tz, 1.6)) { x = tx; z = tz; break; }
    }
    const mesh = createCar('#f2f2f2', 'police');
    mesh.userData.dynamic = true;
    const red = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.3), new THREE.MeshBasicMaterial({ color: '#ff2020' }));
    const blue = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.3), new THREE.MeshBasicMaterial({ color: '#2060ff' }));
    red.position.set(-0.3, 1.62, 0); blue.position.set(0.3, 1.62, 0);
    mesh.add(red, blue);
    mesh.position.set(x, 0, z);
    L.root.add(mesh);
    this.pursuit.cops.push({ mesh, pos: mesh.position, yaw: Math.atan2(p.x - x, p.z - z), speed: 6, stuckT: 0, red, blue });
  }
  endPursuit(lost) {
    const P = this.pursuit;
    if (!P) return;
    for (const c of P.cops) c.mesh.parent?.remove(c.mesh);
    this.pursuit = null;
    const ow = this.ow;
    if (lost) {
      ow.heat = Math.max(0, ow.heat - 2); ow.heatT = 0; ow.renderHeat();
      this.G.ui.toast('You lost them. Lie low — or keep driving.', 'Pursuit');
      this.ow.addStat('fear');
    }
  }
  updatePursuit(dt) {
    const P = this.pursuit, G = this.G, L = this.L, p = G.player.pos;
    if (P.L !== L || !this.S.present() || (G.mode !== 'play' && G.mode !== 'talk')) { this.endPursuit(false); return; }
    this.ow.heatT = 0;
    const ride = G.ride, pv = G.driving ? ride.speed : 0;
    const vx = Math.sin(G.player.modelYaw) * pv, vz = Math.cos(G.player.modelYaw) * pv;
    let nearest = Infinity;
    const flash = Math.floor(performance.now() / 180) % 2;
    for (const c of P.cops) {
      c.red.visible = !!flash; c.blue.visible = !flash;
      const tx = p.x + vx * 0.7, tz = p.z + vz * 0.7;
      const dx = tx - c.pos.x, dz = tz - c.pos.z, d = Math.hypot(p.x - c.pos.x, p.z - c.pos.z);
      nearest = Math.min(nearest, d);
      const want = Math.atan2(dx, dz);
      const turn = Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw));
      c.yaw += Math.max(-1, Math.min(1, turn)) * 2.0 * Math.min(1, 0.4 + c.speed / 8) * dt;
      const top = d > 18 ? 19 : Math.max(4, Math.abs(pv) + 3);
      c.speed += (top - c.speed) * Math.min(1, dt * (Math.abs(turn) > 1.2 ? 3 : 1));
      if (Math.abs(turn) > 1.4) c.speed = Math.min(c.speed, 7);
      const dist = c.speed * dt, n = Math.max(1, Math.ceil(dist / 0.3));
      let lost = 0;
      for (let i = 0; i < n; i++) {
        const bx = c.pos.x + Math.sin(c.yaw) * dist / n, bz = c.pos.z + Math.cos(c.yaw) * dist / n;
        c.pos.x = bx; c.pos.z = bz;
        L.collide(c.pos, 1.15);
        lost += Math.hypot(c.pos.x - bx, c.pos.z - bz);
      }
      c.stuckT = dist > 0.05 && lost > dist * 0.6 ? c.stuckT + dt : Math.max(0, c.stuckT - dt);
      if (c.stuckT > 1.4) {   // wedged on a wall: another unit picks up the chase somewhere out of sight
        c.stuckT = 0;
        for (let k = 0; k < 60; k++) {
          const a = Math.random() * Math.PI * 2, r = rnd(55, 85);
          const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
          if (L.isFree(x, z, 1.6)) { c.pos.set(x, 0, z); c.yaw = Math.atan2(p.x - x, p.z - z); c.speed = 8; break; }
        }
      }
      // bumping into Gus
      if (d < 2.6 && d > 1e-4) {
        const ux = (p.x - c.pos.x) / d, uz = (p.z - c.pos.z) / d;
        p.x += ux * (2.6 - d) * 0.6; p.z += uz * (2.6 - d) * 0.6;
        c.pos.x -= ux * (2.6 - d) * 0.4; c.pos.z -= uz * (2.6 - d) * 0.4;
        if (G.driving && Math.abs(ride.speed) > 6) { G.shake = Math.max(G.shake, 0.3); sfx.thud(); ride.speed *= 0.7; if (G.drivingCar) G.drivingCar.dmg = (G.drivingCar.dmg || 0) + 6; }
        c.speed *= 0.5;
      }
      c.mesh.rotation.y = c.yaw;
    }
    // boxed in: slow or on foot with a cruiser right there
    const slow = !G.driving || Math.abs(pv) < 3;
    P.bustT = nearest < 7 && slow ? P.bustT + dt : Math.max(0, P.bustT - dt);
    if (P.bustT > 2.2) {
      this.endPursuit(false);
      if (this.supply) this.failSupply('APD found the product in the trunk.', 8);
      if (G.driving) G.exitCar();
      G.ui.toast('They boxed you in. Officers are out of the cruisers.', 'Busted!', true);
      this.ow.heat = Math.max(2, this.ow.heat); this.ow.renderHeat();
      this.ow.callPolice();
      return;
    }
    // far enough away for long enough: they lose you
    P.lostT = nearest > 95 ? P.lostT + dt : Math.max(0, P.lostT - dt * 2);
    if (P.lostT > 6) this.endPursuit(true);
  }

  // ------------------------------------------------ the HUD line while driving / on a job
  renderDrive() {
    const G = this.G, el = this.driveHud;
    if (!el) return;
    const bits = [];
    if (this.pursuit) bits.push(`<b class="hot">APD pursuit</b> ${this.pursuit.lostT > 0 ? `losing them… ${Math.ceil(6 - this.pursuit.lostT)}` : 'get far away'}`);
    if (this.supply) bits.push(`<b>Supply run</b> → ${this.supply.drop.place} · ${fmt(this.supply.t)}`);
    const car = G.drivingCar;
    if (car) {
      const w = this.wantedMatch(car);
      bits.push(`${this.carName(car)} · ${Math.round(this.condition(car) * 100)}%${w ? ' · <b>wanted at Del Norte</b>' : ''}`);
      if (this.supplyReady() && this.L.city && !this.supply) bits.push('<small>Stop at the Madrigal loading dock for a supply run</small>');
    }
    const html = bits.join('<br>');
    if (html !== this.driveHtml) { this.driveHtml = html; el.innerHTML = html; el.classList.toggle('show', !!html); }
  }

  // ------------------------------------------------ crew
  available() {
    const ids = ['victor', 'tyrus', 'mike'].filter((k) => this.S.flag('crew:' + k));
    return ids.length ? ids.slice(0, 2) : ['muscle'];
  }
  callCrew() {
    const G = this.G;
    if (this.crew.length) { this.dismiss(); G.ui.toast('Your crew goes back to work.', 'Crew'); return; }
    const why = this.blocked();
    if (why && why !== 'Not while driving.') { G.ui.toast(why, 'Crew', true); return; }
    const ids = this.available();
    if (ids[0] === 'muscle') {
      if (G.pesos < 1500) { G.ui.toast('Hired muscle costs $1,500. Recruit Victor, Tyrus or Mike and they come for free.', 'Crew', true); return; }
      G.addPesos(-1500, 'Hired Madrigal muscle');
    }
    const p = G.player.pos;
    this.crew = ids.map((id, k) => {
      const n = new NPC(this.L.root, { look: G.looks[CREW_LOOK[id]], x: p.x + FORMATION[k][0], z: p.z + FORMATION[k][1], name: CREW_NAME[id], wander: 0, speed: 1 });
      n.crewId = id;
      return { id, n };
    });
    sfx.objective();
    G.ui.toast(`${this.crew.map((c) => c.n.name).join(' and ')} ${this.crew.length > 1 ? 'are' : 'is'} with you. They fight beside you in every gunfight. H to send them away.`, 'Crew');
  }
  dismiss() { for (const c of this.crew) c.n.char.root.parent?.remove(c.n.char.root); this.crew = []; }
  // Crew members who can fight right now (for gunplay.js).
  fighters() { return this.crew.filter((c) => c.n.char.root.visible && c.n.char.root.parent === this.L.root).map((c) => c.n); }

  // ------------------------------------------------ Salamanca corner crews
  updateCorner(dt) {
    const G = this.G, L = this.L;
    if (L.id !== 'abq' || !G.empire?.E || this.corner || this.ow.police || this.ow.crime) return;
    this.cornerT -= dt;
    if (this.cornerT > 0) return;
    const spot = this.ow.findSpot(L, 35, 70, 2.2) || this.ow.findSpot(L, 22, 90, 1.6);
    if (!spot) { this.cornerT = 5; return; }
    this.cornerT = L.city ? rnd(70, 120) : rnd(110, 170);
    const id = `corner${++this.cornerN}`;
    const thugs = [0, 1, 2].map((i) => { const a = i * 2.1 + 0.3; return { look: 'cartel', dx: Math.cos(a) * 1.8, dz: Math.sin(a) * 1.8, yaw: a }; });
    const d = this.ow.startStreetFight({
      id, name: 'Salamanca corner crew', at: spot, thugs, guns: true, size: 7, speaker: 'Salamanca dealer',
      barks: ['This corner belongs to Tío Hector, pollero.', '¿Qué miras, viejo? Keep walking — or don’t.'],
      loseMsg: 'Hector’s dealers left you on Central Avenue.',
    });
    this.corner = { id, d };
    G.ui.toast(`Salamanca dealers are selling on ${L.zoneAt(spot[0], spot[1])} (red on the map). Clear the corner — their stash is yours.`, 'Corner crew', true);
  }

  // ------------------------------------------------ events and lifecycle
  onEvent(e) {
    if (this.corner && e === 'won:' + this.corner.id) {
      const wit = this.witnesses(26);
      this.consequence({ money: Math.round(rnd(2000, 5000) / 100) * 100, fear: 6, rep: 2, heat: wit >= 3 ? 7 : 4 }, 'Cleared a Salamanca corner');
      this.corner = null;
    } else if (this.corner && e === 'escaped:' + this.corner.id) this.corner = null;
  }
  onEnter(L) {
    this.holster(true);
    if (L.city && !L.chopNpc) {
      L.chopNpc = true;
      const C = CITY.chop;
      L.storyNpcs.push({ id: 'chopRamon', name: 'Ramón — Del Norte Auto Salvage', look: 'thug2', x: C.contact.x, z: C.contact.z, yaw: 0, wander: 0,
        when: (S) => S.present(), talkFn: (T) => this.chopTalk(T) });
    }
    if (L.city) this.refreshWanted(L);
    if (this.corner && this.corner.d.L !== L) this.corner = null;
    if (!this.S.present()) { this.dismiss(); return; }
    const p = this.G.player.pos;
    this.crew.forEach((c, k) => { L.root.add(c.n.char.root); c.n.pos.set(p.x + FORMATION[k][0] * 0.8, 0, p.z + FORMATION[k][1] * 0.8); L.collide(c.n.pos, 0.35); });
    for (const c of this.cars) c.mesh.visible = c.L === L;
  }
  reset() {
    this.holster(true); this.dismiss();
    for (const c of this.cars) c.mesh.parent?.remove(c.mesh);
    this.cars = []; this.corner = null; this.cornerT = 45;
    this.endPursuit(false); this.supply = null; this.supplyT = 0; this.wanted = [];
    for (const b of this.bodies) b.n.char.root.parent?.remove(b.n.char.root);
    this.bodies = [];
  }

  // play mode only: input
  update(dt) {
    const G = this.G, I = G.input, hero = G.hero;
    this.shotHeatT -= dt; this.drawHeatT -= dt; this.gunT += dt;
    if (I.pressed('KeyG')) { if (this.armed) this.holster(); else this.draw(); }
    if (I.pressed('KeyH') && this.S.present()) this.callCrew();
    if (this.armed && this.blocked()) this.holster(true);
    if (this.armed) {
      const aiming = this.aiming;
      this.cool -= dt; this.flashT -= dt;
      this.pflash.visible = this.flashT > 0;
      hero.pose.point = THREE.MathUtils.lerp(hero.pose.point || 0, aiming || this.cool > 0 ? 1 : 0.15, Math.min(1, dt * 12));
      this.cross.classList.toggle('hip', !aiming);
      if (this.reloadT > 0) {
        this.reloadT -= dt;
        if (this.reloadT <= 0) { this.ammo = MAG; this.renderAmmo(); sfx.click(); }
      } else if (I.pressed('KeyR') && this.ammo < MAG) { this.reloadT = 1.5; this.renderAmmo(); sfx.click(); }
      else if ((I.pressed('KeyF') || (I.pressed('Mouse0') && I.locked)) && this.cool <= 0) {
        if (this.ammo <= 0) { sfx.click(); this.reloadT = 1.5; this.renderAmmo(); } else this.fire(aiming);
      }
    }
    if (this.S.present()) this.updateCorner(dt);
  }

  // every frame while a location is shown
  tick(dt) {
    const G = this.G, L = this.L, p = G.player.pos, mode = G.mode;
    if (!L) return;
    for (let k = this.tracers.length - 1; k >= 0; k--) {
      const t = this.tracers[k]; t.t -= dt;
      if (t.t <= 0) { t.line.parent?.remove(t.line); this.tracers.splice(k, 1); }
    }
    // bodies fall, then get cleared away and someone new walks the street
    for (let k = this.bodies.length - 1; k >= 0; k--) {
      const b = this.bodies[k]; b.t += dt;
      const f = Math.min(1, b.t * 3), n = b.n;
      n.char.root.position.set(n.pos.x, 0.16 * f * f, n.pos.z);
      n.char.root.rotation.set(-Math.PI / 2 * f * f, n.fallYaw, 0, 'YXZ');
      if (b.t < 1) n.char.update(dt, 0, false);
      if (b.t > 45 && (b.L !== L || Math.hypot(n.pos.x - p.x, n.pos.z - p.z) > 30)) {
        n.char.root.parent?.remove(n.char.root);
        this.bodies.splice(k, 1);
        this.respawnPed(b.L);
      }
    }
    // stolen cars go back into traffic after a while
    for (let k = this.respawns.length - 1; k >= 0; k--) {
      const r = this.respawns[k]; r.t -= dt;
      if (r.t <= 0 && r.L === L) {
        const s = r.rec;
        const [cname, color] = pick(TRAFFIC_COLORS);
        L.addTraffic(color, s.path, s.length, s.p + s.length / 2, Math.random() < 0.3 ? 'suv' : 'sedan');
        L.traffic[L.traffic.length - 1].colorName = cname;
        this.respawns.splice(k, 1);
      }
    }
    if (this.pursuit) this.updatePursuit(dt);
    if (L.city && (mode === 'play' || mode === 'talk')) this.cityTick(dt);
    this.renderDrive();
    // drivers stop for someone at the door, and freeze for a gun
    for (const c of L.traffic || []) {
      const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
      c.held = G.mode === 'play' && !G.driving && (d < 4.2 || (this.armed && d < 10));
    }
    // parked cars are solid
    for (const c of this.cars) {
      if (c.L !== L || c === G.drivingCar) continue;
      const hx = Math.sin(c.mesh.rotation.y), hz = Math.cos(c.mesh.rotation.y);
      for (const who of [p, ...L.npcs.map((n) => n.pos)]) {
        for (const off of [-1.2, 1.2]) {
          const cx = c.pos.x + hx * off, cz = c.pos.z + hz * off, dx = who.x - cx, dz = who.z - cz, d = Math.hypot(dx, dz), min = 1.5;
          if (d < min && d > 1e-5) { who.x += (dx / d) * (min - d); who.z += (dz / d) * (min - d); }
        }
      }
    }
    // the crew walks with you; out of sight in cutscenes and while you drive
    const show = (mode === 'play' || mode === 'talk' || mode === 'fight') && !G.driving && this.S.present();
    const story = [...(L.storyNpcObjs?.values() || [])];
    this.crew.forEach((c, k) => {
      const n = c.n;
      const twin = story.some((s) => s.def?.look === CREW_LOOK[c.id] && s.char.root.visible);
      n.char.root.visible = show && !twin;
      if (!n.char.root.visible) { n.pos.set(p.x + FORMATION[k][0], 0, p.z + FORMATION[k][1]); return; }
      const yaw = G.player.modelYaw;
      const tx = p.x + FORMATION[k][0] * Math.cos(yaw) + FORMATION[k][1] * Math.sin(yaw);
      const tz = p.z - FORMATION[k][0] * Math.sin(yaw) + FORMATION[k][1] * Math.cos(yaw);
      const dx = tx - n.pos.x, dz = tz - n.pos.z, d = Math.hypot(dx, dz);
      let sp = 0;
      if (d > 0.6) {
        sp = d > 6 ? 6.2 : d > 2.5 ? 4 : 2;
        n.pos.x += (dx / d) * Math.min(d, sp * dt); n.pos.z += (dz / d) * Math.min(d, sp * dt);
        if (n.aimYaw == null) n.yaw = Math.atan2(dx, dz);
      } else if (n.aimYaw == null) n.yaw += Math.atan2(Math.sin(yaw - n.yaw), Math.cos(yaw - n.yaw)) * Math.min(1, dt * 3);
      if (n.aimYaw != null) n.yaw = n.aimYaw;
      if (d > 30) n.pos.set(tx, 0, tz);
      L.collide(n.pos, 0.35);
      n.char.root.position.copy(n.pos);
      n.char.root.rotation.y = n.yaw;
      n.char.update(dt, sp, false);
    });
  }
  cityTick(dt) {
    const G = this.G, L = this.L, p = G.player.pos, car = G.drivingCar;
    this.supplyT -= dt;
    const stopped = car && Math.abs(G.ride.speed) < 1.5;
    if (this.supply) {
      this.supply.t -= dt;
      if (this.supply.t <= 0) this.failSupply('Too slow. The buyer walked, and Madrigal wants to know why.');
      else if (car === this.supply.car && stopped && Math.hypot(p.x - this.supply.drop.x, p.z - this.supply.drop.z) < 8) this.deliverSupply();
    }
    if (stopped && G.mode === 'play') {
      const C = CITY.chop;
      if (Math.hypot(p.x - C.bay.x, p.z - C.bay.z) < 7 && this.cars.includes(car)) {
        if (this.pursuit || this.ow.police) { if (this.chopWarnT <= 0) { this.chopWarnT = 6; G.ui.toast('Ramón pulls the door down. "Not with cops on you, man."', 'Del Norte Auto Salvage', true); } }
        else this.sell(car);
      } else if (Math.hypot(p.x - CITY.dock.x, p.z - CITY.dock.z) < 7 && this.cars.includes(car) && this.supplyReady()) this.startSupply(car);
    }
    this.chopWarnT = (this.chopWarnT || 0) - dt;
    // keep the streets around Gus busy: pedestrians far behind him reappear ahead
    this.recycleT -= dt;
    if (this.recycleT <= 0) {
      this.recycleT = 0.4;
      const n = L.npcs.find((q) => q.isPed && !(q.fleeT > 0) && Math.hypot(q.pos.x - p.x, q.pos.z - p.z) > 120);
      const spot = n && this.ow.findSpot(L, 45, 100, 1);
      if (spot) {
        n.pos.set(spot[0], 0, spot[1]); n.home.copy(n.pos); n.state = 'idle'; n.timer = Math.random() * 2; n.robbed = false;
        n.char.root.position.copy(n.pos);
      }
    }
  }
  respawnPed(L) {
    if (!L.pedCount) return;
    const p = this.G.player.pos, B = L.bounds;
    for (let k = 0; k < 60; k++) {
      const x = rnd(B.minX, B.maxX), z = rnd(B.minZ, B.maxZ);
      if (!L.isFree(x, z, 1) || Math.hypot(x - p.x, z - p.z) < 35) continue;
      const lines = PED_LINES[L.pedLines] || PED_LINES.santiago || ['…'];
      const n = new NPC(L.root, { look: randomLook(), x, z, lines: [pick(lines)], wander: L.interior ? 3 : 40 });
      n.isPed = true; L.npcs.push(n);
      return;
    }
  }
}
