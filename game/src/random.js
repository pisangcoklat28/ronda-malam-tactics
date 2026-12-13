// One seeded stream per campaign: damage wobble and enemy tie-breaks.
// Same seed = same night, which the playtest harness relies on.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Damage wobble: -1, 0 or +1.
export function wobble(rng) {
  return Math.floor(rng() * 3) - 1;
}

// Fisher-Yates on a copy, driven by the campaign stream.
export function shuffled(rng, items) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function pick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}
