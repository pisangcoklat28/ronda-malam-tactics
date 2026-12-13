// All canvas drawing. One 1280x800 stage: top bar, 12x9 board, right
// panel. Figures are drawn, never loaded — no images, no network.

import {
  BOARD_X, BOARD_Y, COLS, ENCOUNTERS, H, HEROES, PALETTE, PANEL_X, ROWS, TILE, W,
} from './config.js';
import { aliveEnemies, aliveHeroes, enemies, heroes } from './world.js';

export const BUTTONS = [
  { id: 'attack', label: '⚔ Serang', x: 928, y: 330, w: 160, h: 44 },
  { id: 'special', label: '✦ Spesial', x: 928, y: 382, w: 160, h: 44 },
  { id: 'siaga', label: '👁 Siaga', x: 928, y: 434, w: 160, h: 44 },
  { id: 'wait', label: '… Tunggu', x: 928, y: 486, w: 160, h: 44 },
  { id: 'end', label: 'Akhiri Ronde ▶', x: 1104, y: 330, w: 160, h: 44 },
];
export const START_BUTTON = { x: 490, y: 648, w: 300, h: 62 };
export const RESTART_BUTTON = { x: 490, y: 640, w: 300, h: 58 };
export const upgradeCardRect = (i) => ({ x: 190 + i * 310, y: 300, w: 280, h: 240 });

const tileCenter = (x, y) => [BOARD_X + x * TILE + TILE / 2, BOARD_Y + y * TILE + TILE / 2];

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function text(ctx, str, x, y, size, color, align = 'left', weight = '600') {
  ctx.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function wrap(ctx, str, maxWidth) {
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// A little person: coloured body, skin head, eyes, then the hat/tool that
// says who they are. Enemies are hooded; the bos wears gold.
export function drawFigure(ctx, unit, cx, cy, scale = 1) {
  const s = scale * (unit.kind === 'bos' ? 1.25 : unit.kind === 'tuyul' ? 0.72 : 1);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  if (unit.side === 'hero') {
    const glow = ctx.createRadialGradient(0, 14, 2, 0, 14, 30);
    glow.addColorStop(0, 'rgba(255,190,90,.45)');
    glow.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.ellipse(0, 16, 30, 12, 0, 0, Math.PI * 2); ctx.fill();
  }
  // body
  ctx.fillStyle = unit.color;
  rr(ctx, -13, -4, 26, 30, 9); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  rr(ctx, -13, 14, 26, 12, 6); ctx.fill();
  // head
  ctx.fillStyle = unit.kind === 'tuyul' ? '#b7e39a' : '#f0c297';
  ctx.beginPath(); ctx.arc(0, -14, 11, 0, Math.PI * 2); ctx.fill();
  // eyes
  ctx.fillStyle = '#1c2430';
  ctx.beginPath(); ctx.arc(-4, -14, 1.7, 0, Math.PI * 2); ctx.arc(4, -14, 1.7, 0, Math.PI * 2); ctx.fill();

  if (unit.kind === 'harjo') { // peci + staff
    ctx.fillStyle = '#22242c'; rr(ctx, -11, -27, 22, 10, 4); ctx.fill();
    ctx.strokeStyle = '#a9743f'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(17, -20); ctx.lineTo(17, 26); ctx.stroke();
  } else if (unit.kind === 'sari') { // kerudung + tray with a glass
    ctx.fillStyle = '#f3d9e2';
    ctx.beginPath(); ctx.arc(0, -15, 14, Math.PI, Math.PI * 2); ctx.fill();
    rr(ctx, -14, -16, 6, 22, 3); ctx.fill(); rr(ctx, 8, -16, 6, 22, 3); ctx.fill();
    ctx.fillStyle = '#c9d4e2'; rr(ctx, -24, 6, 20, 4, 2); ctx.fill();
    ctx.fillStyle = '#ffb347'; rr(ctx, -19, -3, 8, 9, 2); ctx.fill();
  } else if (unit.kind === 'dedi') { // cap + flashlight beam
    ctx.fillStyle = '#2c6fb8'; rr(ctx, -12, -27, 24, 9, 4); ctx.fill();
    rr(ctx, 4, -20, 16, 4, 2); ctx.fill();
    const beam = ctx.createLinearGradient(18, 4, 52, -6);
    beam.addColorStop(0, 'rgba(255,244,180,.75)');
    beam.addColorStop(1, 'rgba(255,244,180,0)');
    ctx.fillStyle = beam;
    ctx.beginPath(); ctx.moveTo(18, 2); ctx.lineTo(54, -12); ctx.lineTo(54, 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#39424f'; rr(ctx, 13, 0, 9, 6, 2); ctx.fill();
  } else if (unit.kind === 'wiryo') { // blangkon + kentongan stick
    ctx.fillStyle = '#5d4326';
    ctx.beginPath(); ctx.arc(0, -17, 12, Math.PI, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(9, -24, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d9b878'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-16, 18); ctx.lineTo(-24, -6); ctx.stroke();
    ctx.fillStyle = '#8a5a2b'; rr(ctx, 14, -2, 9, 18, 4); ctx.fill();
  } else {
    // hooded enemies
    ctx.fillStyle = unit.kind === 'bos' ? '#23232e' : unit.color;
    ctx.beginPath(); ctx.arc(0, -15, 14, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    rr(ctx, -14, -16, 5, 18, 2); ctx.fill(); rr(ctx, 9, -16, 5, 18, 2); ctx.fill();
    if (unit.kind === 'maling' || unit.kind === 'bos') { // mask band
      ctx.fillStyle = '#14141c'; rr(ctx, -11, -18, 22, 8, 3); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-4, -14, 1.8, 0, Math.PI * 2); ctx.arc(4, -14, 1.8, 0, Math.PI * 2); ctx.fill();
    }
    if (unit.kind === 'bos') { // gold chain
      ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 2, 10, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(0, 12, 4, 0, Math.PI * 2); ctx.fill();
    }
    if (unit.kind === 'tuyul') { // coin
      ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(17, 8, 6, 0, Math.PI * 2); ctx.fill();
      text(ctx, 'Rp', 17, 8, 7, '#7a5a00', 'center', '800');
    }
    if (unit.kind === 'begal') { // blade
      ctx.strokeStyle = '#d7dee8'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(15, 12); ctx.lineTo(28, -8); ctx.stroke();
    }
    if (unit.kind === 'pelempar') { // stone in hand
      ctx.fillStyle = '#9aa5b1'; ctx.beginPath(); ctx.arc(18, 4, 6, 0, Math.PI * 2); ctx.fill();
    }
    if (unit.kind === 'maling') { // loot sack
      ctx.fillStyle = '#7a6248'; ctx.beginPath(); ctx.ellipse(-17, 12, 8, 10, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawTerrain(ctx, state, x, y) {
  const px = BOARD_X + x * TILE, py = BOARD_Y + y * TILE;
  const ch = state.map[y][x];
  ctx.fillStyle = (x + y) % 2 ? PALETTE.groundA : PALETTE.groundB;
  ctx.fillRect(px, py, TILE, TILE);
  if (ch === ',') {
    ctx.fillStyle = 'rgba(214,196,150,.13)';
    ctx.fillRect(px + 6, py + 4, TILE - 12, TILE - 8);
  } else if (ch === 'R') {
    const house = state.houses.get(`${x},${y}`);
    ctx.fillStyle = '#e8dcc4'; rr(ctx, px + 10, py + 30, 52, 36, 3); ctx.fill();
    ctx.fillStyle = '#b8433a';
    ctx.beginPath(); ctx.moveTo(px + 4, py + 34); ctx.lineTo(px + 36, py + 8); ctx.lineTo(px + 68, py + 34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = house && house.loot > 0 ? '#ffd76a' : '#4a5566';
    rr(ctx, px + 17, py + 40, 12, 12, 2); ctx.fill();
    rr(ctx, px + 43, py + 40, 12, 12, 2); ctx.fill();
    ctx.fillStyle = '#6d4c2f'; rr(ctx, px + 31, py + 48, 11, 18, 2); ctx.fill();
    for (let i = 0; i < 3; i++) { // loot pips
      ctx.fillStyle = house && i < house.loot ? '#ffd76a' : 'rgba(255,255,255,.18)';
      ctx.beginPath(); ctx.arc(px + 24 + i * 12, py + 14, 4, 0, Math.PI * 2); ctx.fill();
    }
  } else if (ch === 's') {
    for (const [dx, dy, r] of [[24, 44, 17], [46, 40, 19], [36, 26, 15]]) {
      ctx.fillStyle = '#24543a'; ctx.beginPath(); ctx.arc(px + dx, py + dy, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2f6b49'; ctx.beginPath(); ctx.arc(px + dx - 4, py + dy - 5, r * 0.55, 0, Math.PI * 2); ctx.fill();
    }
  } else if (ch === 't') {
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#e8dcc4' : '#c94f4f';
      ctx.beginPath();
      ctx.moveTo(px + 36, py + 10);
      ctx.lineTo(px + 8 + i * 11, py + 58);
      ctx.lineTo(px + 19 + i * 11, py + 58);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#6d4c2f'; ctx.fillRect(px + 34, py + 6, 4, 10);
  } else if (ch === '~') {
    ctx.fillStyle = '#1d4e6b'; ctx.fillRect(px, py + 14, TILE, 44);
    ctx.strokeStyle = 'rgba(150,220,255,.55)'; ctx.lineWidth = 2;
    for (const dy of [26, 40, 52]) {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) ctx.lineTo(px + 8 + i * 14, py + dy + (i % 2 ? -3 : 3));
      ctx.stroke();
    }
  } else if (ch === 'P') {
    ctx.fillStyle = '#8a6a45'; rr(ctx, px + 12, py + 34, 48, 30, 3); ctx.fill();
    ctx.fillStyle = '#5d4326';
    ctx.beginPath(); ctx.moveTo(px + 6, py + 36); ctx.lineTo(px + 36, py + 14); ctx.lineTo(px + 66, py + 36); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a9743f'; rr(ctx, px + 30, py + 40, 12, 18, 5); ctx.fill(); // kentongan
    text(ctx, 'POS', px + 36, py + 24, 11, '#ffd76a', 'center', '800');
  } else if (ch === 'o') {
    ctx.fillStyle = '#5d4326'; ctx.fillRect(px + 32, py + 44, 8, 20);
    for (const [dx, dy, r] of [[36, 28, 24], [22, 38, 16], [50, 38, 16]]) {
      ctx.fillStyle = '#1f4d33'; ctx.beginPath(); ctx.arc(px + dx, py + dy, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2a6544'; ctx.beginPath(); ctx.arc(px + dx - 5, py + dy - 6, r * 0.5, 0, Math.PI * 2); ctx.fill();
    }
  } else if (ch === '#') {
    ctx.fillStyle = '#7a6248';
    for (let i = 0; i < 5; i++) ctx.fillRect(px + 8 + i * 13, py + 18, 7, 40);
    ctx.fillRect(px + 4, py + 28, 64, 6);
    ctx.fillRect(px + 4, py + 46, 64, 6);
  }
  ctx.strokeStyle = 'rgba(255,255,255,.05)';
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawUnit(ctx, state, unit, ui) {
  const anim = ui.animPos?.get(unit.id);
  const [cx, cy] = anim ?? tileCenter(unit.x, unit.y);
  const px = BOARD_X + unit.x * TILE, py = BOARD_Y + unit.y * TILE;
  if (ui.selectedId === unit.id && unit.alive) {
    ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 3;
    rr(ctx, px + 3, py + 3, TILE - 6, TILE - 6, 10); ctx.stroke();
  }
  if (!unit.alive) {
    ctx.globalAlpha = 0.35;
    drawFigure(ctx, unit, cx, cy + 12, 0.9);
    ctx.globalAlpha = 1;
    text(ctx, '✕', cx, cy - 6, 22, '#ff6b5e', 'center', '800');
    return;
  }
  drawFigure(ctx, unit, cx, cy - 2);
  // HP bar + number
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(ctx, px + 8, py + TILE - 13, 56, 9, 4); ctx.fill();
  ctx.fillStyle = frac > 0.5 ? '#7be495' : frac > 0.25 ? '#ffd76a' : '#ff6b5e';
  if (frac > 0) { rr(ctx, px + 9, py + TILE - 12, 54 * frac, 7, 3); ctx.fill(); }
  text(ctx, `${unit.hp}`, px + TILE / 2, py + TILE - 8, 9, '#0e1622', 'center', '800');
  if (unit.side === 'hero') { // AP pips
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = i < unit.ap ? '#ffd76a' : 'rgba(255,255,255,.2)';
      ctx.beginPath(); ctx.arc(px + 10 + i * 13, py + 11, 5, 0, Math.PI * 2); ctx.fill();
    }
    const badges = `${unit.siaga ? '👁' : ''}${unit.buff ? '▲' : ''}`;
    if (badges) text(ctx, badges, px + TILE - 12, py + 12, 13, '#ffd76a', 'center');
  } else { // intent badge: ⌂ robs houses, ⚔ hunts warga
    ctx.fillStyle = 'rgba(10,16,26,.85)';
    ctx.beginPath(); ctx.arc(px + TILE - 13, py + 13, 11, 0, Math.PI * 2); ctx.fill();
    text(ctx, unit.intent === 'rumah' ? '⌂' : '⚔', px + TILE - 13, py + 13, 14,
      unit.intent === 'rumah' ? '#ffd76a' : '#ff6b5e', 'center', '800');
    const badges = `${unit.stunned ? '✦✦' : ''}${unit.slow ? '🐌' : ''}`;
    if (badges) text(ctx, badges, px + 16, py + 12, 12, '#fff3b0', 'center');
  }
}

function drawTopBar(ctx, state, ui) {
  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(0, 0, W, 84);
  ctx.fillStyle = PALETTE.panelEdge;
  ctx.fillRect(0, 83, W, 1);
  text(ctx, '🌙 RONDA MALAM', 24, 28, 26, PALETTE.gold, 'left', '800');
  text(ctx, ENCOUNTERS[state.encounterIdx].name, 24, 60, 16, PALETTE.dim);
  const phaseText = state.phase === 'enemy' ? 'Penjahat bergerak…'
    : state.phase === 'upgrade' ? 'Pos aman!'
    : state.phase === 'won' ? 'Kampung aman 🌅'
    : state.phase === 'lost' ? 'Ronda gagal'
    : 'Giliran warga';
  text(ctx, `Ronde ${state.round}`, 470, 28, 22, PALETTE.ink, 'center', '800');
  text(ctx, phaseText, 470, 60, 15, PALETTE.dim, 'center');
  // alarm meter
  text(ctx, '🔔 Alarm kentongan', 640, 22, 13, PALETTE.dim, 'center');
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i < state.alarm ? PALETTE.gold : 'rgba(255,255,255,.14)';
    rr(ctx, 560 + i * 17, 40, 13, 22, 4); ctx.fill();
  }
  text(ctx, state.wargaUsed ? 'warga sudah bangun' : 'penuh = warga bangun', 640, 74, 11, PALETTE.dim, 'center');
  // turn-order strip: heroes then enemies
  const strip = [...heroes(state), ...enemies(state)];
  const startX = W - 16 - strip.length * 38;
  strip.forEach((unit, i) => {
    const x = startX + i * 38, y = 14;
    ctx.globalAlpha = unit.alive ? 1 : 0.3;
    ctx.fillStyle = unit.side === 'hero' ? '#22344d' : '#3d2430';
    rr(ctx, x, y, 34, 44, 7); ctx.fill();
    drawFigure(ctx, unit, x + 17, y + 24, 0.52);
    ctx.globalAlpha = 1;
    if (ui.selectedId === unit.id) {
      ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 2.5;
      rr(ctx, x, y, 34, 44, 7); ctx.stroke();
    }
  });
  text(ctx, 'urutan giliran', W - 16, 72, 11, PALETTE.dim, 'right');
}

function drawPanel(ctx, state, ui) {
  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(PANEL_X, 84, W - PANEL_X, H - 84);
  ctx.fillStyle = PALETTE.panelEdge;
  ctx.fillRect(PANEL_X, 84, 1, H - 84);
  const sel = state.units.find((u) => u.id === ui.selectedId) ?? aliveHeroes(state)[0];
  if (sel) {
    drawFigure(ctx, sel, PANEL_X + 52, 158, 1.35);
    text(ctx, sel.name, PANEL_X + 96, 128, 21, PALETTE.ink, 'left', '800');
    text(ctx, sel.role || (sel.intent === 'rumah' ? 'Mengincar rumah ⌂' : 'Mengincar warga ⚔'), PANEL_X + 96, 154, 14, PALETTE.dim);
    const stats = `HP ${sel.hp}/${sel.maxHp}   Gerak ${sel.move}   Damage ${sel.dmg}${sel.buff ? `+${sel.buff}▲` : ''}   Jarak ${sel.range}`;
    text(ctx, stats, PANEL_X + 96, 180, 12.5, PALETTE.ink);
    if (sel.side === 'hero') {
      text(ctx, `AP ${'●'.repeat(sel.ap)}${'○'.repeat(Math.max(0, 2 - sel.ap))}   ${sel.special.name}${sel.cd > 0 ? ` (cd ${sel.cd})` : ' siap!'}`, PANEL_X + 96, 204, 14, sel.cd > 0 ? PALETTE.dim : PALETTE.gold);
      ctx.font = '600 13px system-ui, sans-serif';
      wrap(ctx, sel.special.blurb, 330).forEach((line, i) => text(ctx, line, PANEL_X + 24, 236 + i * 18, 13, PALETTE.dim));
    } else {
      text(ctx, sel.stunned ? 'Silau ✦✦ — giliran berikut hangus' : sel.slow ? 'Melambat 🐌' : 'Awasi geraknya', PANEL_X + 96, 204, 14, PALETTE.dim);
    }
  }
  const hint = ui.mode === 'special'
    ? 'Pilih target spesial (Esc batal)'
    : ui.mode === 'attack'
      ? 'Klik musuh berlingkar merah'
      : 'Klik warga → petak teal bergerak, musuh merah diserang';
  ctx.font = '600 13px system-ui, sans-serif';
  wrap(ctx, hint, 336).forEach((line, i) => text(ctx, line, PANEL_X + 16, 282 + i * 17, 13, PALETTE.gold));

  for (const button of BUTTONS) {
    const enabled = ui.enabledButtons?.has(button.id) ?? true;
    ctx.fillStyle = button.id === 'end' ? '#8a6a1f' : enabled ? '#22344d' : '#182335';
    rr(ctx, button.x, button.y, button.w, button.h, 9); ctx.fill();
    ctx.strokeStyle = enabled ? PALETTE.panelEdge : 'rgba(255,255,255,.06)';
    ctx.lineWidth = 1.5; rr(ctx, button.x, button.y, button.w, button.h, 9); ctx.stroke();
    let label = button.label;
    if (button.id === 'special' && sel?.special) label = `✦ ${sel.special.name}`;
    text(ctx, label, button.x + button.w / 2, button.y + button.h / 2, 15,
      enabled ? PALETTE.ink : 'rgba(157,178,201,.45)', 'center', '700');
  }
  const keys = 'Space akhiri · Tab warga berikut · 1–4 pilih · Q spesial · E siaga';
  ctx.font = '600 12px system-ui, sans-serif';
  wrap(ctx, keys, 336).forEach((line, i) => text(ctx, line, PANEL_X + 16, 548 + i * 16, 12, PALETTE.dim));

  text(ctx, 'CATATAN RONDA', PANEL_X + 16, 596, 13, PALETTE.gold, 'left', '800');
  ctx.font = '600 12.5px system-ui, sans-serif';
  const entries = state.log.slice(-6);
  let y = 618;
  entries.forEach((entry, i) => {
    const lines = wrap(ctx, entry, 336);
    const newest = i === entries.length - 1;
    lines.forEach((line) => {
      if (y < H - 12) text(ctx, line, PANEL_X + 16, y, 12.5, newest ? PALETTE.ink : PALETTE.dim);
      y += 16;
    });
    y += 3;
  });
}

export function drawBattle(ctx, state, ui) {
  ctx.fillStyle = '#0e1622';
  ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrain(ctx, state, x, y);
  // reachable highlights
  if (ui.reachable) {
    for (const tile of ui.reachable.values()) {
      const px = BOARD_X + tile.x * TILE, py = BOARD_Y + tile.y * TILE;
      ctx.fillStyle = PALETTE.teal;
      rr(ctx, px + 4, py + 4, TILE - 8, TILE - 8, 10); ctx.fill();
      ctx.strokeStyle = PALETTE.tealEdge; ctx.lineWidth = 1.5;
      rr(ctx, px + 4, py + 4, TILE - 8, TILE - 8, 10); ctx.stroke();
      ctx.fillStyle = 'rgba(160,255,240,.8)';
      ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 4, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (const unit of state.units) drawUnit(ctx, state, unit, ui);
  // attack / special target rings
  for (const target of ui.targets ?? []) {
    const [cx, cy] = tileCenter(target.x, target.y);
    ctx.strokeStyle = ui.mode === 'special' ? PALETTE.gold : PALETTE.danger;
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(cx, cy, 31, 0, Math.PI * 2); ctx.stroke();
  }
  drawTopBar(ctx, state, ui);
  drawPanel(ctx, state, ui);
  // floating combat text
  for (const floater of ui.floaters ?? []) {
    const [cx, cy] = tileCenter(floater.x, floater.y);
    ctx.globalAlpha = Math.max(0, 1 - floater.age / 1100);
    text(ctx, floater.text, cx, cy - 34 - floater.age * 0.03, floater.big ? 21 : 17, floater.color, 'center', '800');
    ctx.globalAlpha = 1;
  }
  if (ui.banner) {
    ctx.fillStyle = 'rgba(10,16,26,.78)';
    rr(ctx, 300, 356, 520, 64, 14); ctx.fill();
    ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 2; rr(ctx, 300, 356, 520, 64, 14); ctx.stroke();
    text(ctx, ui.banner, 560, 388, 27, PALETTE.gold, 'center', '800');
  }
}

function nightSky(ctx) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0b1424');
  grad.addColorStop(0.65, '#16263e');
  grad.addColorStop(1, '#1d2b3a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // stars (fixed pattern, no rng — the title is identical every load)
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < 90; i++) {
    const x = (i * 173) % W, y = (i * 97) % 380;
    ctx.fillRect(x, y, i % 5 === 0 ? 2.5 : 1.5, i % 5 === 0 ? 2.5 : 1.5);
  }
  // moon
  ctx.fillStyle = '#f7e8b0';
  ctx.beginPath(); ctx.arc(1120, 110, 46, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0e1a2e';
  ctx.beginPath(); ctx.arc(1142, 96, 40, 0, Math.PI * 2); ctx.fill();
  // rooftop silhouette
  ctx.fillStyle = '#0a111e';
  let x = -20;
  const roofs = [90, 140, 80, 170, 110, 150, 95, 160, 120, 140];
  roofs.forEach((hgt, i) => {
    const wdt = 150;
    ctx.beginPath();
    ctx.moveTo(x, H); ctx.lineTo(x, H - hgt);
    ctx.lineTo(x + wdt / 2, H - hgt - 46);
    ctx.lineTo(x + wdt, H - hgt); ctx.lineTo(x + wdt, H);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = i % 2 ? '#ffd76a' : '#ffb347';
    ctx.fillRect(x + 34, H - hgt + 34, 16, 20);
    ctx.fillRect(x + 92, H - hgt + 52, 16, 20);
    ctx.fillStyle = '#0a111e';
    x += wdt - 18;
  });
}

export function drawTitle(ctx, state) {
  nightSky(ctx);
  text(ctx, '🌙 RONDA MALAM', W / 2, 108, 74, PALETTE.gold, 'center', '800');
  text(ctx, 'Jaga Kampung, Tiga Pos', W / 2, 162, 28, PALETTE.ink, 'center', '700');
  text(ctx, 'Maling mengincar rumah ⌂, begal mengincar warga ⚔. Bagi pertahananmu —', W / 2, 204, 18, PALETTE.dim, 'center');
  text(ctx, 'jangan sampai tiga rumah terkuras, dan bunyikan kentongan sampai warga bangun.', W / 2, 230, 18, PALETTE.dim, 'center');
  HEROES.forEach((hero, i) => {
    const x = 120 + i * 270, y = 278;
    ctx.fillStyle = 'rgba(19,30,46,.92)';
    rr(ctx, x, y, 240, 300, 16); ctx.fill();
    ctx.strokeStyle = hero.color; ctx.lineWidth = 2.5; rr(ctx, x, y, 240, 300, 16); ctx.stroke();
    drawFigure(ctx, { ...hero, side: 'hero', kind: hero.kind }, x + 120, y + 92, 1.9);
    text(ctx, hero.name, x + 120, y + 168, 20, PALETTE.ink, 'center', '800');
    text(ctx, hero.role, x + 120, y + 194, 15, PALETTE.dim, 'center');
    text(ctx, `HP ${hero.hp} · Gerak ${hero.move} · Damage ${hero.dmg}`, x + 120, y + 222, 14, PALETTE.ink, 'center');
    text(ctx, `✦ ${hero.special.name}`, x + 120, y + 250, 16, PALETTE.gold, 'center', '700');
    ctx.font = '600 12.5px system-ui, sans-serif';
    wrap(ctx, hero.special.blurb, 208).forEach((line, j) => text(ctx, line, x + 120, y + 272 + j * 16, 12.5, PALETTE.dim, 'center'));
  });
  ctx.fillStyle = '#8a6a1f';
  rr(ctx, START_BUTTON.x, START_BUTTON.y, START_BUTTON.w, START_BUTTON.h, 14); ctx.fill();
  ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 2.5;
  rr(ctx, START_BUTTON.x, START_BUTTON.y, START_BUTTON.w, START_BUTTON.h, 14); ctx.stroke();
  text(ctx, '▶ MULAI RONDA', W / 2, START_BUTTON.y + START_BUTTON.h / 2, 27, '#fff7dd', 'center', '800');
  ctx.fillStyle = 'rgba(8,13,22,.88)';
  ctx.fillRect(0, 724, W, 76);
  text(ctx, 'Klik warga → petak teal bergerak · musuh berlingkar merah diserang · Space akhiri ronde · Tab/1–4 pilih warga · Q spesial · E siaga',
    W / 2, 748, 15, '#c8d6e8', 'center');
  text(ctx, `Seed malam ini: ${state.seed} — seed sama, malam yang sama (?seed=12)`, W / 2, 774, 14, PALETTE.dim, 'center');
}

export function drawUpgrade(ctx, state) {
  drawBattle(ctx, state, { selectedId: null, reachable: null, targets: [], floaters: [], enabledButtons: new Set() });
  ctx.fillStyle = 'rgba(8,13,22,.82)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'POS AMAN! ☕', W / 2, 150, 52, PALETTE.gold, 'center', '800');
  text(ctx, `${ENCOUNTERS[state.encounterIdx].name} selamat. Warga sembuh 40% — pilih satu bekal untuk pos berikut.`,
    W / 2, 204, 19, PALETTE.ink, 'center');
  state.upgradeChoices.forEach((upgrade, i) => {
    const rect = upgradeCardRect(i);
    ctx.fillStyle = '#16263e';
    rr(ctx, rect.x, rect.y, rect.w, rect.h, 18); ctx.fill();
    ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 2.5; rr(ctx, rect.x, rect.y, rect.w, rect.h, 18); ctx.stroke();
    text(ctx, upgrade.icon, rect.x + rect.w / 2, rect.y + 62, 54, PALETTE.ink, 'center');
    text(ctx, upgrade.name, rect.x + rect.w / 2, rect.y + 128, 23, PALETTE.ink, 'center', '800');
    ctx.font = '600 16px system-ui, sans-serif';
    wrap(ctx, upgrade.blurb, 232).forEach((line, j) => text(ctx, line, rect.x + rect.w / 2, rect.y + 164 + j * 22, 16, PALETTE.dim, 'center'));
    text(ctx, `tekan ${i + 1}`, rect.x + rect.w / 2, rect.y + rect.h - 24, 14, PALETTE.gold, 'center');
  });
  text(ctx, 'Klik kartu atau tekan 1–3', W / 2, 600, 17, PALETTE.dim, 'center');
}

export function drawEnd(ctx, state) {
  nightSky(ctx);
  const won = state.phase === 'won';
  text(ctx, won ? 'KAMPUNG AMAN SAMPAI PAGI 🌅' : 'RONDA GAGAL 🌧', W / 2, 120, 50, won ? PALETTE.gold : PALETTE.danger, 'center', '800');
  text(ctx, won
    ? 'Tiga pos selamat. Warga tidur nyenyak, kentongan boleh istirahat.'
    : state.loseReason, W / 2, 172, 19, PALETTE.ink, 'center');
  const totalRounds = state.stats.roundsTotal + (won ? 0 : state.round);
  const rows = [
    ['Pos dijaga', `${state.stats.postsHeld} / 3`],
    ['Barang warga terselamatkan', `${state.stats.lootSaved}`],
    ['Rumah terkuras habis', `${state.stats.housesEmptied}`],
    ['Warga masih berdiri', `${aliveHeroes(state).length} / 4`],
    ['Total ronde', `${totalRounds}`],
    ['Musuh tersisa', `${aliveEnemies(state).length}`],
  ];
  ctx.fillStyle = 'rgba(19,30,46,.92)';
  rr(ctx, 440, 216, 400, 268, 16); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 2; rr(ctx, 440, 216, 400, 268, 16); ctx.stroke();
  rows.forEach(([label, value], i) => {
    text(ctx, label, 472, 254 + i * 40, 17, PALETTE.dim);
    text(ctx, value, 808, 254 + i * 40, 19, PALETTE.ink, 'right', '800');
  });
  heroes(state).forEach((hero, i) => {
    const cx = 430 + i * 140;
    ctx.globalAlpha = hero.alive ? 1 : 0.35;
    drawFigure(ctx, hero, cx, 556, 1.5);
    ctx.globalAlpha = 1;
    text(ctx, hero.name.replace('Pak RT ', '').replace('Bu ', '').replace('Mbah ', ''), cx, 606, 15, PALETTE.ink, 'center', '700');
  });
  ctx.fillStyle = '#8a6a1f';
  rr(ctx, RESTART_BUTTON.x, RESTART_BUTTON.y, RESTART_BUTTON.w, RESTART_BUTTON.h, 14); ctx.fill();
  ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 2.5;
  rr(ctx, RESTART_BUTTON.x, RESTART_BUTTON.y, RESTART_BUTTON.w, RESTART_BUTTON.h, 14); ctx.stroke();
  text(ctx, '↻ RONDA LAGI', W / 2, RESTART_BUTTON.y + RESTART_BUTTON.h / 2, 25, '#fff7dd', 'center', '800');
}
