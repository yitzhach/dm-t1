// Closing the game and opening it again should not cost you the afternoon.
//
// Two things are saved, and they are different: Save.data is what you keep
// forever (words, Rustle's honesty, which levels are done), and Run is the
// half-finished level. This suite is about the second one — it reloads the
// page for real, the way closing a tab or a home-screen app does.
const { launch, phone, OUT, GAME_URL } = require('./_lib');
const log = [];
const ok = (l, c) => log.push((c ? '  PASS  ' : '**FAIL** ') + l);

(async () => {
  const browser = await launch();
  const page = await phone(browser);
  const errs = [];
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 3).join('\n')));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errs.push('CONSOLE: ' + m.text()); });

  async function clearDialogue(max = 40) {
    for (let i = 0; i < max; i++) {
      if (!(await page.isVisible('#dlg'))) return;
      const n = await page.evaluate(() => document.querySelectorAll('#dlgChoices .btn').length);
      if (n > 0) await page.click('#dlgChoices .btn:first-child'); else await page.click('#btnNext');
      await page.waitForTimeout(90);
    }
  }
  // close the link and open it again
  async function reopen() {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(450);
  }
  const settle = () => page.waitForTimeout(4600);        // long enough for a quiet autosave

  await page.goto(GAME_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);
  ok('nothing to carry on with on a first visit', !(await page.isVisible('#resumeBox')));

  /* ---------- level 1, mid-level ---------- */
  await page.click('#btnStart'); await page.waitForTimeout(400);
  await clearDialogue();
  await page.evaluate(() => { G.bear.x = G.foxEnt.x + 40; G.bear.y = G.foxEnt.y + 10; });
  await page.waitForTimeout(200); await page.click('#btnAct'); await page.waitForTimeout(300);
  await clearDialogue();
  await page.evaluate(() => { G.res.wood = 12; }); await page.waitForTimeout(500);
  await page.evaluate(() => {
    G.bear.x = G.den.x + 120; G.bear.y = G.den.y - 120;
    G.build.open = true; G.build.sel = 'fire'; UI.renderSheet();
    for (let i = 0; i < 48 && !ghostOk(); i++) G.bear.a = i / 48 * Math.PI * 2;
    placeBuild(); G.build.open = false; UI.renderSheet();
  });
  await page.waitForTimeout(900);
  await page.evaluate(() => { foes().forEach(f => { f.flee = true; f.x = 60; f.y = 60; }); });
  await page.waitForTimeout(3000); await clearDialogue();
  await page.evaluate(() => { G.res.berry = 7; G.res.stone = 3; G.bear.x = G.den.x - 200; G.bear.y = G.den.y + 90; G.bear.hp = 71; });
  await settle();

  const snap = () => page.evaluate(() => ({
    step: Story.i, quest: G.quest.text, wood: G.res.wood, berry: G.res.berry, stone: G.res.stone,
    stock: G.stockBerries, hp: Math.round(G.bear.hp), ents: G.ents.length,
    fires: G.ents.filter(e => e.type === 'fire').length,
    at: [Math.round(G.bear.x), Math.round(G.bear.y)], chased: G.chased, time: +G.time.k.toFixed(3),
    denLinked: G.ents.includes(G.den), stockLinked: G.ents.includes(G.stock),
    foxLinked: G.ents.includes(G.foxEnt), cubsLinked: G.cubs.every(c => G.ents.includes(c)),
    cubs: G.cubs.length, paused: G.paused, hud: !document.getElementById('hud').classList.contains('hidden')
  }));
  const before = await snap();
  const kb = await page.evaluate(() => Math.round((localStorage.getItem('deepwood.run.v1') || '').length / 1024));
  log.push('  INFO  saved run: ' + kb + ' KB, ' + before.ents + ' things in the world');

  await reopen();
  ok('the title screen offers to carry on', await page.isVisible('#resumeBox'));
  const card = await page.evaluate(() => ({ what: $('resumeWhat').textContent, when: $('resumeWhen').textContent, start: $('btnStart').textContent }));
  ok('the offer names the level', /Level 1/.test(card.what));
  ok('the offer names the objective', card.when.includes(before.quest.replace(/[.!]$/, '')));
  ok('Start is relabelled so the two are not confused', /again/.test(card.start));
  await page.screenshot({ path: OUT + '50-carry-on.png' });

  await page.click('#btnContinue'); await page.waitForTimeout(900);
  const after = await snap();
  ok('same story beat (' + after.step + ')', after.step === before.step);
  ok('same objective', after.quest === before.quest);
  ok('resources kept', after.wood === before.wood && after.berry === before.berry && after.stone === before.stone);
  ok('stockpile kept (' + after.stock + ')', after.stock === before.stock);
  ok('health kept (' + after.hp + ')', after.hp === before.hp);
  ok('the campfire is still standing', after.fires === before.fires && after.fires > 0);
  ok('the whole world came back (' + after.ents + ')', after.ents === before.ents);
  ok('the bear is where you left her', String(after.at) === String(before.at));
  ok('time of day kept', Math.abs(after.time - before.time) < .02);
  ok('the raiders-chased tally kept', after.chased === before.chased);
  // JSON cannot carry object identity; these must be re-linked by id or the
  // den you patch is not the den the wolves are chewing
  ok('den, pile and fox re-linked into the world', after.denLinked && after.stockLinked && after.foxLinked);
  ok('both cubs re-linked', after.cubsLinked && after.cubs === 2);
  ok('it comes back running, not paused', !after.paused && after.hud);
  await page.screenshot({ path: OUT + '51-resumed.png' });

  /* ---------- a second time, so resuming does not break the saving ---------- */
  await page.evaluate(() => { G.res.berry = 20; G.bear.hp = G.bear.maxhp; G.bear.x = G.stock.x + 30; G.bear.y = G.stock.y; useStockpile(); });
  await settle();
  await reopen();
  await page.click('#btnContinue'); await page.waitForTimeout(800);
  const twice = await page.evaluate(() => ({ step: Story.i, stock: G.stockBerries }));
  ok('a second close-and-reopen also works (pile ' + twice.stock + ')', twice.stock === before.stock + 20);

  /* ---------- resuming while an animal is waiting to talk ---------- */
  // Beat 1 arms a conversation with a function, which JSON cannot store.
  // The beat has to re-arm it on the way back in, or TALK does nothing.
  await page.evaluate(() => { Run.clear(); });
  await page.evaluate(() => startLevel(1));
  await page.waitForTimeout(500); await clearDialogue();
  const atFox = await page.evaluate(() => Story.i);
  await page.evaluate(() => { G.bear.x = G.den.x + 40; G.bear.y = G.den.y + 40; });
  await settle();
  await reopen();
  await page.click('#btnContinue'); await page.waitForTimeout(800);
  ok('resumed on the beat that waits for Rustle (' + atFox + ')', await page.evaluate(() => Story.i) === atFox);
  ok('the waiting conversation was re-armed', await page.evaluate(() => typeof Story.pendingFox === 'function'));
  await page.evaluate(() => { G.bear.x = G.foxEnt.x + 40; G.bear.y = G.foxEnt.y + 10; });
  await page.waitForTimeout(250); await page.click('#btnAct'); await page.waitForTimeout(350);
  ok('TALK still opens Rustle after a reopen', await page.isVisible('#dlg'));
  await clearDialogue();
  ok('and finishing it advances the story', await page.evaluate(() => Story.i) === atFox + 1);

  /* ---------- level 2: neighbours and the river ---------- */
  await page.evaluate(() => { Run.clear(); Save.data.level = 2; Save.save(); });
  await page.evaluate(() => startLevel(2));
  await page.waitForTimeout(500); await clearDialogue();
  await page.evaluate(() => {
    G.res.fish = 4; G.res.wood = 9;
    G.bear.x = G.allies.badger.x + 120; G.bear.y = G.allies.badger.y;
  });
  await settle();
  const l2before = await page.evaluate(() => ({
    step: Story.i, allies: Object.keys(G.allies).length, water: G.water.length,
    vines: G.ents.filter(e => e.type === 'vine').length, fish: G.res.fish,
    turtle: G.ents.filter(e => e.type === 'turtle').length
  }));
  await reopen();
  await page.click('#btnContinue'); await page.waitForTimeout(900);
  const l2after = await page.evaluate(() => ({
    level: G.level, step: Story.i, allies: Object.keys(G.allies).length, water: G.water.length,
    vines: G.ents.filter(e => e.type === 'vine').length, fish: G.res.fish,
    turtle: G.ents.filter(e => e.type === 'turtle').length,
    alliesLinked: Object.values(G.allies).every(a => G.ents.includes(a)),
    label: document.querySelector('#questbox .qlabel').textContent
  }));
  ok('it comes back on level 2', l2after.level === 2 && /Level 2/.test(l2after.label));
  ok('the river is still there (' + l2after.water + ' stretches)', l2after.water === l2before.water);
  ok('the vines and the turtle survived', l2after.vines === l2before.vines && l2after.turtle === l2before.turtle);
  ok('all three neighbours re-linked into the world', l2after.allies === 3 && l2after.alliesLinked);
  ok('what you were carrying kept (' + l2after.fish + ' fish)', l2after.fish === l2before.fish);
  await page.evaluate(() => { G.bear.x = G.allies.badger.x + 40; G.bear.y = G.allies.badger.y; });
  await page.waitForTimeout(250); await page.click('#btnAct'); await page.waitForTimeout(350);
  ok('a neighbour can still be hired after a reopen', await page.isVisible('#dlg'));
  await clearDialogue();
  await page.screenshot({ path: OUT + '52-resumed-level2.png' });

  /* ---------- the run is a scratch copy, not your progress ---------- */
  await page.evaluate(() => { Story.i = 10; endLevel(); });
  await page.waitForTimeout(400);
  ok('finishing a level leaves nothing to carry on', await page.evaluate(() => !localStorage.getItem('deepwood.run.v1')));
  ok('the Word Bank and Rustle keep their own save', await page.evaluate(() => !!localStorage.getItem('deepwood.save.v1')));
  await reopen();
  ok('and the title screen stops offering it', !(await page.isVisible('#resumeBox')));
  await page.click('#btnStart'); await page.waitForTimeout(600);
  await page.evaluate(() => { G.res.wood = 5; });
  await settle();
  await page.evaluate(() => startLevel(G.level));
  await page.waitForTimeout(300);
  ok('starting a level over replaces the saved run', await page.evaluate(() => !localStorage.getItem('deepwood.run.v1')));

  /* ---------- a corrupt save must not brick the title screen ---------- */
  await page.evaluate(() => localStorage.setItem('deepwood.run.v1', '{"v":1,"level":1,"g":{"ents":"not a world"}}'));
  await reopen();
  const survived = await page.evaluate(() => { UI.renderPickers(); return { offered: !document.getElementById('resumeBox').classList.contains('hidden') }; });
  if (survived.offered) {
    await page.click('#btnContinue'); await page.waitForTimeout(600);
    ok('a corrupt run is discarded instead of breaking the game', await page.isVisible('#titleScreen') || await page.isVisible('#hud'));
  } else ok('a corrupt run is not offered', true);
  await page.evaluate(() => localStorage.setItem('deepwood.run.v1', 'not json at all'));
  await reopen();
  ok('unreadable save data does not break the title screen', await page.isVisible('#btnStart'));

  console.log(log.join('\n'));
  console.log('ERRORS: ' + (errs.length ? '\n' + errs.join('\n') : 'none'));
  console.log('FAILURES: ' + log.filter(l => l.startsWith('**FAIL**')).length);
  await browser.close();
})();
