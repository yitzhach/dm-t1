# Bear of the Deepwood — handoff

Everything a fresh session needs to pick this game up and keep building it.
Read this first, then `README.md` for the player-facing description.

## Where it lives

| | |
| --- | --- |
| Repo | `yitzhach/dm-t1` |
| Branch | `claude/bear-defense-game-level-one-hqvz35` — **develop and push here** |
| Game | `bear/index.html` — one self-contained file, ~4000 lines |
| Also in `bear/` | `manifest.json`, `sw.js`, `icon-180/192/512.png`, `README.md`, `tests/` |
| Play (private link) | https://claude.ai/code/artifact/eaa10f15-8eb0-4d4a-9c3d-31d3acf507eb |

The rest of the repo is an unrelated art-portfolio site. Do not touch it. The
game is deliberately confined to `bear/`, and the site's Netlify edge function
and Cloudflare worker only route `/` and `/index.html`, so `/bear/` is served
as plain static files.

## Run and test it

```bash
npx http-server -p 8137 -c-1 .        # from the repo root
# then open http://127.0.0.1:8137/bear/index.html

node bear/tests/level1.js             # full level 1 playthrough, 24 checks
node bear/tests/level2.js             # full level 2 playthrough, 37 checks
node bear/tests/touch.js              # thumbstick, hold-to-gather, look-drag, layout
node bear/tests/difficulty.js         # the three difficulty settings
node bear/tests/perf.js               # frame times in both cameras
node bear/tests/shots-level1.js       # screenshots into bear/tests/shots/
node bear/tests/shots-level2.js
```

Each suite drives the real buttons in a headless Chromium and prints
`FAILURES: n`. They need `playwright` (the harness finds a browser already on
the machine before downloading one) and the local server above; override the
address with `GAME_URL=...`.

The waves in level 2 spawn on timers, so that suite can flake if the machine is
loaded — re-run it on its own before believing a failure.

**Always run level1 and level2 after a change.** Most of the bugs found so far
were behavioural, not syntactic: an NPC that walked away from the player, an
objective that could be ticked off by work done before it started, a fear value
that never tripped the retreat.

## The rules that keep this game good

1. **One file, no libraries, no downloads.** Every sprite is drawn into an
   offscreen canvas at boot; every sound is synthesised in Web Audio. It must
   run from `file://`, from a server, and from an iPhone home-screen icon with
   no network.
2. **iPhone Safari first.** Touch controls, safe-area insets, DPR capped at 2,
   no hover-only affordances, audio unlocked on first tap.
3. **Nothing dies.** Beaten animals turn tail and run, hurt cubs hide in the
   den, a knocked-down bear wakes at home with half health. The audience is
   10–12.
4. **Both cameras, always.** Every feature must work in the map view *and* in
   first person. They share one simulation; only rendering differs.
5. **Teach by playing.** New mechanics arrive as a story beat with a quest line
   and a hint, not as a manual.
6. **Performance has a floor.** `QUALITY` auto-thins ground detail and drops the
   backing store if frames slow down. Don't add per-frame full-screen gradients;
   cache and blit (see `GFX`).

## Map of `index.html`

Numbered comment banners divide the script. Search for the number.

| Section | Contains |
| --- | --- |
| 1 Utilities | `clamp`, `lerp`, `dist`, `angDelta`, `hashRnd` (deterministic scenery) |
| 2 Sound | synthesised effects — `Sound.roar()`, `.swat()`, `.build()` … |
| 3 Save | `localStorage`, wrapped in try/catch: words, fox honesty, level, difficulty |
| 4 Words | `WORDS` glossary — the reading layer |
| 5 Art | `sprite(name, w, h, draw)` → `SPR`; helpers `quadTop`, `quadSide`, `birdTop`, `birdSide` |
| 6 World | `DIFFS`, `DEF` (every entity), `BUILDS`, water helpers, `newGame`, `placeFamily`, `scatterWoods` |
| 7 Input | thumbstick, look-drag, buttons, keyboard |
| 8 Simulation | `updateBear`, actions, building, `updateFoe`, `foeTarget`, fear, waves |
| 9 Rendering | `drawTop`, `drawFP` (billboards on a projected ground plane), effects, markers |
| 10 UI | `UI` (HUD, toasts, build sheet, pickers), `Dlg` (conversations), portraits |
| 11 Story | `Story`, `honesty()`, `LEVEL1_STEPS`, `LEVEL2_STEPS`, `LEVELS` |
| 12–13 | main loop, `autoQuality`, `endLevel`, `startLevel`, boot |

### The data tables are the API

- **`DEF[type]`** — every creature, prop and structure. `r` collision radius,
  `h` height in first person, `top`/`side` sprite names, and flags: `foe`,
  `ally`, `blocker`, `movable`, `fly`, `aquatic`, `flat`, `len` (capsule
  half-length for walls and bridges), `harvest`, `fearRoar`, `fearFire`,
  `fearTotem`.
- **`BUILDS[key]`** — name, icon, cost, description, optional `level` gate and
  `dig` duration.
- **`DIFFS[key]`** — multipliers: `hp`, `dmg`, `speed`, `count`, `yield`,
  `burn`. Read them through `D()`, never directly.
- **`LEVELS[n]`** — `{ n, name, blurb, build(G), steps }`. A level is a build
  function plus a list of story beats.

### Adding things

- **An animal**: one `DEF` entry, two sprites (`_top` and `_side`), a branch in
  `foeTarget()` if it wants something unusual, and a line in `spawnWave`'s sound
  switch. Difficulty and rendering come free.
- **A building**: one `BUILDS` entry, one `DEF` entry, two sprites. Add a case
  in `placeBuild()` only if it needs special placement (bridges snap to rivers,
  pits start a dig).
- **A story beat**: an object in the level's steps array with
  `start()`, `check(t)` and optional `done()`. `t.t` is seconds since the beat
  began. Set objectives with `Story.setQuest(text, hint, marker)`.
- **A level**: `LEVELS[3] = { n: 3, name, blurb, build(G), get steps() {...} }`.
  The title-screen picker builds itself from `LEVELS`.

## What is in the game now

**Level 1 — Trouble at the Berry Pile.** Clearing, den, two cubs, a stockpile
raiders steal from. Squirrels, wolves at dusk, a mountain lion at night.
Campfire / bramble fence / stone cairn. Teaches gathering, building, fire, roar,
sling.

**Level 2 — The River and the Wings.** A gorge with a waterfall; the food is on
the far bank. Crossings: log bridge (snaps square onto the river), vine swing,
shallow ford guarded by a snapping turtle that accepts a fish. Wildcats,
ostriches, an albatross, vultures (they fly — `z` altitude, immune to fences and
pits), an alligator that never leaves the water. Dug pits, long hedges, carved
totems. Three neighbours you pay in food: Maple (bridge, 3 fish), Sooty
(direction of the next raid, 4 berries), Bristle (two pits, 5 berries).

**Everywhere:** three difficulties; anything you build can be lifted, carried,
put down elsewhere or salvaged; a work-progress ring; off-screen raider markers.

**Rustle the fox** is the spine of the story. `G.fox.honesty` (0–100, saved
across sessions) decides whether his tips are true, and rises when the player
works with him, catches him kindly, or forgives him. Level 2's finale branches
on it at 55.

## Gotchas that already cost time

- **`actionTarget()` is tiered**, not nearest-wins: talk/hire (0), interact —
  feed, lift, stones, store, swing (1), fish (2), gather (3). A held ACT button
  passes `skipTalk`, so holding to gather never opens a conversation.
- **Story beats must baseline their own progress** in `start()`. Otherwise work
  done earlier (a hired badger's pits) ticks the objective off instantly.
- **Fear must go through `addFear()`.** Assigning `e.fear` directly never trips
  the retreat.
- **NPCs must not walk away from the player.** Rustle approaches only within 430
  units and stops when close; allies stay near their own patch.
- **Dead entities linger until `updateProps()` filters them** — filter `!e.dead`
  when searching in the same tick.
- **Don't edit from the repo root by accident.** The root has its own
  `index.html` belonging to the other site. Use absolute paths in scripts.

## Next job: let the animals talk without so much reading

Agreed with the user, not yet built. Three layers, in this order:

1. **Speech.** Use the browser's built-in `speechSynthesis` — no audio files.
   Speak every dialogue line automatically, with a voice per character (Rustle
   quick and higher-pitched, Bristle slow and low, Sooty clipped, the narrator
   plain). Keep the text on screen for anyone who wants it. Needs: a Voice
   on/off toggle in the pause menu (saved), a first-tap unlock like the audio
   context, cancel-on-advance so lines don't stack, and a graceful no-op where
   the API or a voice is missing. Strip the `{word|shown}` vocabulary markup
   before speaking.
2. **Pictures.** Short messages become icon bubbles — the crow shows
   `🐺 → ⬅️` rather than "wolves from the west"; Maple shows `🐟🐟🐟 → 🌉`.
   Words stay underneath in small type, optional. Best as a `icons:` field on a
   dialogue node, rendered big above the text.
3. **Fewer stops.** Most chatter should not pause the game: float it as a bubble
   over the animal's head that the player can walk past. Reserve the modal box
   for real decisions (paying, choosing a reply). This alone removes more than
   half the reading stops.

Keep the Word Bank: tapping a yellow word should still open its card. The goal
is that reading becomes a bonus, not a toll gate.

## Parked for later

Bows and aimed slings; snow and a winter larder; a beaver dam that moves the
river; cubs old enough to help; whatever Rustle does with a reputation he has
finally earned.

## Publishing

- **Artifact** (what the user plays on their phone): rebuild a copy of
  `index.html` with the `<!DOCTYPE>/<html>/<head>/<body>` wrapper stripped, the
  `manifest`/`icon` links and the service-worker registration removed, then
  publish that file to the existing artifact URL above so the link stays stable.
- **Netlify**: the user's account has an empty site `bear-of-the-deepwood`
  waiting for the `bear/` folder — that build gets the icon, full-screen
  standalone mode and offline play. Deploying from a Claude Code session may be
  blocked by network policy (`api.netlify.com` denied); the user can drag the
  folder onto the Netlify dashboard or run
  `npx netlify-cli deploy --dir=bear --prod --site bear-of-the-deepwood`.
