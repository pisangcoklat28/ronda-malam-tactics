// Pointer and keyboard translation: screen pixels in, game intents out.

import { BOARD_X, BOARD_Y, COLS, ROWS, TILE } from './config.js';

export function tileAt(px, py) {
  const x = Math.floor((px - BOARD_X) / TILE);
  const y = Math.floor((py - BOARD_Y) / TILE);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return { x, y };
}

export const inRect = (px, py, rect) =>
  px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;

// Canvas backing store is 1280x800; CSS may scale it to the window.
export function canvasPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return [
    (event.clientX - rect.left) * (canvas.width / rect.width),
    (event.clientY - rect.top) * (canvas.height / rect.height),
  ];
}

export function keyIntent(event) {
  const k = event.key;
  if (k === ' ') return { type: 'end' };
  if (k === 'Tab') return { type: 'next' };
  if (k === 'Escape') return { type: 'cancel' };
  if (k >= '1' && k <= '4') return { type: 'select', index: Number(k) - 1 };
  if (k === 'q' || k === 'Q') return { type: 'special' };
  if (k === 'e' || k === 'E') return { type: 'siaga' };
  return null;
}
