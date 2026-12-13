# Build notes — RONDA MALAM

Turn-based tactics, plain canvas + ES modules, no library, no network.
One job per file: `config.js` holds every balance number and table,
`random.js` the seeded mulberry32 stream, `world.js` the DOM-free rules
(campaign/encounters, Dijkstra movement, cover/flank damage, alarm,
enemy AI, upgrades, greedy bot, campaign simulator), `render.js` all
drawing, `input.js` pointer/keyboard intents, `audio.js` WebAudio synth,
`shots.js` screenshot staging by really playing the logic, `main.js`
screens, selection and the enemy-phase animation queue.

## The twist

Thieves prefer robbing houses (⌂ badge) while brawlers hunt the squad
(⚔ badge). Houses hold 3 loot each; three emptied houses lose the post
even if every hero is standing, so the squad must split between guarding
roofs and fighting people. The kentongan alarm meter fills as enemies
fall and houses are robbed; at 10 the whole kampung wakes — heroes heal,
enemies take damage, once per post.

## Verification (this build)

- Bot simulation, 400 seeds through the real rules: campaign win 53.3%,
  post win rates 96.0% / 95.8% / 53.3%, average rounds 4.7 / 5.4 / 6.2.
  Seed 3 is a real bot campaign win (used for the victory screenshot);
  seed 1 is a real loss (three houses emptied at Pos 3).
- Same-seed determinism checked in Node and in the browser engine:
  identical campaign summaries.
- Headless Chromium playtest with real mouse/keyboard: title → start
  click → select Dedi (key 3) → click tile (4,4) moves him → Space →
  enemy phase resolves to round 2 with enemies advanced → staged
  battle (round 3, Dedi selected) / upgrade / victory screens → upgrade
  pick by key 1 → restart from the end screen → lose path. 14/14
  checks passed, zero page/console/network errors.
- Screenshots are real 1280×800 renders staged via `?shot=` (the bot
  actually plays to each frame), each well under the 256 KiB cap.
- `node main.ts` run twice produces a byte-identical dossier under the
  caps (dossier ≤ 1.5 MiB, text ≤ 160 KiB, 4 screenshots, game tree far
  under 993 entries / 48 MiB, index.html far under 1 MiB).
