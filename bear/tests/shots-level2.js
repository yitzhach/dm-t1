const { launch, phone, OUT, GAME_URL } = require('./_lib');
(async () => {
  const browser = await launch();
  const page = await phone(browser);
  page.on('pageerror', e => console.log('PAGEERROR', e.message));
  await page.goto(GAME_URL);
  await page.waitForTimeout(400);
  await page.evaluate(() => { Save.data.level = 2; Save.data.diff = 'normal'; Save.save(); });
  await page.reload(); await page.waitForTimeout(400);
  await page.click('#btnStart'); await page.waitForTimeout(500);
  for (let i = 0; i < 8 && await page.isVisible('#btnNext'); i++) { await page.click('#btnNext'); await page.waitForTimeout(100); }

  // stage the gorge: bridge, hedge, totem, pits, wildcats and a vulture
  await page.evaluate(() => {
    G.res = { wood: 16, stone: 9, berry: 6, fish: 4 };
    G.story.flags.slingUnlocked = true;
    G.ents.push(makeEnt('bridge', 1255, 900, { a: 0, len: 109 }));
    G.ents.push(makeEnt('hedge', G.den.x + 250, G.den.y - 190, { a: Math.PI / 2 }));
    G.ents.push(makeEnt('totem', G.den.x + 120, G.den.y - 250));
    G.ents.push(makeEnt('pit', G.den.x + 210, G.den.y - 330, { uses: 2 }));
    G.ents.push(makeEnt('fire', G.den.x + 60, G.den.y - 120, { fuel: 34, frame: 0 }));
    for (let i = 0; i < 3; i++) G.ents.push(makeEnt('wildcat', G.den.x + 330 + i * 70, G.den.y - 420 + i * 60, { fear: 0, a: Math.PI * .75 }));
    G.ents.push(makeEnt('vulture', G.den.x + 180, G.den.y - 460, { fear: 0, z: 90, a: Math.PI / 2 }));
    G.bear.x = G.den.x + 90; G.bear.y = G.den.y - 250; G.bear.a = -Math.PI / 3;
    G.quest.text = 'Turn back the wildcats.';
    G.quest.hint = 'Hedges and pits stop what walks. The totem is for what flies.';
    G.quest.marker = G.den;
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: OUT + 'l2-map.png' });

  // first person at the waterfall
  await page.evaluate(() => {
    G.view = 'fp';
    G.bear.x = 1150; G.bear.y = 760; G.bear.a = -Math.PI / 2.05;
    G.quest.text = 'The falls at the head of the gorge.';
    G.quest.hint = 'Fish the pool, or pay Maple to bridge the narrows.';
    G.quest.marker = G.allies.beaver;
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: OUT + 'l2-falls-fp.png' });

  // first person crossing the bridge
  await page.evaluate(() => {
    G.bear.x = 1140; G.bear.y = 900; G.bear.a = 0;
    G.quest.text = 'Cross to the far bank.';
    G.quest.hint = 'Bridge it, swing a vine, or wade the ford.';
  });
  await page.waitForTimeout(900);
  await page.screenshot({ path: OUT + 'l2-bridge-fp.png' });
  await browser.close();
})();
