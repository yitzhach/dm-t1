const { launch, phone, OUT, GAME_URL } = require('./_lib');
const log = [];

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 3).join('\n')));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errs.push('CONSOLE: ' + m.text()); });

  await page.goto(GAME_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);
  await page.click('#btnStart');
  await page.waitForTimeout(500);

  const step = () => page.evaluate(() => Story.i);
  const state = () => page.evaluate(() => ({ i: Story.i, quest: G.quest.text, foes: foesLeft(), stock: G.stockBerries, wood: G.res.wood, paused: G.paused }));
  async function clearDialogue(max = 40) {
    for (let i = 0; i < max; i++) {
      if (!(await page.isVisible('#dlg'))) return true;
      const nChoices = await page.evaluate(() => document.querySelectorAll('#dlgChoices .btn').length);
      if (nChoices > 0) await page.click('#dlgChoices .btn:first-child');
      else await page.click('#btnNext');
      await page.waitForTimeout(120);
    }
    return !(await page.isVisible('#dlg'));
  }
  async function check(label, cond) {
    const ok = await cond();
    log.push((ok ? '  PASS  ' : '**FAIL** ') + label);
    return ok;
  }
  // aim the build ghost at open ground, then place
  async function build(kind) {
    await page.keyboard.press('b');
    await page.waitForTimeout(200);
    if (!(await page.isVisible('#sheet'))) {
      const st = await page.evaluate(() => ({ paused: G.paused, dlg: Dlg.open, open: G.build.open, step: Story.i, dlgVis: !document.getElementById('dlg').classList.contains('hidden') }));
      log.push('  NOTE  build sheet did not open by keyboard: ' + JSON.stringify(st));
      await page.evaluate(() => { G.build.open = true; UI.renderSheet(); });
    }
    await page.evaluate(k => { G.build.sel = k; UI.renderSheet(); }, kind);
    const aimed = await page.evaluate(() => {
      for (let i = 0; i < 48; i++) { G.bear.a = i / 48 * Math.PI * 2; if (ghostOk()) return true; }
      return false;
    });
    if (!aimed) { log.push('**FAIL** could not aim ghost for ' + kind); return; }
    if (!(await page.isVisible('#btnPlace'))) { log.push('**FAIL** place button hidden for ' + kind); return; }
    await page.click('#btnPlace');
    await page.waitForTimeout(250);
    if (await page.isVisible('#sheet')) { await page.click('#btnSheetClose'); await page.waitForTimeout(150); }
  }

  // ---- beat 0: intro ----
  await clearDialogue();
  await check('intro dialogue closes and step 1 starts', async () => await step() === 1);

  // ---- beat 1: meet the fox ----
  await page.evaluate(() => { G.bear.x = G.foxEnt.x + 40; G.bear.y = G.foxEnt.y + 10; });
  await page.waitForTimeout(200);
  await page.click('#btnAct');
  await page.waitForTimeout(300);
  await check('fox conversation opens', async () => await page.isVisible('#dlg'));
  await page.screenshot({ path: OUT + '10-fox-dialogue.png' });
  // tap a vocabulary word before answering
  const hasWord = await page.evaluate(() => !!document.querySelector('#dlgText .w'));
  if (hasWord) {
    await page.click('#dlgText .w');
    await page.waitForTimeout(300);
    await page.screenshot({ path: OUT + '11-word-card.png' });
    await check('word card opens and saves the word', async () => await page.isVisible('#wordCard'));
    await page.click('#btnWcClose');
    await page.waitForTimeout(150);
  }
  await clearDialogue();
  await check('fox beat done -> step 2 (gather wood)', async () => await step() === 2);

  // ---- beat 2: wood ----
  await page.evaluate(() => { G.res.wood = 8; });
  await page.waitForTimeout(400);
  await check('8 wood advances to the campfire beat', async () => await step() === 3);

  // ---- beat 3: campfire ----
  await page.evaluate(() => { G.bear.x = G.den.x + 120; G.bear.y = G.den.y - 120; G.res.wood = 12; });
  await page.keyboard.press('b'); await page.waitForTimeout(250);
  await page.screenshot({ path: OUT + '12-build-sheet.png' });
  await page.keyboard.press('b'); await page.waitForTimeout(150);
  await build('fire');
  await page.waitForTimeout(400);
  await check('campfire exists near the den', async () => await page.evaluate(() => G.ents.some(e => e.type === 'fire' && dist(e.x, e.y, G.den.x, G.den.y) < 340)));
  await clearDialogue();
  await check('campfire beat done -> squirrel raid', async () => await step() === 4);

  // ---- beat 4: squirrels ----
  await page.waitForTimeout(400);
  await check('five squirrels spawned', async () => await page.evaluate(() => foes().filter(f => f.type === 'squirrel').length) === 5);
  await page.screenshot({ path: OUT + '13-squirrel-raid.png' });
  await page.evaluate(() => { G.bear.x = G.stock.x; G.bear.y = G.stock.y; foes().forEach(f => { f.x = G.bear.x + 60; f.y = G.bear.y; }); });
  await page.waitForTimeout(300);
  await page.keyboard.press('r');            // a real roar should rout them
  await page.waitForTimeout(600);
  await check('roar sends squirrels fleeing', async () => await page.evaluate(() => foes().every(f => f.flee)));
  await page.evaluate(() => { foes().forEach(f => { f.x = 60; f.y = 60; }); });
  await page.waitForTimeout(2500);
  await clearDialogue();
  await check('raid over -> stockpile beat', async () => await step() === 5);

  // ---- beat 5: provisions ----
  await page.evaluate(() => { G.res.berry = 10; G.bear.x = G.stock.x + 30; G.bear.y = G.stock.y; G.bear.hp = G.bear.maxhp; });
  await page.click('#btnAct');
  await page.waitForTimeout(500);
  await check('storing food advances to the sling beat', async () => await step() === 6);

  // ---- beat 6: the sling ----
  await page.evaluate(() => { G.res.stone = 6; });
  await page.waitForTimeout(400);
  await clearDialogue();
  await check('sling unlocked', async () => await page.evaluate(() => !!G.story.flags.slingUnlocked));
  await check('sling beat done -> fox tip + fences', async () => await step() === 7);

  // ---- beat 7: the tip and the fences ----
  await page.screenshot({ path: OUT + '14-fox-tip.png' });
  await clearDialogue();
  const tip = await page.evaluate(() => ({ tip: G.fox.tipDir, real: G.fox.trueDir, true_: G.fox.tipWasTrue, honesty: G.fox.honesty }));
  log.push('  INFO  fox tip: ' + JSON.stringify(tip));
  await page.evaluate(() => { G.res.wood = 20; G.bear.x = G.den.x - 150; G.bear.y = G.den.y - 150; });
  await build('fence');
  await page.evaluate(() => { G.bear.x = G.den.x - 210; G.bear.y = G.den.y - 60; });
  await build('fence');
  await page.waitForTimeout(500);
  await check('two fences built -> wolves at dusk', async () => await step() === 8);

  // ---- beat 8: wolves ----
  await page.waitForTimeout(3400);
  await check('three wolves arrived', async () => await page.evaluate(() => foes().filter(f => f.type === 'wolf').length) === 3);
  await page.screenshot({ path: OUT + '15-wolves.png' });
  await page.evaluate(() => { foes().forEach(f => { f.hp = 1; damageFoe(f, 5, G.den.x, G.den.y, 2); f.x = 80; f.y = 80; }); });
  await page.waitForTimeout(3000);
  await clearDialogue();
  await check('wolves gone -> the fox owns up', async () => await step() >= 9);
  await page.waitForTimeout(300);
  await clearDialogue();
  const hon = await page.evaluate(() => G.fox.honesty);
  log.push('  INFO  fox honesty after the confession: ' + hon);
  await check('honesty moved after the truth beat', async () => hon !== tip.honesty);
  await check('-> the prowler', async () => await step() === 10);

  // ---- beat 10: the mountain lion ----
  await page.waitForTimeout(3600);
  await check('mountain lion prowling', async () => await page.evaluate(() => foes().filter(f => f.type === 'lion').length) === 1);
  await page.screenshot({ path: OUT + '16-lion-night.png' });
  // a big fire should turn it; check the fear rule directly
  const fearRule = await page.evaluate(() => {
    const l = foes().find(f => f.type === 'lion'), f = G.ents.find(e => e.type === 'fire');
    if (!l || !f) return 'missing';
    f.fuel = 44; l.x = f.x + 60; l.y = f.y;
    const before = l.fear || 0;
    for (let i = 0; i < 50; i++) updateFoe(l, 0.05);
    return { before, after: l.fear, fleeing: !!l.flee };
  });
  log.push('  INFO  lion vs big fire: ' + JSON.stringify(fearRule));
  await check('a big blaze scares the lion off', async () => fearRule.fleeing === true);
  await page.evaluate(() => { foes().forEach(f => { f.flee = true; f.x = 60; f.y = 60; }); });
  await page.waitForTimeout(3200);
  await clearDialogue();
  await check('-> dawn', async () => await step() >= 11);
  await page.waitForTimeout(2200);
  await check('level complete screen shows', async () => await page.isVisible('#endScreen'));
  await page.screenshot({ path: OUT + '17-level-complete.png' });

  console.log(log.join('\n'));
  console.log('\nFINAL STATE: ' + JSON.stringify(await state()));
  console.log('ERRORS: ' + (errs.length ? '\n' + errs.join('\n') : 'none'));
  console.log('FAILURES: ' + log.filter(l => l.startsWith('**FAIL**')).length);
  await browser.close();
})();
