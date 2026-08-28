# Bear of the Deepwood — Level 1

A single-file game for iPhone Safari. You are **Bramble**, a bear with two cubs, a
berry pile to defend and a fox friend who is trying very hard to stop lying.

Play it at **`/bear/`** on this site, or open `bear/index.html` from anywhere —
there are no downloads, no libraries and no network calls. Every animal, tree and
sound is drawn or synthesised in the browser at start-up.

## Putting it on the home screen (iPhone)

1. Open the page in **Safari**.
2. Tap **Share** → **Add to Home Screen**.
3. Launch it from the icon: full screen, no browser chrome, and it keeps working
   with no signal (a small service worker caches the page).

Progress — the Word Bank, Rustle's honesty, your best stockpile and your camera
preference — is saved on the device.

## Two cameras

Tap **👁 VIEW** (or press `V`) at any time.

- **Map view** — looking down on the clearing, north is up.
- **Bramble's eyes** — first person, with her paws and snout in the frame.

Everything works the same in both: the same build outline, the same buttons.

## Controls

**Phone.** Left thumb on the circle to move (in first person, up walks forward
and left/right turn). Slide your right thumb anywhere on the right half of the
screen to look around. The buttons: **SWAT**, **ROAR**, **SLING**, **ACT**
(it renames itself — CHOP, PICK, BREAK, FISH, FEED, STORE, TALK) and **BUILD**.

**Computer.** `W A S D` / arrows move, drag the mouse to look, `Space` swat,
`R` roar, `F` sling, `E` act, `B` build, `V` camera, `Esc` pause.

## What Level 1 teaches

| System | How it works |
| --- | --- |
| Resources | Logs and trees give wood, rocks give stone, bushes give berries, the northern shallows give fish. |
| Stockpile | Food you carry home feeds the cubs. Raiders steal from the pile, so what you keep is your score. |
| Building | Campfire (wolves keep away from flame, and it eats wood), Bramble Fence (they must chew through it), Stone Cairn (slowly stacks sling ammunition). |
| Deterrents | Different animals fear different things: a roar routs squirrels and barely troubles a wolf; wolves will not cross firelight; only a *big* blaze turns a mountain lion. Roaring also calls the cubs home. |
| The fox | Rustle's tips may or may not be true. His honesty is a number that grows when you work with him, catch him kindly, or forgive him — and it decides how often his next tip is real. It carries over between plays. |
| Reading | Yellow words in conversations can be tapped: pronunciation, meaning, an example sentence, and they collect in the **Word Bank**. Rustle also asks the occasional comprehension question, and pays for right answers. |

Nothing in the Deepwood dies. Beaten animals turn tail and run, hurt cubs hide in
the den, and a knocked-down bear wakes up at home with half her health.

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
10. interface and conversations 11. the Level 1 story script 12. the loop.

Adding an animal means one entry in `DEF` plus two sprites. Adding a building
means one entry in `BUILDS`. Adding a beat means one step object in `Story.steps`.

## Ideas parked for Level 2

Giant vultures (they ignore fences — they come from above), alligators at the
water, snapping turtles guarding the shallows, a pack of wildcats that splits up,
befriending animals with food and paying them for work, bows and traps, and the
next stretch of Rustle's road back to being honest.
