# Bear of the Deepwood

A single-file game for iPhone Safari. You are **Bramble**, a bear with two cubs, a
berry pile to defend and a fox friend who is trying very hard to stop lying.

Two levels, three difficulties, one file.

Play it at **`/bear/`** on this site, or open `bear/index.html` from anywhere —
there are no downloads, no libraries and no network calls. Every animal, tree and
sound is drawn or synthesised in the browser at start-up.

## Putting it on the home screen (iPhone)

1. Open the page in **Safari**.
2. Tap **Share** → **Add to Home Screen**.
3. Launch it from the icon: full screen, no browser chrome, and it keeps working
   with no signal (a small service worker caches the page).

The game keeps your place by itself. Close it whenever you like — put the phone
down, switch apps, shut the tab — and the title screen leads with **Carry on**,
the level exactly as you left it: what you built, what you were carrying, where
you were standing, the time of day. Finishing a level clears it; starting one
over replaces it.

Kept separately, and for good: the Word Bank, Rustle's honesty, your best
stockpile and your camera

## Two cameras

Tap **👁 VIEW** (or press `V`) at any time.

- **Map view** — looking down on the clearing, north is up.
- **Bramble's eyes** — first person, with her paws and snout in the frame.

Everything works the same in both: the same build outline, the same buttons.

## Levels and difficulty

Pick both on the title screen, or from the pause menu → **Levels & difficulty**.

| Level | | |
| --- | --- | --- |
| **1 — Trouble at the Berry Pile** | A clearing, two cubs, squirrels, wolves at dusk and a mountain lion at midnight. | Teaches gathering, building, fire and the roar. |
| **2 — The River and the Wings** | A gorge with a waterfall, neighbours who work for food, and things that come from above. | Teaches crossings, traps, hired help and the birds. |

| Difficulty | What changes |
| --- | --- |
| **Cub Scout** | Fewer raiders, softer teeth, and every gather gives more. |
| **Woodsbear** | The Deepwood as it is. |
| **Winter Teeth** | Half again as many animals, hungrier and faster, thinner pickings, and fire burns wood fast. |

Every number is a multiplier over the same table of animals, so a new creature
picks up the difficulty for free.

## Controls

**Phone.** Left thumb on the circle to move (in first person, up walks forward
and left/right turn). Slide your right thumb anywhere on the right half of the
screen to look around. The buttons: **SWAT**, **ROAR**, **SLING**, **ACT**
(it renames itself — CHOP, PICK, BREAK, FISH, FEED, STORE, TALK) and **BUILD**.

**Computer.** `W A S D` / arrows move, drag the mouse to look, `Space` swat,
`R` roar, `F` sling, `E` act, `B` build, `V` camera, `Esc` pause.

## Things you can do with what you build

Nothing you build is stuck where you put it. Walk up to a fence, hedge, cairn or
totem and ACT becomes **LIFT** — carry it (you walk slower) and **Put down**
anywhere, or **Salvage** it for most of the materials back. A long **hedge** is
twice the fence for a bit more wood, and lies along the way they come.

## What Level 1 teaches

| System | How it works |
| --- | --- |
| Resources | Logs and trees give wood, rocks give stone, bushes give berries, the northern shallows give fish. |
| Stockpile | Food you carry home feeds the cubs. Raiders steal from the pile, so what you keep is your score. |
| Building | Campfire (wolves keep away from flame, and it eats wood), Bramble Fence (they must chew through it), Stone Cairn (slowly stacks sling ammunition). |
| Deterrents | Different animals fear different things: a roar routs squirrels and barely troubles a wolf; wolves will not cross firelight; only a *big* blaze turns a mountain lion. Roaring also calls the cubs home. |
| The fox | Rustle's tips may or may not be true. His honesty is a number that grows when you work with him, catch him kindly, or forgive him — and it decides how often his next tip is real. It carries over between plays. |
| Reading | Reading is a bonus here, not a toll gate. Every line is **spoken aloud** in that animal's own voice, most lines carry a row of **pictures** saying the same thing, and ordinary chatter floats over the animal's head as a bubble you can walk straight past — only real decisions stop the game. Yellow words can still be tapped for pronunciation, meaning and an example sentence, and they collect in the **Word Bank**, from a bubble as well as from the dialogue box. Rustle also asks the occasional comprehension question, and pays for right answers. |

Nothing in the Deepwood dies. Beaten animals turn tail and run, hurt cubs hide in
the den, and a knocked-down bear wakes up at home with half her health.

## What Level 2 adds

| Thing | How it works |
| --- | --- |
| Rivers | Deep water stops anything that walks. A **shallow ford** can be waded — the snapping turtle in it will take a fish in payment. |
| Waterfall | The head of the gorge, and the best fishing in the valley. |
| Bridges | Aim a **Log Bridge** at the water and it squares itself up on the river. Everyone can cross it, including your enemies. |
| Vines | Hanging from trees along the gorge. ACT to **SWING** — a fast arc that ignores water, walls and whatever was chasing you. |
| Dug pits | Free, but slow to dig. Catches anything that walks and holds it while you deal with it. Two catches and it caves in. Birds fly straight over. |
| Totems | A carved bear face on a post. Big birds will not come near it. |
| Neighbours | **Maple** the beaver lays a bridge for 3 fish. **Sooty** the crow names the direction of the next raid for 4 berries. **Bristle** the badger digs two pits for 5 berries. They always tell the truth — that is the contrast with Rustle. |
| Wildcats | A pack that splits up and goes for the cubs. Walls and pits work. |
| Ostriches | Flightless, enormous, fast, and they swallow three mouthfuls at a time. A roar barely dents them. |
| Albatross | Comes for the fish. Sling it or stand a totem near the pile. |
| Vultures | Aerial. Fences and pits mean nothing to them. |
| Alligator | Lives in the gorge and lunges at anything that comes near the water. It never leaves the river, so a bridge is safer than a swim. |

Rustle's arc pays off here: at 55% honesty or better he draws half the final pack
away and keeps his word. Below that he tries, tells you honestly that he might
fail, and mostly does.

## The beats of Level 1

Meet Rustle → gather wood → build the first campfire → a squirrel raid on the
berry pile → fill the stockpile → Rustle makes you a sling → fortify with fences
on the side Rustle *says* the wolves will come from → wolves at dusk → Rustle
tells the truth about his tip → a mountain lion prowls the clearing at night →
dawn, and a scorecard.

## Where things are in the code

`index.html` is one file, in numbered sections:

1. utilities 2. sound (Web Audio) 3. save data 4. the word list 5. art — every
sprite drawn once into an offscreen canvas, a `top` and a `side` for the two
cameras 6. world definitions and the Level 1 clearing 7. input 8. simulation —
the bear, fear, enemy behaviour, building 9. rendering — `drawTop` and `drawFP`
10. interface, conversations and the speech bubbles 11. the Level 1 story script
12. the loop.

Anything an animal says is a `{ who, text, icons }` node. `Dlg.play(...)` puts it
in the box and stops the game — keep that for decisions. `Chat.say(animal, ...)`
floats it over their head instead and lets the player keep walking. Either way
`Voice` reads it out.

Adding an animal means one entry in `DEF` plus two sprites. Adding a building
means one entry in `BUILDS`. Adding a beat means one step object in `Story.steps`.

## The beats of Level 2

Meet Sooty → cross the gorge (bridge, vine or ford) → fill the larder from the far
bank → the wildcat pack → set traps and walls (or hire Bristle) → the ostrich raid
→ the albatross → vultures at dusk → the last push in the dark, with Rustle making
good on his word → dawn, and a scorecard.

## Ideas parked for Level 3

Bows and slings that can be aimed properly, snow and a winter larder to survive on,
a beaver dam that changes where the river runs, cubs old enough to help, and
whatever Rustle does with a reputation he has finally earned.
