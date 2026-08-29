// Shared harness for the Deepwood test suites.
//
// Each suite drives the real game in a headless Chromium, exercising the
// same buttons a player taps. Nothing here knows about a particular
// machine: Playwright and Chromium are located at run time, and the game
// is fetched from a locally served copy of the repo.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function loadPlaywright() {
  const tries = ['playwright', '@playwright/test'];
  for (const name of tries) {
    try { return require(name); } catch (e) { /* keep looking */ }
  }
  try {
    const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return require(path.join(globalRoot, 'playwright'));
  } catch (e) {
    throw new Error('Playwright not found. Install it with:  npm i -D playwright');
  }
}

// Prefer a browser that is already on the machine over downloading one.
function findChromium() {
  const roots = [process.env.PLAYWRIGHT_BROWSERS_PATH, '/opt/pw-browsers', path.join(process.env.HOME || '', '.cache/ms-playwright')];
  for (const root of roots) {
    if (!root || !fs.existsSync(root)) continue;
    for (const dir of fs.readdirSync(root)) {
      if (!dir.startsWith('chromium')) continue;
      for (const rel of ['chrome-linux/chrome', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-win/chrome.exe']) {
        const exe = path.join(root, dir, rel);
        if (fs.existsSync(exe)) return exe;
      }
    }
  }
  return null;                 // let Playwright fall back to its own download
}

const OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });

const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:8137/bear/index.html';

async function launch() {
  const { chromium } = loadPlaywright();
  const exe = findChromium();
  return chromium.launch(exe ? { executablePath: exe } : {});
}

// A phone-shaped page with touch, which is what the game is built for.
async function phone(browser, opts) {
  const ctx = await browser.newContext(Object.assign({
    viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true
  }, opts || {}));
  return ctx.newPage();
}

module.exports = { launch, phone, OUT: OUT + path.sep, GAME_URL };
