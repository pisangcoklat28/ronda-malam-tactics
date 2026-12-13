// RONDA MALAM world logic — DOM-free, so the same code the player clicks
// is the code the bot plays and the harness simulates headlessly.

import {
  ALARM_MAX, AP_PER_ROUND, BETWEEN_POST_HEAL, COLS, ENCOUNTERS, ENEMIES,
  FLANK_BONUS, HEROES, HOUSE_LOOT, HOUSES_EMPTIED_TO_LOSE, POS_HEAL, ROWS,
  SIAGA_DAMAGE, SIAGA_RANGE, TERRAIN, UPGRADES, WARGA_DAMAGE, WARGA_HEAL,
} from './config.js';
import { mulberry32, shuffled, wobble } from './random.js';

export const key = (x, y) => `${x},${y}`;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

let nextId = 1;

function makeUnit(side, kind, x, y, mods, carriedHp) {
  const base = side === 'hero' ? HEROES.find((h) => h.kind === kind) : ENEMIES[kind];
  const maxHp = base.hp + (side === 'hero' ? mods.maxHp : 0);
  return {
    id: nextId++, side, kind, x, y,
    name: base.name, role: base.role ?? '', color: base.color,
    intent: base.intent ?? null, boss: Boolean(base.boss),
    maxHp, hp: carriedHp ?? maxHp,
    move: base.move + (side === 'hero' ? mods.move : 0),
    dmg: base.dmg + (side === 'hero' ? mods.dmg : 0),
    range: base.range,
    special: base.special ?? null,
    ap: AP_PER_ROUND, cd: 0, buff: 0,
    stunned: false, slow: false, siaga: false, alive: true,
  };
}

export function newCampaign(seed) {
  const state = {
    seed, rng: mulberry32(seed),
    mods: { maxHp: 0, dmg: 0, move: 0, heal: 0, senterCd: 0, alarmStart: 0 },
    ownedUpgrades: [],
    heroHp: {}, // kind -> hp carried between posts (null = full)
    encounterIdx: 0,
    phase: 'player', // player | enemy | upgrade | won | lost
    round: 1, alarm: 0, wargaUsed: false,
    map: [], houses: new Map(), units: [],
    log: [], events: [], enemyQueue: [],
    upgradeChoices: [], loseReason: '',
    stats: { postsHeld: 0, lootSaved: 0, housesEmptied: 0, roundsTotal: 0 },
  };
  setupEncounter(state, 0);
  return state;
}

export function setupEncounter(state, idx) {
  const enc = ENCOUNTERS[idx];
  state.encounterIdx = idx;
  state.map = enc.map.map((row) => row.split(''));
  state.houses = new Map();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (state.map[y][x] === 'R') state.houses.set(key(x, y), { x, y, loot: HOUSE_LOOT });
    }
  }
  state.units = [];
  for (const hero of HEROES) {
    const carried = state.heroHp[hero.kind];
    state.units.push(makeUnit('hero', hero.kind, hero.start[0], hero.start[1], state.mods, carried ?? undefined));
  }
  for (const [kind, x, y] of enc.enemies) {
    state.units.push(makeUnit('enemy', kind, x, y, state.mods));
  }
  state.round = 1;
  state.alarm = state.mods.alarmStart;
  state.wargaUsed = false;
  state.phase = 'player';
  state.enemyQueue = [];
  state.emptiedThis = 0;
  log(state, `${enc.name}. ${enc.brief}`);
}

export const heroes = (s) => s.units.filter((u) => u.side === 'hero');
export const enemies = (s) => s.units.filter((u) => u.side === 'enemy');
export const aliveHeroes = (s) => heroes(s).filter((u) => u.alive);
export const aliveEnemies = (s) => enemies(s).filter((u) => u.alive);
export const unitAt = (s, x, y) => s.units.find((u) => u.alive && u.x === x && u.y === y) ?? null;
export const terrainAt = (s, x, y) => TERRAIN[s.map[y][x]];

export function log(state, text) {
  state.log.push(text);
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

function emit(state, event) {
  state.events.push(event);
  return event;
}

// Dijkstra over terrain costs. Opponents block tiles entirely; allies can
// be passed through but nobody may end a move on an occupied tile.
export function reachable(state, unit, budget = unit.move) {
  const dist = new Map([[key(unit.x, unit.y), 0]]);
  const prev = new Map();
  const queue = [[0, unit.x, unit.y]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, x, y] = queue.shift();
    if (d > dist.get(key(x, y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBoard(nx, ny)) continue;
      const terrain = terrainAt(state, nx, ny);
      if (!Number.isFinite(terrain.cost)) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const nd = d + terrain.cost;
      if (nd > budget) continue;
      if (nd < (dist.get(key(nx, ny)) ?? Infinity)) {
        dist.set(key(nx, ny), nd);
        prev.set(key(nx, ny), key(x, y));
        queue.push([nd, nx, ny]);
      }
    }
  }
  const out = new Map();
  for (const [k, d] of dist) {
    const [x, y] = k.split(',').map(Number);
    if (x === unit.x && y === unit.y) continue;
    if (unitAt(state, x, y)) continue;
    out.set(k, { x, y, cost: d });
  }
  return out;
}

export function coverOf(state, unit) {
  return terrainAt(state, unit.x, unit.y).cover;
}

// "Kepung": a melee attacker whose ally stands on the tile opposite the
// target, across the target from the attacker.
export function flanked(state, attacker, target) {
  if (attacker.range > 1) return false;
  const ox = target.x + (target.x - attacker.x);
  const oy = target.y + (target.y - attacker.y);
  const ally = inBoard(ox, oy) ? unitAt(state, ox, oy) : null;
  return Boolean(ally && ally.side === attacker.side && ally.id !== attacker.id);
}

function addAlarm(state, amount) {
  state.alarm = Math.min(ALARM_MAX, state.alarm + amount);
  if (state.alarm >= ALARM_MAX && !state.wargaUsed) {
    state.wargaUsed = true;
    state.alarm = 0;
    emit(state, { type: 'banner', text: 'WARGA BANGUN! 🔔', sound: 'kentongan' });
    log(state, 'Kentongan sahut-sahutan — WARGA BANGUN! Warga sembuh, penjahat kena gebuk.');
    for (const hero of aliveHeroes(state)) healUnit(state, hero, WARGA_HEAL, 'warga');
    for (const enemy of aliveEnemies(state)) damageUnit(state, null, enemy, WARGA_DAMAGE, 'warga');
  }
}

function healUnit(state, unit, amount, source) {
  if (!unit.alive) return 0;
  const healed = Math.min(amount, unit.maxHp - unit.hp);
  unit.hp += healed;
  if (healed > 0) emit(state, { type: 'float', x: unit.x, y: unit.y, text: `+${healed} HP`, color: '#7be495', sound: source === 'teh' ? 'heal' : null });
  return healed;
}

function damageUnit(state, attacker, target, raw, source) {
  if (!target.alive) return 0;
  const dealt = Math.max(1, raw);
  target.hp -= dealt;
  emit(state, {
    type: 'float', x: target.x, y: target.y,
    text: source === 'siaga' ? `👁 −${dealt}` : `−${dealt}`,
    color: target.side === 'hero' ? '#ff6b5e' : '#ffd76a', sound: 'hit',
  });
  if (target.hp <= 0) {
    target.hp = 0;
    target.alive = false;
    target.siaga = false;
    emit(state, { type: 'float', x: target.x, y: target.y, text: 'TUMBANG!', color: '#ffffff', big: true });
    log(state, `${target.name} tumbang.`);
    if (target.side === 'enemy') addAlarm(state, 1);
  }
  checkEnd(state);
  return dealt;
}

export function checkEnd(state) {
  if (state.phase === 'won' || state.phase === 'lost' || state.phase === 'upgrade') return;
  if (aliveHeroes(state).length === 0) {
    state.phase = 'lost';
    state.loseReason = 'Semua warga ronda tumbang. Kampung gelap malam ini.';
    return;
  }
  if (state.emptiedThis >= HOUSES_EMPTIED_TO_LOSE) {
    state.phase = 'lost';
    state.loseReason = 'Tiga rumah terkuras habis. Ronda gagal menjaga atap warga.';
    return;
  }
  if (aliveEnemies(state).length === 0) {
    state.stats.postsHeld++;
    let loot = 0;
    for (const house of state.houses.values()) loot += house.loot;
    state.stats.lootSaved += loot;
    state.stats.roundsTotal += state.round;
    for (const hero of heroes(state)) state.heroHp[hero.kind] = hero.hp;
    if (state.encounterIdx >= ENCOUNTERS.length - 1) {
      state.phase = 'won';
      log(state, 'Pos terakhir aman. Fajar datang, kampung selamat.');
    } else {
      // Between posts: heal 40% (down heroes return at 40%), pick 1 of 3.
      for (const hero of heroes(state)) {
        const floor = Math.round(hero.maxHp * BETWEEN_POST_HEAL);
        hero.hp = Math.max(floor, Math.min(hero.maxHp, hero.hp + Math.round(hero.maxHp * BETWEEN_POST_HEAL)));
        hero.alive = true;
        state.heroHp[hero.kind] = hero.hp;
      }
      const pool = UPGRADES.filter((u) => !state.ownedUpgrades.includes(u.id));
      state.upgradeChoices = shuffled(state.rng, pool).slice(0, 3);
      state.phase = 'upgrade';
      log(state, 'Pos aman! Istirahat, ngopi, pilih bekal untuk pos berikut.');
    }
  }
}

// ---- player actions (each costs 1 AP) ------------------------------------

export function doMove(state, unit, x, y) {
  if (state.phase !== 'player' || !unit.alive || unit.ap < 1) return false;
  const tile = reachable(state, unit).get(key(x, y));
  if (!tile) return false;
  const from = { x: unit.x, y: unit.y };
  unit.x = x; unit.y = y; unit.ap--; unit.siaga = false;
  emit(state, { type: 'move', unitId: unit.id, from, to: { x, y }, sound: 'step' });
  log(state, `${unit.name} bergerak ke (${x},${y}).`);
  return true;
}

export function attackDamage(state, attacker, target) {
  const flank = flanked(state, attacker, target) ? FLANK_BONUS : 0;
  const cover = coverOf(state, target);
  const raw = attacker.dmg + attacker.buff + flank - cover + wobble(state.rng);
  return { raw, flank, cover };
}

export function doAttack(state, attacker, target) {
  if (!attacker.alive || !target.alive || attacker.ap < 1) return false;
  if (manhattan(attacker.x, attacker.y, target.x, target.y) > attacker.range) return false;
  attacker.ap--; attacker.siaga = false;
  const { raw, flank, cover } = attackDamage(state, attacker, target);
  if (flank) emit(state, { type: 'float', x: target.x, y: target.y, text: 'KEPUNG!', color: '#ffd76a', big: true });
  if (cover) emit(state, { type: 'float', x: target.x, y: target.y, text: 'perisai', color: '#9db2c9' });
  const dealt = damageUnit(state, attacker, target, raw, 'attack');
  log(state, `${attacker.name} menyerang ${target.name}: −${dealt} HP${flank ? ' (kepung!)' : ''}${cover ? ' (tertahan perisai)' : ''}.`);
  return true;
}

export function specialTargets(state, unit) {
  if (!unit.special || unit.cd > 0 || unit.ap < 1) return [];
  if (unit.kind === 'sari') {
    return aliveHeroes(state).filter((h) => manhattan(unit.x, unit.y, h.x, h.y) <= unit.special.range);
  }
  if (unit.kind === 'dedi') {
    return aliveEnemies(state).filter((e) => manhattan(unit.x, unit.y, e.x, e.y) <= unit.special.range);
  }
  return [unit]; // komando / kentongan are instant, no target pick
}

export function doSpecial(state, unit, target = unit) {
  if (state.phase !== 'player' || !unit.alive || unit.ap < 1 || unit.cd > 0 || !unit.special) return false;
  const cd = unit.special.cd + (unit.kind === 'dedi' ? state.mods.senterCd : 0);
  if (unit.kind === 'harjo') {
    let count = 0;
    for (const ally of aliveHeroes(state)) {
      if (manhattan(unit.x, unit.y, ally.x, ally.y) <= 2) { ally.buff += 2; count++; }
    }
    emit(state, { type: 'float', x: unit.x, y: unit.y, text: 'KOMANDO! ▲', color: '#ffd76a', big: true, sound: 'kentongan' });
    log(state, `Pak RT Harjo berteriak "Komando!" — ${count} warga +2 damage ronde ini.`);
  } else if (unit.kind === 'sari') {
    if (!target || target.side !== 'hero' || !target.alive) return false;
    if (manhattan(unit.x, unit.y, target.x, target.y) > unit.special.range) return false;
    const healed = healUnit(state, target, 9 + state.mods.heal, 'teh');
    log(state, `Bu Sari menyodorkan Teh Hangat ke ${target.name}: +${healed} HP.`);
  } else if (unit.kind === 'dedi') {
    if (!target || target.side !== 'enemy' || !target.alive) return false;
    if (manhattan(unit.x, unit.y, target.x, target.y) > unit.special.range) return false;
    target.stunned = true;
    emit(state, { type: 'float', x: target.x, y: target.y, text: 'SILAU! ✦', color: '#fff3b0', big: true, sound: 'stun' });
    log(state, `Senter Dedi menyilaukan ${target.name} — gilirannya hangus.`);
  } else if (unit.kind === 'wiryo') {
    for (const enemy of aliveEnemies(state)) enemy.slow = true;
    emit(state, { type: 'float', x: unit.x, y: unit.y, text: 'KENTONGAN! 🔔', color: '#ffd76a', big: true, sound: 'kentongan' });
    log(state, 'Mbah Wiryo memukul kentongan — penjahat melambat, alarm naik.');
    unit.ap--; unit.cd = Math.max(1, cd); unit.siaga = false;
    addAlarm(state, 2);
    checkEnd(state);
    return true;
  } else {
    return false;
  }
  unit.ap--; unit.cd = Math.max(1, cd); unit.siaga = false;
  checkEnd(state);
  return true;
}

export function doSiaga(state, unit) {
  if (state.phase !== 'player' || !unit.alive || unit.ap < 1) return false;
  unit.ap--; unit.siaga = true;
  emit(state, { type: 'float', x: unit.x, y: unit.y, text: 'SIAGA 👁', color: '#9db2c9' });
  log(state, `${unit.name} siaga — penjahat yang mendekat kena hajar.`);
  return true;
}

export function doWait(state, unit) {
  if (state.phase !== 'player' || !unit.alive || unit.ap < 1) return false;
  unit.ap--;
  log(state, `${unit.name} menunggu sambil mengawasi gang.`);
  return true;
}

export function applyUpgrade(state, upgradeId) {
  const upgrade = UPGRADES.find((u) => u.id === upgradeId);
  if (!upgrade || state.phase !== 'upgrade') return false;
  state.ownedUpgrades.push(upgradeId);
  if (upgradeId === 'kopi') {
    state.mods.maxHp += 5;
    for (const hero of heroes(state)) { hero.maxHp += 5; hero.hp = Math.min(hero.maxHp, hero.hp + 5); state.heroHp[hero.kind] = hero.hp; }
  }
  if (upgradeId === 'sandal') state.mods.dmg += 1;
  if (upgradeId === 'sepatu') state.mods.move += 1;
  if (upgradeId === 'teh') state.mods.heal += 5;
  if (upgradeId === 'baterai') state.mods.senterCd -= 1;
  if (upgradeId === 'jati') state.mods.alarmStart = 4;
  log(state, `Bekal dipilih: ${upgrade.name}. Lanjut ke pos berikut.`);
  setupEncounter(state, state.encounterIdx + 1);
  return true;
}

// ---- enemy phase, one activation at a time so the UI can animate ---------

export function endRound(state) {
  if (state.phase !== 'player') return false;
  state.phase = 'enemy';
  state.enemyQueue = aliveEnemies(state).map((u) => u.id);
  emit(state, { type: 'banner', text: 'PENJAHAT BERGERAK…', sound: null });
  log(state, `— Ronde ${state.round}: penjahat bergerak —`);
  // Bos Maling calls a friend every third round.
  const boss = aliveEnemies(state).find((u) => u.boss);
  if (boss && state.round % 3 === 0 && aliveEnemies(state).length < 8) {
    const corners = [[0, 1], [11, 1], [0, 6], [11, 6], [1, 0], [10, 0]];
    const spot = corners.find(([x, y]) => !unitAt(state, x, y) && Number.isFinite(terrainAt(state, x, y).cost));
    if (spot) {
      const summoned = makeUnit('enemy', 'maling', spot[0], spot[1], state.mods);
      state.units.push(summoned);
      state.enemyQueue.push(summoned.id);
      emit(state, { type: 'float', x: spot[0], y: spot[1], text: 'MALING DATANG!', color: '#ff6b5e', big: true });
      log(state, 'Bos Maling bersiul — satu maling lagi datang dari gelap.');
    }
  }
  return true;
}

function adjacentLootHouse(state, unit) {
  for (const house of state.houses.values()) {
    if (house.loot > 0 && manhattan(unit.x, unit.y, house.x, house.y) === 1) return house;
  }
  return null;
}

function steal(state, unit, house) {
  house.loot--;
  emit(state, { type: 'float', x: house.x, y: house.y, text: 'dicuri! ⌂', color: '#ffd76a', big: true, sound: 'steal' });
  log(state, `${unit.name} menggasak rumah (${house.x},${house.y}) — sisa ${house.loot} barang.`);
  if (house.loot === 0) {
    state.emptiedThis++;
    state.stats.housesEmptied++;
    log(state, `Rumah (${house.x},${house.y}) terkuras habis! (${state.emptiedThis}/${HOUSES_EMPTIED_TO_LOSE})`);
  }
  addAlarm(state, 1);
  checkEnd(state);
}

function enemyAttack(state, unit) {
  const inRange = aliveHeroes(state)
    .filter((h) => manhattan(unit.x, unit.y, h.x, h.y) <= unit.range)
    .sort((a, b) => a.hp - b.hp);
  if (!inRange.length) return false;
  const target = inRange[0];
  const { raw, cover } = attackDamage(state, unit, target);
  if (cover) emit(state, { type: 'float', x: target.x, y: target.y, text: 'perisai', color: '#9db2c9' });
  const dealt = damageUnit(state, unit, target, raw, 'attack');
  log(state, `${unit.name} menyerang ${target.name}: −${dealt} HP.`);
  return true;
}

function siagaShots(state, mover) {
  for (const hero of aliveHeroes(state)) {
    if (!mover.alive) return;
    if (hero.siaga && manhattan(hero.x, hero.y, mover.x, mover.y) <= SIAGA_RANGE) {
      hero.siaga = false;
      log(state, `${hero.name} yang siaga menghajar ${mover.name}.`);
      damageUnit(state, hero, mover, SIAGA_DAMAGE, 'siaga');
    }
  }
}

// Returns true while activations remain; the UI calls this with a delay
// between steps, the bot calls it in a loop. Identical rules either way.
export function stepEnemy(state) {
  if (state.phase !== 'enemy') return false;
  while (state.enemyQueue.length) {
    const id = state.enemyQueue.shift();
    const unit = state.units.find((u) => u.id === id);
    if (!unit || !unit.alive) continue;
    activateEnemy(state, unit);
    if (state.phase !== 'enemy') return false; // won/lost mid-phase
    return state.enemyQueue.length > 0 || finishEnemyPhase(state);
  }
  return finishEnemyPhase(state);
}

function finishEnemyPhase(state) {
  if (state.phase !== 'enemy') return false;
  state.round++;
  state.phase = 'player';
  for (const hero of heroes(state)) {
    hero.ap = AP_PER_ROUND;
    hero.buff = 0;
    hero.siaga = false;
    if (hero.cd > 0) hero.cd--;
    if (hero.alive && state.map[hero.y][hero.x] === 'P') {
      const healed = healUnit(state, hero, POS_HEAL, 'pos');
      if (healed) log(state, `${hero.name} istirahat di pos: +${healed} HP.`);
    }
  }
  emit(state, { type: 'banner', text: `RONDE ${state.round} — GILIRAN WARGA`, sound: 'kentongan' });
  log(state, `— Ronde ${state.round}: giliran warga —`);
  return false;
}

function activateEnemy(state, unit) {
  if (unit.stunned) {
    unit.stunned = false;
    emit(state, { type: 'float', x: unit.x, y: unit.y, text: 'silau… ✦✦', color: '#fff3b0' });
    log(state, `${unit.name} masih silau, gilirannya lewat.`);
    return;
  }
  const budget = Math.max(1, unit.move - (unit.slow ? 2 : 0));
  unit.slow = false;

  if (unit.intent === 'rumah') {
    const here = adjacentLootHouse(state, unit);
    if (here) { steal(state, unit, here); return; }
    const lootHouses = [...state.houses.values()].filter((h) => h.loot > 0);
    if (lootHouses.length) {
      const tiles = [...reachable(state, unit, budget).values()];
      // Seeded shuffle first, then a stable sort: ties break by the stream.
      const ordered = shuffled(state.rng, tiles).sort((a, b) => {
        const da = Math.min(...lootHouses.map((h) => manhattan(a.x, a.y, h.x, h.y)));
        const db = Math.min(...lootHouses.map((h) => manhattan(b.x, b.y, h.x, h.y)));
        return da - db;
      });
      const current = Math.min(...lootHouses.map((h) => manhattan(unit.x, unit.y, h.x, h.y)));
      const best = ordered[0];
      if (best && Math.min(...lootHouses.map((h) => manhattan(best.x, best.y, h.x, h.y))) < current) {
        moveEnemy(state, unit, best);
        if (!unit.alive || state.phase !== 'enemy') return;
      }
    }
    const after = adjacentLootHouse(state, unit);
    if (after) { steal(state, unit, after); return; }
    enemyAttack(state, unit);
    return;
  }

  // Brawler: hit first if possible, else close on the nearest hero.
  if (enemyAttack(state, unit)) return;
  const targets = aliveHeroes(state);
  if (!targets.length) return;
  const tiles = [...reachable(state, unit, budget).values()];
  const ordered = shuffled(state.rng, tiles).sort((a, b) => {
    const da = Math.min(...targets.map((h) => manhattan(a.x, a.y, h.x, h.y)));
    const db = Math.min(...targets.map((h) => manhattan(b.x, b.y, h.x, h.y)));
    return da - db || coverOf(state, b) - coverOf(state, a);
  });
  const best = ordered[0];
  if (best) {
    moveEnemy(state, unit, best);
    if (!unit.alive || state.phase !== 'enemy') return;
  }
  enemyAttack(state, unit);
}

function moveEnemy(state, unit, tile) {
  const from = { x: unit.x, y: unit.y };
  unit.x = tile.x; unit.y = tile.y;
  emit(state, { type: 'move', unitId: unit.id, from, to: { x: tile.x, y: tile.y }, sound: 'step' });
  siagaShots(state, unit);
}

// ---- greedy bot: plays the real actions, used for staging + simulation ---

function botTargetScore(state, hero, enemy) {
  let score = hero.dmg + hero.buff + (flanked(state, hero, enemy) ? FLANK_BONUS : 0) - coverOf(state, enemy);
  if (enemy.hp <= score + 1) score += 14; // likely kill
  if (enemy.intent === 'rumah') score += 7;
  const house = adjacentLootHouse(state, enemy);
  if (house) score += 16 + (3 - house.loot) * 6; // stop the steal, urgently
  if (enemy.boss) score += 3;
  score += (enemy.maxHp - enemy.hp) * 0.15; // finish wounded
  return score;
}

export function botHero(state, hero) {
  let guard = 0;
  while (hero.alive && hero.ap > 0 && state.phase === 'player' && guard++ < 6) {
    // Specials first when they clearly pay.
    if (hero.cd === 0 && hero.special) {
      if (hero.kind === 'sari') {
        const hurt = aliveHeroes(state)
          .filter((h) => h.hp <= h.maxHp - 6 && manhattan(hero.x, hero.y, h.x, h.y) <= 3)
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (hurt && doSpecial(state, hero, hurt)) continue;
      }
      if (hero.kind === 'dedi') {
        const threat = aliveEnemies(state)
          .filter((e) => manhattan(hero.x, hero.y, e.x, e.y) <= 3 && (e.boss || e.dmg >= 6 || adjacentLootHouse(state, e)))
          .sort((a, b) => (adjacentLootHouse(state, b) ? 20 : 0) + b.dmg - ((adjacentLootHouse(state, a) ? 20 : 0) + a.dmg))[0];
        if (threat && doSpecial(state, hero, threat)) continue;
      }
      if (hero.kind === 'harjo') {
        const near = aliveHeroes(state).filter((h) => h.id !== hero.id && manhattan(hero.x, hero.y, h.x, h.y) <= 2 && h.ap > 0);
        const anyTarget = aliveEnemies(state).some((e) => aliveHeroes(state).some((h) => manhattan(h.x, h.y, e.x, e.y) <= h.range + h.move));
        if (near.length >= 2 && anyTarget && doSpecial(state, hero)) continue;
      }
      if (hero.kind === 'wiryo') {
        if (aliveEnemies(state).length >= 3 && state.alarm >= 3 && doSpecial(state, hero)) continue;
        if (aliveEnemies(state).length >= 4 && state.round >= 2 && doSpecial(state, hero)) continue;
      }
    }

    // Attack from here if anything is in range.
    const inRange = aliveEnemies(state)
      .filter((e) => manhattan(hero.x, hero.y, e.x, e.y) <= hero.range)
      .sort((a, b) => botTargetScore(state, hero, b) - botTargetScore(state, hero, a));
    if (inRange.length && doAttack(state, hero, inRange[0])) continue;
    if (state.phase !== 'player') return;

    // Otherwise move to the tile that sets up the best attack (or, failing
    // that, closes on the most urgent enemy while preferring cover).
    const tiles = [{ x: hero.x, y: hero.y, cost: 0 }, ...reachable(state, hero).values()];
    let best = null;
    for (const tile of tiles) {
      const probe = { ...hero, x: tile.x, y: tile.y };
      let score = coverOf(state, probe) * 1.6 - tile.cost * 0.05;
      let canHit = false;
      for (const enemy of aliveEnemies(state)) {
        if (manhattan(tile.x, tile.y, enemy.x, enemy.y) <= hero.range) {
          canHit = true;
          score = Math.max(score, 30 + botTargetScore(state, probe, enemy) + coverOf(state, probe) * 1.6);
        }
      }
      if (!canHit) {
        const urgent = aliveEnemies(state)
          .map((e) => manhattan(tile.x, tile.y, e.x, e.y) - (e.intent === 'rumah' ? 2.5 : 0) - (adjacentLootHouse(state, e) ? 3.5 : 0));
        score -= Math.min(...urgent) * 2.4;
        // Stand where a thief must come: beside loot houses under threat.
        for (const house of state.houses.values()) {
          if (house.loot > 0 && manhattan(tile.x, tile.y, house.x, house.y) === 1) {
            const thiefNear = aliveEnemies(state).some((e) => e.intent === 'rumah' && manhattan(e.x, e.y, house.x, house.y) <= 6);
            if (thiefNear) score += 7 + (3 - house.loot) * 3;
          }
        }
        if (hero.kind === 'sari' && hero.hp < hero.maxHp * 0.45) score += coverOf(state, probe) * 2;
      } else if (hero.range > 1) {
        score += 2; // ranged heroes already score cover; keep them shooting
      }
      // Split up: do not stack on a tile an ally already covers.
      for (const ally of aliveHeroes(state)) {
        if (ally.id !== hero.id && manhattan(tile.x, tile.y, ally.x, ally.y) <= 1) score -= 2.5;
      }
      if (!best || score > best.score) best = { ...tile, score };
    }
    if (best && (best.x !== hero.x || best.y !== hero.y) && doMove(state, hero, best.x, best.y)) continue;

    // Nothing better: siaga if enemies are near, else wait.
    const nearEnemy = aliveEnemies(state).some((e) => manhattan(hero.x, hero.y, e.x, e.y) <= SIAGA_RANGE + 2)
      || [...state.houses.values()].some((h) => h.loot > 0 && manhattan(hero.x, hero.y, h.x, h.y) <= 2
        && aliveEnemies(state).some((e) => e.intent === 'rumah' && manhattan(e.x, e.y, h.x, h.y) <= 6));
    if (nearEnemy && doSiaga(state, hero)) continue;
    if (!doWait(state, hero)) break;
  }
}

export function botRound(state) {
  if (state.phase !== 'player') return;
  for (const hero of heroes(state)) {
    if (state.phase !== 'player') return;
    botHero(state, hero);
  }
  if (state.phase !== 'player') return;
  endRound(state);
  let guard = 0;
  while (state.phase === 'enemy' && guard++ < 40) {
    if (!stepEnemy(state)) break;
  }
}

const UPGRADE_PRIORITY = ['sandal', 'kopi', 'sepatu', 'jati', 'teh', 'baterai'];

export function botPickUpgrade(state) {
  const choice = UPGRADE_PRIORITY.find((id) => state.upgradeChoices.some((u) => u.id === id))
    ?? state.upgradeChoices[0]?.id;
  if (choice) applyUpgrade(state, choice);
  return choice;
}

// Full campaign through the real rules. Returns a plain summary; used by
// the victory staging and the balance simulation in the harness.
export function simulateCampaign(seed) {
  const state = newCampaign(seed);
  const posRounds = [];
  let guard = 0;
  while ((state.phase === 'player' || state.phase === 'enemy' || state.phase === 'upgrade') && guard++ < 300) {
    if (state.phase === 'upgrade') { botPickUpgrade(state); continue; }
    const before = state.encounterIdx;
    botRound(state);
    if (state.encounterIdx !== before || state.phase === 'upgrade' || state.phase === 'won' || state.phase === 'lost') {
      posRounds.push(state.round);
    }
  }
  return {
    seed, won: state.phase === 'won', phase: state.phase,
    postsHeld: state.stats.postsHeld, roundsTotal: state.stats.roundsTotal,
    housesEmptied: state.stats.housesEmptied, lootSaved: state.stats.lootSaved,
    heroesStanding: aliveHeroes(state).length, posRounds,
    logTail: state.log.slice(-3),
  };
}
