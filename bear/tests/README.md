# Tests

Headless-Chromium suites that drive the real game through its own buttons.

```bash
npx http-server -p 8137 -c-1 .     # from the repo root, in another shell
node bear/tests/level1.js
node bear/tests/level2.js
node bear/tests/resume.js         # closing the game and coming back to it
node bear/tests/touch.js
node bear/tests/difficulty.js
node bear/tests/perf.js            # frame times, both cameras
node bear/tests/shots-level1.js    # screenshots into ./shots/
node bear/tests/shots-level2.js
```

Each prints `PASS` / `**FAIL**` lines and a final `FAILURES: n`. Requires
`playwright`; `_lib.js` finds a browser already installed on the machine before
falling back to Playwright's own download, and reads `GAME_URL` if the game is
served somewhere other than `http://127.0.0.1:8137/bear/index.html`.

`level2.js` spawns waves on timers, so it can still flake when the machine is
very busy; re-run it alone before treating a failure as real. Two flakes that
used to fire every few runs are fixed: the fence-lift block now sends the
wanderers home first (a neighbour within talking distance outranks LIFT), and
the vine swing presses the button in the same breath as placing the bear, since
she drifts off her mark otherwise and swings the wrong way. Both still drive
the real buttons.

`resume.js` reloads the page for real, so it covers the thing unit tests
cannot: that the world comes back with its references re-linked, that a
conversation waiting to happen is re-armed, and that a corrupt save is
discarded rather than breaking the title screen.
