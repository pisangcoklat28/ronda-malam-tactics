// Screenshot staging (?shot=...): every staged frame is reached by really
// playing the logic with the greedy bot — no faked positions or HP.

import {
  aliveEnemies, botHero, botPickUpgrade, botRound, doMove, endRound,
  heroes, log, manhattan, reachable, stepEnemy,
} from './world.js';

// Returns { screen, selectedKind } for main.js to present.
export function applyShot(state, shot) {
  if (shot === 'title') return { screen: 'title', selectedKind: 'harjo' };

  if (shot === 'battle') {
    botRound(state); // round 1, fully played
    botRound(state); // round 2, fully played
    state.events.length = 0;
    // Round 3, hand back to the player with Dedi selected. If no enemy is
    // in his flashlight-melee reach yet, he really moves (1 AP) toward the
    // nearest one so the red target ring and teal moves both read.
    const dedi = heroes(state).find((h) => h.kind === 'dedi');
    const inReach = () => aliveEnemies(state).some((e) => manhattan(dedi.x, dedi.y, e.x, e.y) <= dedi.range);
    if (dedi.alive && dedi.ap > 0 && !inReach()) {
      const tiles = [...reachable(state, dedi).values()]
        .filter((t) => aliveEnemies(state).some((e) => manhattan(t.x, t.y, e.x, e.y) <= dedi.range))
        .sort((a, b) => a.cost - b.cost);
      if (tiles.length) doMove(state, dedi, tiles[0].x, tiles[0].y);
    }
    log(state, 'Dedi menyalakan senter: "Yang berlingkar merah itu, sikat!"');
    state.events.length = 0;
    return { screen: 'battle', selectedKind: 'dedi' };
  }

  if (shot === 'upgrade') {
    let guard = 0;
    while (state.phase === 'player' && guard++ < 40) botRound(state);
    state.events.length = 0;
    return { screen: 'upgrade', selectedKind: 'harjo' };
  }

  if (shot === 'victory') {
    let guard = 0;
    while (guard++ < 300 && state.phase !== 'won' && state.phase !== 'lost') {
      if (state.phase === 'upgrade') { botPickUpgrade(state); continue; }
      if (state.phase === 'player') botRound(state);
      else if (state.phase === 'enemy') { if (!stepEnemy(state)) break; }
      else break;
    }
    state.events.length = 0;
    return { screen: 'end', selectedKind: 'harjo' };
  }

  return { screen: 'battle', selectedKind: 'harjo' };
}

// Used by the harness to prove staging is honest: a staged victory must be
// a real bot win, a staged upgrade a real cleared post.
export function shotSummary(state) {
  return {
    phase: state.phase,
    encounterIdx: state.encounterIdx,
    round: state.round,
    postsHeld: state.stats.postsHeld,
    heroesAlive: heroes(state).filter((h) => h.alive).length,
    enemiesAlive: aliveEnemies(state).length,
  };
}

export { botHero, endRound };
