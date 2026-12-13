// RONDA MALAM — every balance number and content table in one place.
// The world logic reads only from here, so tuning never hides in code.

export const W = 1280;
export const H = 800;
export const COLS = 12;
export const ROWS = 9;
export const TILE = 72;
export const BOARD_X = 24;
export const BOARD_Y = 96;
export const PANEL_X = 912;

export const AP_PER_ROUND = 2;
export const HOUSE_LOOT = 3;
export const HOUSES_EMPTIED_TO_LOSE = 3;
export const ALARM_MAX = 10;
export const WARGA_HEAL = 6;
export const WARGA_DAMAGE = 3;
export const POS_HEAL = 2;
export const BETWEEN_POST_HEAL = 0.4;
export const SIAGA_RANGE = 3;
export const SIAGA_DAMAGE = 4;
export const FLANK_BONUS = 2;
export const DEFAULT_SEED = 12;

// Terrain: cost = movement points to enter (Infinity = impassable),
// cover = damage subtracted from hits on a unit standing there.
export const TERRAIN = {
  '.': { name: 'jalan', cost: 1, cover: 0 },
  ',': { name: 'gang', cost: 1, cover: 0 },
  s: { name: 'semak', cost: 1, cover: 2 },
  t: { name: 'tenda', cost: 1, cover: 2 },
  '~': { name: 'parit', cost: 2, cover: 0 },
  P: { name: 'pos ronda', cost: 1, cover: 1 },
  R: { name: 'rumah warga', cost: Infinity, cover: 0 },
  '#': { name: 'pagar', cost: Infinity, cover: 0 },
  o: { name: 'pohon', cost: Infinity, cover: 0 },
};

export const HEROES = [
  {
    kind: 'harjo', name: 'Pak RT Harjo', role: 'Ketua ronda', color: '#e8b34b',
    hp: 24, move: 4, dmg: 6, range: 1, start: [5, 7],
    special: { name: 'Komando!', cd: 3, range: 0, blurb: 'Kawan dalam 2 petak: +2 damage ronde ini.' },
  },
  {
    kind: 'sari', name: 'Bu Sari', role: 'Warung kopi', color: '#d96a8a',
    hp: 17, move: 4, dmg: 3, range: 1, start: [6, 7],
    special: { name: 'Teh Hangat', cd: 2, range: 3, blurb: 'Sembuhkan kawan 9 HP (jarak 3).' },
  },
  {
    kind: 'dedi', name: 'Dedi', role: 'Anak motor', color: '#4ba3e8',
    hp: 17, move: 6, dmg: 5, range: 1, start: [4, 7],
    special: { name: 'Senter Silau', cd: 3, range: 3, blurb: 'Musuh silau: lewati giliran berikut (jarak 3).' },
  },
  {
    kind: 'wiryo', name: 'Mbah Wiryo', role: 'Penjaga kentongan', color: '#7ac74f',
    hp: 15, move: 3, dmg: 4, range: 3, start: [7, 7],
    special: { name: 'Kentongan!', cd: 3, range: 0, blurb: 'Semua musuh −2 gerak; alarm +2.' },
  },
];

// intent 'rumah' = thief: prefers robbing houses (⌂). intent 'warga' =
// brawler: hunts the squad (⚔). The badge is printed on the board, so the
// split between guarding roofs and fighting people is always readable.
export const ENEMIES = {
  maling: { name: 'Maling', hp: 12, move: 5, dmg: 3, range: 1, intent: 'rumah', color: '#8a6fd6' },
  tuyul: { name: 'Tuyul', hp: 8, move: 7, dmg: 2, range: 1, intent: 'rumah', color: '#69c24a' },
  begal: { name: 'Begal', hp: 18, move: 4, dmg: 6, range: 1, intent: 'warga', color: '#c94f4f' },
  pelempar: { name: 'Orang Iseng', hp: 12, move: 4, dmg: 4, range: 3, intent: 'warga', color: '#c98a4f' },
  bos: { name: 'Bos Maling', hp: 44, move: 4, dmg: 8, range: 1, intent: 'warga', color: '#3a3a46', boss: true },
};

export const ENCOUNTERS = [
  {
    name: 'Pos 1 — Gang Melati',
    brief: 'Maling mengincar rumah Bu Tini dan Pak Haji. Jaga atapnya, jangan cuma kejar orangnya.',
    map: [
      'R..s....s..R',
      'R..,##....,R',
      '....,..o....',
      '.s..,....t..',
      '....,~~.....',
      '..o.,~~..s..',
      '....,....##.',
      'R..,..P....R',
      'R..s....s..R',
    ],
    enemies: [
      ['maling', 1, 3], ['maling', 10, 3], ['maling', 5, 1], ['begal', 6, 2], ['maling', 3, 5],
    ],
  },
  {
    name: 'Pos 2 — Pasar Kaget',
    brief: 'Tuyul cepat, pelempar batu di balik tenda. Semak dan tenda itu perisai — pakai.',
    map: [
      'R..t....t..R',
      '....,##.....',
      '.s..,....s..',
      'R..,..o...,R',
      '....,~~.....',
      '.t..,~~..t..',
      '....,....s..',
      'R..,..P...,R',
      '....s....s..',
    ],
    enemies: [
      ['tuyul', 1, 2], ['tuyul', 10, 2], ['pelempar', 3, 0], ['pelempar', 8, 0],
      ['begal', 6, 3], ['maling', 2, 5], ['begal', 9, 5],
    ],
  },
  {
    name: 'Pos 3 — Balai Warga',
    brief: 'Bos Maling turun sendiri. Kepung dia dari dua sisi, dan bunyikan kentongan.',
    map: [
      'R....##....R',
      '....s....s..',
      '.o..,....,o.',
      'R..,..##..,R',
      '....,....t..',
      '.s..,~~.....',
      '....,~~..s..',
      'R..,..P...,R',
      'R..s....s..R',
    ],
    enemies: [
      ['bos', 6, 1], ['maling', 1, 3], ['maling', 10, 3], ['begal', 4, 2],
      ['pelempar', 8, 2], ['tuyul', 6, 4],
    ],
  },
];

export const UPGRADES = [
  { id: 'kopi', name: 'Kopi Tubruk', icon: '☕', blurb: 'Semua warga +5 HP maks dan sembuh 5.' },
  { id: 'sandal', name: 'Sandal Jepit Baru', icon: '🩴', blurb: 'Semua warga +1 damage.' },
  { id: 'sepatu', name: 'Sepatu Ronda', icon: '👟', blurb: 'Semua warga +1 gerak.' },
  { id: 'teh', name: 'Teh Lebih Manis', icon: '🍵', blurb: 'Teh Hangat Bu Sari menyembuhkan +5.' },
  { id: 'baterai', name: 'Baterai Cadangan', icon: '🔦', blurb: 'Cooldown Senter Silau Dedi −1.' },
  { id: 'jati', name: 'Kentongan Jati', icon: '🪵', blurb: 'Alarm mulai dari 4 di tiap pos.' },
];

export const PALETTE = {
  groundA: '#1d2b3a',
  groundB: '#1a2735',
  panel: '#131e2e',
  panelEdge: '#2a3d57',
  gold: '#ffd76a',
  ink: '#eef3fa',
  dim: '#9db2c9',
  teal: 'rgba(80,220,200,.22)',
  tealEdge: 'rgba(80,220,200,.75)',
  danger: '#ff6b5e',
  good: '#7be495',
};
