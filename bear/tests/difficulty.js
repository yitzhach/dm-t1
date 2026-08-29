const { launch, phone, OUT, GAME_URL } = require('./_lib');
const log = []; const ok = (l, c) => log.push((c ? '  PASS  ' : '**FAIL** ') + l);
(async () => {
  const browser = await launch();
  const page = await phone(browser);
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(GAME_URL);
  await page.waitForTimeout(400);

  // choosing a difficulty on the title screen sticks
  const chips = await page.$$('#diffPick .pick');
  ok('three difficulties offered', chips.length === 3);
  await chips[0].click(); await page.waitForTimeout(120);
  ok('picking Cub Scout saves it', await page.evaluate(() => Save.data.diff === 'easy'));
  await page.click('#btnStart'); await page.waitForTimeout(600);
  for (let i = 0; i < 8 && await page.isVisible('#btnNext'); i++) { await page.click('#btnNext'); await page.waitForTimeout(100); }

  const sample = await page.evaluate(() => {
    const out = {};
    for (const key of ['easy', 'normal', 'hard']) {
      G.diffKey = key;
      G.ents = G.ents.filter(e => !DEF[e.type].foe);
      spawnWave('wolf', 4, 0, 30, 700);
      const w = foes()[0];
      out[key] = { spawned: foes().length, hp: w.hp, dmg: Math.round(DEF.wolf.dmg * D().dmg), speed: +(DEF.wolf.speed * D().speed).toFixed(0), yield: D().yield };
      G.ents = G.ents.filter(e => !DEF[e.type].foe);
    }
    return out;
  });
  log.push('  INFO  ' + JSON.stringify(sample));
  ok('hard sends more animals than easy (' + sample.easy.spawned + ' vs ' + sample.hard.spawned + ')', sample.hard.spawned > sample.easy.spawned);
  ok('hard animals have more health (' + sample.easy.hp + ' vs ' + sample.hard.hp + ')', sample.hard.hp > sample.easy.hp);
  ok('hard animals hit harder (' + sample.easy.dmg + ' vs ' + sample.hard.dmg + ')', sample.hard.dmg > sample.easy.dmg);
  ok('easy gives more per gather', sample.easy.yield > sample.hard.yield);

  const gathered = await page.evaluate(() => {
    const out = {};
    for (const key of ['easy', 'hard']) {
      G.diffKey = key; G.res.wood = 0;
      const l = G.ents.find(e => e.type === 'log');
      l.charges = 9;
      G.bear.x = l.x + 30; G.bear.y = l.y;
      startGather(l, 'gather'); G.bear.gatherT = 0; updateGather(0.02);
      out[key] = G.res.wood;
    }
    return out;
  });
  log.push('  INFO  wood per chop: ' + JSON.stringify(gathered));
  ok('a chop yields more on easy (' + gathered.easy + ' vs ' + gathered.hard + ')', gathered.easy > gathered.hard);

  console.log(log.join('\n'));
  console.log('ERRORS: ' + (errs.length ? errs.join(' | ') : 'none'));
  console.log('FAILURES: ' + log.filter(l => l.startsWith('**FAIL**')).length);
  await browser.close();
})();
