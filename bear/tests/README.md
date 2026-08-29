# Tests

Headless-Chromium suites that drive the real game through its own buttons.

```bash
npx http-server -p 8137 -c-1 .     # from the repo root, in another shell
node bear/tests/level1.js
node bear/tests/level2.js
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

`level2.js` spawns waves on timers, so it can flake when the machine is busy.
Re-run it alone before treating a failure as real.
