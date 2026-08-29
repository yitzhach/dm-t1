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
node bear/tests/resume.js             # closing the game and coming back, 36 checks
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

The waves in level 2 spawn on timers, so that suite can still flake on a loaded
machine — re-run it on its own before believing a failure. Two flakes that used
to fire every few runs are fixed, both the same shape: the test set something up
and pressed a button a few hundred milliseconds later, and the world moved in
between. The fence-lift block sends the wanderers home first (a neighbour within
talking distance outranks LIFT, per `actionTarget()`'s tiers), and the vine swing
presses the button inside the same `evaluate` that places the bear.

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
| 2 Sound | synthesised effects — `Sound.roar()`, `.swat()`, `.build()` … — and `Voice`, which speaks dialogue through `speechSynthesis` |
| 3 Save | `localStorage`, wrapped in try/catch. `Save` is what you keep forever (words, fox honesty, settings); `Run` is the half-finished level |
| 4 Words | `WORDS` glossary — the reading layer |
| 5 Art | `sprite(name, w, h, draw)` → `SPR`; helpers `quadTop`, `quadSide`, `birdTop`, `birdSide` |
| 6 World | `DIFFS`, `DEF` (every entity), `BUILDS`, water helpers, `newGame`, `placeFamily`, `scatterWoods` |
| 7 Input | thumbstick, look-drag, buttons, keyboard |
| 8 Simulation | `updateBear`, actions, building, `updateFoe`, `foeTarget`, fear, waves |
| 9 Rendering | `drawTop`, `drawFP` (billboards on a projected ground plane), effects, markers |
| 10 UI | `UI` (HUD, toasts, build sheet, pickers), `Dlg` (conversations), `Chat` (speech bubbles), portraits |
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
- **`SPEAKERS` / `SHORTNAME` / `Voice.profile`** — keyed by `who`. A new speaking
  character needs a row in each, plus a `_side` sprite for the portrait and an
  arm in `speakerEnt()` so bubbles know where its head is.

### Adding things

- **An animal**: one `DEF` entry, two sprites (`_top` and `_side`), a branch in
  `foeTarget()` if it wants something unusual, and a line in `spawnWave`'s sound
  switch. Difficulty and rendering come free.
- **A building**: one `BUILDS` entry, one `DEF` entry, two sprites. Add a case
  in `placeBuild()` only if it needs special placement (bridges snap to rivers,
  pits start a dig).
- **A line of dialogue**: a `{ who, text, icons }` node. `icons` is a short row
  of emoji shown big above the words — one idea per row, and use the glyph the
  build menu already uses for a thing. `Dlg.play(lines, onEnd)` puts it in the
  box and pauses; `Chat.say(animal, lines)` floats it over that animal's head
  and the game carries on. Both speak the line aloud.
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
Every line is spoken aloud, most carry a row of pictures, and ordinary chatter
floats over the animal's head rather than stopping the game. Closing the game
keeps the level: the title screen leads with **Carry on**.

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
- **A saved run stores entity ids, not objects.** `G.den`, `G.stock`,
  `G.foxEnt`, `G.cubs`, `G.allies` and `G.quest.marker` all point *into*
  `G.ents`. JSON turns those into separate copies, so `Run.resume()` re-links
  them by id — patch the den and the wolves chew a different one otherwise. Any
  new reference from `G` into an entity needs a line in `snapshot()` and in
  `resume()`, and a check in `resume.js`.
- **`Run.resume()` never calls a beat's `start()`.** Re-running it would spawn
  a second wave and replay the conversation. Everything `start()` sets that
  outlives it lives in `G` (the quest text and marker included) — except a
  waiting conversation, which is a function. The two beats that arm one
  (`pendingFox`, `pendingCrow`) carry a `rehydrate()`; a third would need one too.
- **Anything on a timer closes the save.** `Story.after()` sets `arming`, and
  `Run.safe()` refuses to write while it is set — resuming into the gap before
  a wave lands would skip the wave, and into the dawn beat would strand the
  player with no scorecard coming.
- **`#bubbles` must stay after `#hud` in the markup.** Earlier and the
  first-person look zone swallows taps on a bubble's yellow words; it also has to
  stay before `#sheet` and `#dlg`, which own the screen when they are up.
- **Don't animate a bubble's `transform`.** The shared `pop` keyframe ends on
  `transform: none`, which beats the inline transform that positions it and
  parks the bubble in the corner for a quarter of a second. `bubin` fades only.
- **`backToTitle()` now clears `Dlg.open`.** Bubbles wait on that flag, so
  leaving mid-conversation used to freeze them for the rest of the session.

## Talking without so much reading — built

All three layers agreed with the user are in. The shape of it:

**Speech.** `Voice` (section 2) speaks every line through the browser's own
`speechSynthesis` — no audio files, so the no-download rule holds. A profile per
character gives Rustle a quick high voice, Bristle a slow low one, Sooty a clipped
one and the narrator a plain one; each picks one of the browser's voices by a hash
of `who`, so a character sounds the same every time. `plainWords()` strips the
`{word|shown}` markup and the screen symbols (▾ ▸, emoji) before speaking.
`speak()` cancels first, so lines never stack when you tap Next. A **Voice on/off**
toggle sits beside Sound in the pause menu and is saved. The first tap primes it
with a silent word, the same way the audio context is unlocked. Where the API or a
voice is missing it is a complete no-op — headless Chromium reports the API with
zero voices and the suites run clean.

**Pictures.** Any dialogue node can carry `icons: '🐟🐟🐟 → 🌉'`, drawn big above
the text with the words underneath in smaller type. Roughly forty nodes have them
now: prices, raid directions (`dirIcon()` turns a compass word into one arrow that
matches the north-up map), recipes, and what fears what. Keep each row to one idea,
and reuse the glyph from `BUILDS[key].icon` so the picture points at the button
that makes the thing.

**Fewer stops.** `Chat.say(animal, lines)` floats a line over that animal's head
instead of stopping the game — DOM bubbles over the canvas, so the yellow words
stay tappable and the Word Bank works from a bubble too. It works in both cameras
(`screenOf()` projects through whichever is running) and falls back to a caption
pinned above the controls when the speaker is off-screen or it is the narrator
talking. `Chat.place()` keeps bubbles out of the top HUD strip and the two bottom
control corners, sliding the tail sideways to keep it pointing at the speaker.
Bubbles are timed off `G.t`, so they hold still while the game is paused.

What now floats instead of stopping: Rustle's between-times chatter, a neighbour's
shrug, and the commentary that used to follow a beat — the campfire and squirrel
beats in level 1, the hiring, hedge and totem lessons in level 2. Thirteen modal
stops gone from a full playthrough of both levels, and where a lesson left the box
the standing quest hint was widened to carry it.

### Where a modal is still right, and why

`Dlg.play` calls `Chat.clear()` — a bubble must never compete with the box — so a
beat whose successor opens a modal in the same tick would have its bubbles wiped
before anyone read them. Those stayed modal, along with the genuine decisions:

- anything with `choices` (paying, answering Rustle, the neighbours' offers);
- each level's opening, which sets the scene before the player has done anything;
- level 1's sling unlock, because the fox's tip modal opens the instant it ends
  (trimmed from four nodes to three, with pictures);
- both closing beats, because `endLevel()` puts the scorecard up 1.4s later.

A beat that hands off to bubbles calls `Story.next()` **immediately** and lets the
bubbles play over the gameplay that follows. Do not make the story wait on the
chat queue: the suites assert that a beat advances promptly after its trigger, and
more to the point, waiting is the thing this job removed.

## Picking the game back up — built

`Run` (section 3, under `Save`) keeps the half-finished level in
`localStorage` under `deepwood.run.v1`, separate from the forever-progress so a
bad run cannot cost anyone their Word Bank. A snapshot is ~54 KB of JSON: the
whole entity list, the bear, resources, the story position, the time of day.

It is written on a 4-second throttle from `update()`, and forced when the player
pauses, backgrounds the app (`visibilitychange`), leaves the page (`pagehide`),
or goes back to the title. It is only ever written at a moment the game can be
walked straight back into — `Run.safe()` refuses while a conversation is open,
while a beat is mid-`done()` (`Story.locked`), or while a wave is on a timer
(`Story.arming`). That is what lets `resume()` skip `start()` entirely.

The title screen leads with **Carry on**, naming the level and the objective and
how long ago it was saved; `Start` steps down to a secondary button and says
"Start this level again" so the two are not confused. Finishing a level clears
the run; starting one replaces it.

`Save.works` is false when the browser refuses storage at all (private
browsing, or an embedded context with storage blocked) — the title screen then
says so plainly instead of silently forgetting. **The artifact copy is the one
at risk here**: it runs framed inside claude.ai, so a browser set to block
third-party storage may give it nothing. The hosted copy is a top-level page on
its own origin and is not affected.

## Next job — nothing agreed yet

Worth considering, in rough order of value:

1. **More than one save slot**, if two children ever share a phone. One run is
   stored; starting a level replaces it.
2. **A voice picker.** Right now a character's voice is whatever the hash lands on
   in the browser's list, which varies by device. A short list in the pause menu,
   or at least a check that two characters never draw the same voice, would make
   them tell apart reliably.
3. **Icons on the rest.** The emotional beats (Rustle's confession, level 2's
   finale) were deliberately left wordy. Some of them could take a picture.
4. **Bubbles for the animals that never speak.** Cubs, and foes with something to
   telegraph — a wildcat that has spotted the pile — would make the woods feel
   busier now the channel exists.

## Parked for later

Bows and aimed slings; snow and a winter larder; a beaver dam that moves the
river; cubs old enough to help; whatever Rustle does with a reputation he has
finally earned.

## Publishing

Two live copies, from the same `bear/index.html`.

**Artifact** — what the user plays on their phone, at the link in *Where it
lives*. `node bear/tools/build-artifact.js` does the whole transformation:
the host supplies its own `<!doctype>/<html>/<head>/<body>`, so the wrapper
and the `manifest`/`icon` links come off, the service-worker registration
goes (nothing to register against), and the "Add to Home Screen" nudge is
rewritten — from an artifact that gives you a bookmark, not the offline
standalone app. The script asserts both the removals and the keeps, so a
silent half-strip fails loudly.

```bash
node bear/tools/build-artifact.js /tmp/bear-artifact.html
# then publish that file, passing the artifact URL so the link stays stable
```

Two things to know before republishing:

- **Read the live artifact first.** The publish is refused otherwise, and it
  is not a formality: the live copy carried a hand-edited a2hs line that was
  never in the repo. Diff a rebuild of the commit it was published from
  against the live source before assuming they match; anything only the
  artifact has belongs in the build script, not in a one-off edit.
- **The share pin does not follow a publish.** Viewers on the shared link
  keep seeing the version that was pinned; the user has to move the pin from
  the page's share menu for anyone else to get the new build.

**A hosted copy** — Cloudflare Pages, Netlify, anywhere static. Everything in
`bear/` is relative, so the site root is just these six files:

```
index.html  manifest.json  sw.js  icon-180.png  icon-192.png  icon-512.png
```

Upload the *contents*, not the folder, or the game lands at a subpath. This
copy is the one that gets the home-screen icon, full-screen standalone mode
and offline play. `npx wrangler pages deploy . --project-name bear-of-the-deepwood`
from a directory holding those files does it in one command; the user also has
an empty Netlify site `bear-of-the-deepwood` waiting. Deploying from a Claude
Code session may be blocked by network policy — hand the user a zip instead.

After a redeploy, bump `CACHE` in `sw.js` (`deepwood-v1` → `v2`) or the
service worker will keep serving the old files to anyone who has played before.
