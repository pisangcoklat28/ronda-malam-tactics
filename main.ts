// RONDA MALAM — entry point for the make.fun turn-based tactics bounty.
//
// The game itself lives in game/ as plain static files (index.html plus ES
// modules under game/src/); a desktop browser plays it offline, no library,
// no network. This program is only the courier: it sanity-checks the entry,
// stages game/ and screenshots/ into the output directory, and asks the
// vendored make.fun library to fold them into dossier.json, the summary the
// judge reads.
//
// Where things land: /output inside the grader's container. Locally, point
// MAKEFUN_OUTPUT_DIR somewhere writable instead:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// To play the game itself, run `node serve.ts` and open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// ------------------------------------------------------------------ layout

const entryDir = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The modules RONDA MALAM is made of. If one is missing the staged game
// would boot to a blank page, so refuse early with a readable reason
// instead of handing in a broken entry.
const EXPECTED_MODULES = [
  'config.js', // board, heroes, enemies, upgrades: every tuning number
  'random.js', // seeded RNG so a run replays identically
  'world.js', // turn engine: movement, intents, alarm meter, boss
  'render.js', // canvas drawing of the kampung and its three posts
  'input.js', // mouse and keyboard orders for the four ronda guards
  'audio.js', // WebAudio kentongan, senter clicks, night ambience
  'shots.js', // staged scenes behind ?shot= for the dossier screenshots
  'main.js', // boot, screen flow, the frame loop
];

// Caps from this bounty's gate. text_max_bytes shapes the dossier text;
// the rest mirror what the scorer refuses outright (a fifth screenshot, an
// oversized image, a game tree past the entry budget).
const CAPS: DossierCaps = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 50_331_648,
  game_path_max_bytes: 1_000,
};

// --------------------------------------------------------------- preflight

/** Collect every reason this entry should not be staged, in plain words. */
function preflightProblems(): string[] {
  const problems: string[] = [];

  const page = join(entryDir, 'game', 'index.html');
  if (!existsSync(page)) problems.push('game/index.html is missing — that page is what the judge opens');

  for (const name of EXPECTED_MODULES) {
    if (!existsSync(join(entryDir, 'game', 'src', name))) {
      problems.push(`game/src/${name} is missing — RONDA MALAM will not boot without it`);
    }
  }

  // shots.json names the staged scenes; every name it promises must exist
  // as a screenshot file, and every screenshot on disk should be promised,
  // so the dossier never shows a scene nobody staged (or drops one).
  const shotsDir = join(entryDir, 'screenshots');
  const onDisk = existsSync(shotsDir)
    ? readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort()
    : [];
  let promised: string[] = [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(entryDir, 'shots.json'), 'utf8'));
    if (Array.isArray(parsed)) {
      promised = parsed
        .map((shot) => (shot as { name?: unknown }).name)
        .filter((name): name is string => typeof name === 'string')
        .sort();
    }
  } catch {
    problems.push('shots.json is missing or not valid JSON — it lists the staged screenshot scenes');
  }
  for (const name of promised) {
    if (!onDisk.includes(name)) problems.push(`shots.json promises screenshots/${name} but the file is not there`);
  }
  for (const name of onDisk) {
    if (!promised.includes(name)) problems.push(`screenshots/${name} exists but shots.json never stages it`);
  }
  if (onDisk.length < 3 || onDisk.length > 4) {
    problems.push(`screenshots/ holds ${onDisk.length} images — the bounty wants 3 or 4, the first by name is the cover`);
  }
  for (const name of onDisk) {
    const bytes = statSync(join(shotsDir, name)).size;
    if (bytes > CAPS.screenshots!.max_bytes) {
      problems.push(`screenshots/${name} is ${bytes} bytes, over the ${CAPS.screenshots!.max_bytes}-byte cap`);
    }
  }

  return problems;
}

// ------------------------------------------------------------------- stage

/** Copy the playable game and its screenshots into the output directory. */
function stageEntry(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(entryDir, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  cpSync(join(entryDir, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

// --------------------------------------------------------------------- run

const problems = preflightProblems();
if (problems.length > 0) {
  console.error('main.ts: entry not staged, fix these first:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exitCode = 1;
} else {
  stageEntry();
  try {
    const dossier = buildDossier(outputDir, CAPS);
    writeFileSync(join(outputDir, 'dossier.json'), dossier);
    const shots = readdirSync(join(outputDir, 'screenshots')).filter((n) => !n.startsWith('.')).length;
    console.log(`RONDA MALAM staged: dossier.json ${dossier.byteLength} bytes, ${shots} screenshots, cover first by name.`);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    // The library stops at the first refusal; its message names the cap
    // and the path that broke it. Surface it and fail the run so a local
    // rehearsal catches what the grader would refuse.
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    console.error('main.ts: shrink or drop the offending file, then run again.');
    process.exitCode = 1;
  }
}
