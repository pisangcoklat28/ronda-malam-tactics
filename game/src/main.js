// RONDA MALAM entry point: screens, selection, the enemy-phase animation
// queue, and wiring between input, world logic and rendering.

import { BOARD_X, BOARD_Y, DEFAULT_SEED, TILE } from './config.js';
import {
  aliveEnemies, aliveHeroes, applyUpgrade, doAttack, doMove, doSiaga,
  doSpecial, doWait, endRound, heroes, manhattan, newCampaign, reachable,
  specialTargets, stepEnemy, unitAt,
} from './world.js';
import {
  BUTTONS, RESTART_BUTTON, START_BUTTON, drawBattle, drawEnd, drawTitle,
  drawUpgrade, upgradeCardRect,
} from './render.js';
import { canvasPoint, inRect, keyIntent, tileAt } from './input.js';
import { play } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? DEFAULT_SEED) || DEFAULT_SEED;
const shot = params.get('shot');

let state = newCampaign(seed);
let screen = 'title'; // title | battle | upgrade | end
let selectedId = null;
let mode = 'move'; // move | attack | special
let floaters = [];
let banner = null;
let bannerUntil = 0;
let animating = false;
const animPos = new Map();

const selected = () => state.units.find((u) => u.id === selectedId) ?? null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function select(unit) {
  if (!unit) return;
  selectedId = unit.id;
  mode = 'move';
  play('select');
}

function selectKind(kind) {
  const hero = heroes(state).find((h) => h.kind === kind);
  if (hero) selectedId = hero.id;
}

function drainEvents() {
  const events = state.events.splice(0);
  for (const event of events) {
    if (event.type === 'float') {
      floaters.push({ ...event, age: 0, born: performance.now() });
    }
    if (event.type === 'banner') {
      banner = event.text;
      bannerUntil = performance.now() + 1400;
    }
    if (event.sound) play(event.sound);
  }
  return events;
}

function syncScreen() {
  if (state.phase === 'upgrade') screen = 'upgrade';
  else if (state.phase === 'won' || state.phase === 'lost') {
    if (screen !== 'end') play(state.phase === 'won' ? 'win' : 'lose');
    screen = 'end';
  } else if (screen === 'upgrade' || screen === 'end') screen = 'battle';
  const sel = selected();
  if (!sel || !sel.alive) {
    const next = aliveHeroes(state).find((h) => h.ap > 0) ?? aliveHeroes(state)[0];
    if (next) selectedId = next.id;
  }
  status.textContent = state.log[state.log.length - 1] ?? '';
}

function afterPlayerAction() {
  drainEvents();
  const sel = selected();
  if (sel && sel.alive && sel.ap <= 0 && state.phase === 'player') {
    const next = aliveHeroes(state).find((h) => h.ap > 0);
    if (next) { selectedId = next.id; mode = 'move'; }
  }
  syncScreen();
}

async function animateEnemyPhase() {
  if (animating) return;
  animating = true;
  drainEvents();
  await sleep(650); // banner: penjahat bergerak
  let guard = 0;
  while (state.phase === 'enemy' && guard++ < 40) {
    const before = new Map(state.units.map((u) => [u.id, { x: u.x, y: u.y }]));
    const more = stepEnemy(state);
    const events = drainEvents();
    // Slide any unit that moved this activation.
    const moves = events.filter((e) => e.type === 'move');
    if (moves.length) {
      const start = performance.now();
      const dur = 320;
      await new Promise((resolve) => {
        const tick = (now) => {
          const t = Math.min(1, (now - start) / dur);
          for (const move of moves) {
            const fx = BOARD_X + move.from.x * TILE + TILE / 2;
            const fy = BOARD_Y + move.from.y * TILE + TILE / 2;
            const tx = BOARD_X + move.to.x * TILE + TILE / 2;
            const ty = BOARD_Y + move.to.y * TILE + TILE / 2;
            animPos.set(move.unitId, [fx + (tx - fx) * t, fy + (ty - fy) * t]);
          }
          if (t < 1) requestAnimationFrame(tick);
          else { animPos.clear(); resolve(); }
        };
        requestAnimationFrame(tick);
      });
    }
    void before;
    syncScreen();
    if (!more || state.phase !== 'enemy') break;
    await sleep(420);
  }
  drainEvents();
  const next = aliveHeroes(state).find((h) => h.ap > 0) ?? aliveHeroes(state)[0];
  if (next) selectedId = next.id;
  mode = 'move';
  animating = false;
  syncScreen();
}

function pressEndRound() {
  if (screen !== 'battle' || state.phase !== 'player' || animating) return;
  if (endRound(state)) animateEnemyPhase();
}

function pressButton(id) {
  const sel = selected();
  if (id === 'end') { pressEndRound(); return; }
  if (!sel || sel.side !== 'hero' || state.phase !== 'player' || animating) return;
  if (id === 'attack') { mode = mode === 'attack' ? 'move' : 'attack'; play('select'); }
  if (id === 'special') {
    if (sel.kind === 'harjo' || sel.kind === 'wiryo') {
      if (doSpecial(state, sel)) afterPlayerAction();
    } else {
      mode = mode === 'special' ? 'move' : 'special';
      play('select');
    }
  }
  if (id === 'siaga' && doSiaga(state, sel)) afterPlayerAction();
  if (id === 'wait' && doWait(state, sel)) afterPlayerAction();
}

function clickTile(x, y) {
  if (screen !== 'battle' || state.phase !== 'player' || animating) return;
  const clicked = unitAt(state, x, y);
  const sel = selected();
  if (mode === 'special' && sel) {
    if (clicked && specialTargets(state, sel).some((t) => t.id === clicked.id)) {
      if (doSpecial(state, sel, clicked)) { mode = 'move'; afterPlayerAction(); }
      return;
    }
    mode = 'move';
    return;
  }
  if (clicked && clicked.side === 'hero') { select(clicked); return; }
  if (clicked && clicked.side === 'enemy') {
    if (sel && sel.side === 'hero' && manhattan(sel.x, sel.y, clicked.x, clicked.y) <= sel.range) {
      if (doAttack(state, sel, clicked)) afterPlayerAction();
    } else if (clicked) {
      selectedId = clicked.id; // inspect the enemy in the panel
      mode = 'move';
    }
    return;
  }
  if (sel && sel.side === 'hero' && doMove(state, sel, x, y)) afterPlayerAction();
}

function start() {
  state = newCampaign(seed);
  floaters = [];
  banner = null;
  mode = 'move';
  selectKind('harjo');
  screen = 'battle';
  syncScreen();
}

canvas.addEventListener('pointerdown', (event) => {
  const [px, py] = canvasPoint(canvas, event);
  if (screen === 'title') {
    if (inRect(px, py, START_BUTTON)) start();
    return;
  }
  if (screen === 'end') {
    if (inRect(px, py, RESTART_BUTTON)) start();
    return;
  }
  if (screen === 'upgrade') {
    state.upgradeChoices.forEach((upgrade, i) => {
      if (inRect(px, py, upgradeCardRect(i)) && applyUpgrade(state, upgrade.id)) {
        drainEvents();
        selectKind('harjo');
        screen = 'battle';
        syncScreen();
      }
    });
    return;
  }
  for (const button of BUTTONS) {
    if (inRect(px, py, button)) { pressButton(button.id); return; }
  }
  const tile = tileAt(px, py);
  if (tile) clickTile(tile.x, tile.y);
});

window.addEventListener('keydown', (event) => {
  const intent = keyIntent(event);
  if (!intent) return;
  if (screen === 'title' && (intent.type === 'end' || intent.type === 'select')) { start(); return; }
  if (screen === 'end' && intent.type === 'end') { start(); return; }
  if (screen === 'upgrade') {
    if (intent.type === 'select' && intent.index < state.upgradeChoices.length) {
      const upgrade = state.upgradeChoices[intent.index];
      if (applyUpgrade(state, upgrade.id)) {
        drainEvents();
        selectKind('harjo');
        screen = 'battle';
        syncScreen();
      }
    }
    return;
  }
  if (screen !== 'battle') return;
  event.preventDefault();
  if (intent.type === 'end') pressEndRound();
  else if (intent.type === 'cancel') mode = 'move';
  else if (intent.type === 'select') {
    const hero = heroes(state)[intent.index];
    if (hero && hero.alive) select(hero);
  } else if (intent.type === 'next') {
    const pool = aliveHeroes(state).filter((h) => h.ap > 0);
    const list = pool.length ? pool : aliveHeroes(state);
    const idx = list.findIndex((h) => h.id === selectedId);
    if (list.length) select(list[(idx + 1) % list.length]);
  } else if (intent.type === 'special') pressButton('special');
  else if (intent.type === 'siaga') pressButton('siaga');
});

function uiState() {
  const sel = selected();
  const canAct = screen === 'battle' && state.phase === 'player' && !animating
    && sel && sel.side === 'hero' && sel.alive && sel.ap > 0;
  const enabled = new Set();
  if (screen === 'battle' && state.phase === 'player' && !animating) enabled.add('end');
  if (canAct) {
    enabled.add('attack').add('siaga').add('wait');
    if (sel.cd <= 0) enabled.add('special');
  }
  let reach = null;
  let targets = [];
  if (canAct && mode === 'move') {
    reach = reachable(state, sel);
    targets = aliveEnemies(state).filter((e) => manhattan(sel.x, sel.y, e.x, e.y) <= sel.range);
  } else if (canAct && mode === 'attack') {
    targets = aliveEnemies(state).filter((e) => manhattan(sel.x, sel.y, e.x, e.y) <= sel.range);
  } else if (canAct && mode === 'special') {
    targets = specialTargets(state, sel);
  }
  const now = performance.now();
  floaters = floaters.filter((f) => now - f.born < 1150);
  for (const f of floaters) f.age = now - f.born;
  return {
    selectedId, mode, reachable: reach, targets, floaters,
    banner: now < bannerUntil ? banner : null,
    enabledButtons: enabled, animPos,
  };
}

function frame() {
  if (screen === 'title') drawTitle(ctx, state);
  else if (screen === 'upgrade') drawUpgrade(ctx, state);
  else if (screen === 'end') drawEnd(ctx, state);
  else drawBattle(ctx, state, uiState());
  requestAnimationFrame(frame);
}

// Staging / harness entry.
if (shot) {
  const staged = applyShot(state, shot);
  screen = staged.screen;
  selectKind(staged.selectedKind);
  drainEvents();
  floaters = [];
  banner = null;
  syncScreen();
  if (shot === 'title') screen = 'title';
  if (shot === 'upgrade') screen = 'upgrade';
  if (shot === 'victory') screen = 'end';
  if (shot === 'battle') screen = 'battle';
} else {
  selectKind('harjo');
}
frame();

// Playtest harness handle: real state, real actions, no shortcuts.
window.__ronda = {
  get state() { return state; },
  get screen() { return screen; },
  get selected() { return selected(); },
  get animating() { return animating; },
  start,
  clickTile,
  endRound: pressEndRound,
  select: (kind) => selectKind(kind),
};
