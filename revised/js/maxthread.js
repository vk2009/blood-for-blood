// THE MAX THREAD (checkpoint 3) — the game's argument made personal.
// Gus's villainy is grief turned into strategy, so Max has to be someone the
// player misses. Three pieces carry that:
//   1. "The Recipe" — a playable memory of the night before Los Pollos opened:
//      cooking Mamá's chicken with Max, the joke, the photograph.
//   2. Echoes — after every blow against the Salamancas and the cartel, a line
//      Max once said surfaces for a moment, with a flash of the past.
//   3. The empty chair — after the revenge is finished, Gus cooks the recipe
//      alone, sets two plates, and Max's voice finishes the joke.
import * as THREE from 'three';
import { sfx } from './sfx.js';
import * as cook from './cookgame.js';

const sleep = (d, s) => d.wait(s);
function sitAt(a, x, z, yaw) { a.pos.set(x, Math.max(0, 0.56 - 0.48 * a.h), z); a.yaw = yaw; a.pose.sit = 1; a.noCollide = true; a.sync(); }
function plate(withFood = true) {
  const g = new THREE.Group();
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.025, 20), new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.4 }));
  g.add(p);
  if (withFood) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshStandardMaterial({ color: '#b5651d', roughness: 0.6 }));
    c.scale.set(1.3, 0.7, 1); c.position.y = 0.04; g.add(c);
  }
  return g;
}

// ---------------------------------------------------------------- echoes
// Lines Max said, in the order the player has heard them.
export const STRIKE_ECHOES = [
  'Relax, Generalísimo.',                                   // the pool, before it happened
  'Let me do the talking. Don Eladio likes me.',
  'We came to ask permission. Like gentlemen.',
];
export const ECHO_EVENTS = {
  'won:twins1': 'You worry too much, General. Nobody drowns in a kitchen.',
  'won:twins2': 'You worry too much, General. Nobody drowns in a kitchen.',
  'won:bolsaVilla': 'Eat anyway. For me.',
  'won:eladioBoss': 'Two brothers. One cooks the chicken…',
  'won:ranchHector': 'Smile, Emilio. It is for the wall.',
};

// ---------------------------------------------------------------- the recipe (memory)
export const MAX_CONVOS = {
  async rcWash(T, G) {
    await T.say('', '*Three chickens in the sink. Cold water. Mateo leans on the counter and watches you work.*');
    T.close();
    if (await cook.wash() == null) return;
    await T.say('Mateo', '*He hands you a towel.* Clean enough to salute.');
    G.setFlag('rc:wash'); G.emit('rc:wash');
  },
  async rcSpice(T, G) {
    if (!G.S.flag('rc:wash')) { await T.say('Emilio', '(The chickens first.)'); return; }
    if (G.has('photo')) await T.say('', '*You prop Mamá’s photo against the spice tins, writing side out. “Pollo asado — for when you have a kitchen of your own, mijo.”*');
    else await T.say('', '*You do not need the recipe written down. You watched her make it a hundred times with half the ingredients.*');
    T.close();
    const r = await cook.spice(G.has('photo'));
    if (r == null) return;
    G.setFlag(r.aji ? 'rc:aji' : 'rc:exact');
    G.setFlag('rc:spice'); G.emit('rc:spice');
  },
  async rcOven(T, G) {
    if (!G.S.flag('rc:spice')) { await T.say('Emilio', '(Not yet. Her chicken is not ready.)'); return; }
    T.close();
    if (await cook.oven() == null) return;
    await T.say('', '*The oven door shuts. The whole empty restaurant starts to smell like Cerro Barón.*');
    await T.say('Mateo', 'Forty minutes. Come — sit. Tomorrow we will not sit down for a year.');
    G.emit('rc:oven');
  },
  async rcMateo(T) {
    await T.say('Mateo', 'Tomorrow the whole street comes. Tonight it is only us, and your mother’s chicken. Go on — I am watching.');
  },
};
export const MAX_USE = { 'rc:sink': 'rcWash', 'rc:spice': 'rcSpice', 'rc:oven': 'rcOven' };

function recipeStep(S) {
  if (!S.flag('rc:wash')) return { t: 'Wash the chickens at the sink', x: -5.6, z: -4.2 };
  if (!S.flag('rc:spice')) return { t: 'Rub them with Mamá’s spices', x: -1.5, z: -4.4 };
  return { t: 'Put them in the oven', x: 3.2, z: -4.3 };
}

export const MAX_BEATS = {
  recipeCook: {
    id: 'recipeCook', type: 'goal', look: 'emilioCivil', loc: 'pollosIn', spawn: 'counter', banner: true, mood: 'night',
    text: (S) => `The night before the opening — cook Mamá’s chicken with Mateo. ${recipeStep(S).t}`,
    target: (S) => { const s = recipeStep(S); return { loc: 'pollosIn', x: s.x, z: s.z }; },
    done: (e) => e === 'rc:oven',
  },
  recipeScene: {
    id: 'recipeScene', type: 'scene', inPlace: true,
    async play(d, G) {
      d.set('pollosIn');
      G.setMood('night');
      const e = d.actor('emilio', 'emilioCivil', 0, 0, 0); sitAt(e, -0.8, 1.5, -Math.PI / 2);
      const m = d.actor('mateo', 'max', 0, 0, 0); sitAt(m, -2.2, 1.5, Math.PI / 2);
      d.cam([-1.5, 1.55, 3.6], [-1.5, 1.0, 1.4], { to: [-1.5, 1.45, 3.1], dur: 14 });
      await d.fadeIn(0.8);
      await d.say('', '*The chairs are still in plastic. The paint on the menu board is still wet. Two men wait for an oven.*');
      await d.say('Mateo', 'Can I tell you something embarrassing, Emilio? I cannot swim.');
      await d.say('Emilio', 'You grew up in Valparaíso. There is an ocean at the bottom of every street.');
      await d.say('Mateo', 'And I looked at it every day from very far away. *He laughs.* Do not tell anyone. A man has his reputation.');
      const c = await d.choose(['“Then stay away from pools.”', '“I will teach you. Sundays.”'], 0, 'Mateo');
      if (c === 0) await d.say('Mateo', '*He laughs.* You worry too much, General. Nobody drowns in a kitchen.');
      else { await d.say('Mateo', 'Sundays. You will drown me out of efficiency.'); G.setFlag('rc:swim'); }
      await sleep(d, 0.6);
      await d.say('', '*Forty minutes later the oven timer rings. Mateo points at the kitchen with his fork.* That is yours, General.');
      const doneness = await cook.pull();
      if (doneness === 'burnt') G.setFlag('rc:burnt');
      await d.say('', '*Mateo brings two plates from the kitchen and puts one in front of you.*');
      const p1 = d.prop(plate(), -0.95, 0.76, 1.5), p2 = d.prop(plate(), -2.05, 0.76, 1.5);
      void p1; void p2;
      await d.say('Emilio', 'I am not hungry.');
      await d.say('Mateo', 'You are never hungry. You were not hungry in the army, you are not hungry now. Eat anyway. For me.');
      await d.say('Mateo', 'You know the name is a joke, yes? Los Pollos Hermanos. Two brothers. One cooks the chicken—');
      await d.say('Emilio', '—and the other one?');
      await d.say('Mateo', 'The other one makes him sit down and eat it. *He pushes your plate an inch closer.* Because the cook is a stubborn chileno who is never hungry.');
      await d.choose(['Eat'], 0, 'Mamá’s chicken');
      if (G.S.flag('rc:burnt')) await d.say('', '*The skin is black on one side. Mateo takes the black side for himself without a word.*');
      await d.say('', G.S.flag('rc:aji')
        ? '*It is too hot. It is exactly right. For one second you are eight years old, and there is enough.*'
        : '*It tastes exactly the way it did on Cerro Barón. For one second you are eight years old, and there is enough.*');
      await sleep(d, 0.6);
      await d.say('Mateo', '*He takes a borrowed camera out of his jacket.* For the wall. Tomorrow we are famous. Smile, Emilio. It is for the wall.');
      await d.say('Emilio', 'You smile. You will need practice for when you see the electricity bill.');
      d.cam([-0.2, 1.45, 1.5], [-2.2, 1.35, 1.5]);
      await d.say('', '*Mateo laughs so hard the camera shakes.*');
      G.flash(); sfx.click();
      await sleep(d, 1.2);
      await d.say('', '*Click. Max behind the table, laughing at something you said.*');
      G.setFlag('mem:recipe');
      await d.fadeOut(1.2);
      G.setMood(null);
    },
  },

  // ---------------------------------------------------------------- the empty chair (epilogue)
  epilogue: {
    id: 'epilogue', type: 'goal', look: 'emilioCivil', loc: 'pollosABQ', spawn: 'entry', mood: 'night',
    text: (S) => (S.flag('ep:cook') ? 'Set the table. Sit down.' : 'Los Pollos Hermanos is closed. Cook Mamá’s chicken in the kitchen'),
    target: (S) => (S.flag('ep:cook') ? { loc: 'pollosABQ', x: -2, z: 2.5 } : { loc: 'pollosABQ', x: -1.0, z: -5.0 }),
    done: (e) => e === 'ep:sit',
  },
  epilogueEnd: {
    id: 'epilogueEnd', type: 'scene', inPlace: true,
    async play(d, G) {
      d.set('pollosABQ');
      G.setMood('night');
      const g = d.actor('gus', 'emilioCivil', 0, 0, 0); sitAt(g, -1.3, 2.5, -Math.PI / 2);
      d.prop(plate(), -1.75, 0.76, 2.5);
      d.prop(plate(), -2.27, 0.76, 2.5);
      d.cam([-2.0, 1.5, 4.9], [-2.0, 0.95, 2.5], { to: [-2.0, 1.4, 4.2], dur: 16 });
      await d.fadeIn(1.0);
      await d.say('', '*Two plates. One chair pulled out. The other one he leaves pushed in, the way you leave a chair for someone who is late.*');
      await sleep(d, 1.0);
      await d.say('Gustavo', 'Two brothers, Max. One cooks the chicken.');
      await sleep(d, 1.6);
      document.body.classList.add('echo-flash'); sfx.splash();
      await d.say('Max', '…and the other one makes him sit down and eat it.');
      document.body.classList.remove('echo-flash');
      await sleep(d, 0.8);
      d.cam([-0.6, 1.35, 3.0], [-1.3, 1.4, 2.5]);
      const c = await d.choose(['Eat. For him.', 'Cover the second plate. Get up. There is work in the morning.'], 0, 'Gustavo');
      if (c === 0) {
        await d.say('', '*He eats slowly. It tastes the way it did in Santiago. When he is finished he sits for a long time across from the plate nobody touched.*');
      } else {
        await d.say('', '*He covers the second plate and puts it in the refrigerator. He straightens his tie in the dark window. At six tomorrow, Los Pollos Hermanos opens on time.*');
      }
      await d.say('Gustavo', 'I am not hungry.');
      await sleep(d, 1.4);
      await d.fadeOut(1.8);
      G.setMood(null);
      await d.card('', 'Gustavo Fring ran the most successful operation in the history of the American Southwest.\nEvery man who stood at the edge of that pool is dead.\n\nHe paid for it with his mother’s name, his own name, and the only friend he ever had.\nThe second chair is still empty.', 10);
      G.endGame();
    },
  },
};
export const EP_CONVOS = {
  async epCook(T, G) {
    if (G.S.flag('ep:cook')) { await T.say('Gustavo', '(It is ready.)'); return; }
    await T.say('', '*The fryers are off. He does not use them. He finds a pan, lights the old gas ring, and makes it the slow way.*');
    if (G.has('recipe')) await T.say('', '*Mamá’s recipe is propped against the salt. He does not read it. He has not needed to read it for twenty years.*');
    await T.say('', '*He makes two portions without deciding to.*');
    G.setFlag('ep:cook'); G.emit('ep:cook');
  },
  async epSit(T, G) {
    if (!G.S.flag('ep:cook')) { await T.say('Gustavo', '(The chicken first.)'); return; }
    G.emit('ep:sit');
  },
};
export const EP_USE = { 'ep:cook': 'epCook', 'ep:sit': 'epSit' };

// ---------------------------------------------------------------- bridges into / out of the memory
export const MAX_BRIDGES = {
  async recipeIn(d, G) {
    d.set('pollosABQ');
    const g = d.actor('gus', 'emilioCivil', 5.6, -2.4, Math.PI);
    d.cam([4.6, 1.6, -0.4], [5.6, 1.7, -5.9], { to: [5.0, 1.62, -1.2], dur: 10 });
    await d.fadeIn(0.8);
    void g;
    await d.say('', '*After Hector leaves, Gustavo stands in front of the photograph in his office for a long time.*');
    await d.say('Gustavo', '(He swam very pretty.)');
    await d.say('Gustavo', '(Max could not swim. He told me so the night before we opened. He was laughing.)');
    G.flash(); sfx.bell?.();
    await d.fadeOut(0.5);
    await d.card('Memory', 'Santiago — 1984.\nThe night before Los Pollos Hermanos opened.', 3.6);
  },
  async recipeOut(d, G) {
    G.flash();
    await d.card('', 'Albuquerque.\nThe photograph is still on the wall: Max, laughing at something Gus said.\nHe no longer remembers what it was.', 5.5);
  },
  async epilogueIn(d, G) {
    await d.card('', 'Albuquerque. That night.\nThe restaurant is closed. Everyone has gone home.', 4.5);
  },
};
