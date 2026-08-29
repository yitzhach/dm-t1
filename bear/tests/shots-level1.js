const { launch, phone, OUT, GAME_URL } = require('./_lib');
(async () => {
  const browser = await launch();
  const page = await phone(browser);
  await page.goto(GAME_URL);
  await page.waitForTimeout(400); await page.click('#btnStart'); await page.waitForTimeout(300);
  for (let i = 0; i < 8 && await page.isVisible('#btnNext'); i++) { await page.click('#btnNext'); await page.waitForTimeout(90); }
  // stage a defended camp at dusk with wolves closing in
  await page.evaluate(() => {
    G.res = { wood: 14, stone: 7, berry: 3, fish: 2 };
    G.story.flags.slingUnlocked = true;
    G.time.k = G.time.target = 0.55;
    const d = G.den;
    G.ents.push(makeEnt('fire', d.x + 110, d.y - 130, { fuel: 40, frame: 0 }));
    G.ents.push(makeEnt('fence', d.x - 60, d.y - 210));
    G.ents.push(makeEnt('fence', d.x + 6, d.y - 214));
    G.ents.push(makeEnt('fence', d.x + 72, d.y - 208));
    G.ents.push(makeEnt('cairn', d.x - 130, d.y - 90, { stones: 8, fill: 0 }));
    for (let i = 0; i < 3; i++) G.ents.push(makeEnt('wolf', d.x - 120 + i * 130, d.y - 400, { fear: 0, flee: false, a: Math.PI / 2 }));
    G.bear.x = d.x + 20; G.bear.y = d.y - 150; G.bear.a = -Math.PI / 2;
    G.quest.text = 'Keep the wolves off the cubs.';
    G.quest.hint = 'Fire keeps them back. Swat, sling, and let the fences do their work.';
    G.quest.marker = G.den;
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: OUT + 'hero-map.png' });
  await page.click('#btnView'); await page.waitForTimeout(1500);
  await page.evaluate(() => { G.bear.a = -Math.PI / 2; });
  await page.waitForTimeout(600);
  await page.screenshot({ path: OUT + 'hero-fp.png' });
  await browser.close();
})();
