const { launch, phone, OUT, GAME_URL } = require('./_lib');
(async () => {
  const browser = await launch();
  const page = await phone(browser);
  await page.goto(GAME_URL);
  await page.waitForTimeout(400);
  await page.evaluate(() => { Save.data.level = 2; Save.save(); });
  await page.reload(); await page.waitForTimeout(400);
  await page.click('#btnStart'); await page.waitForTimeout(300);
  for (let i = 0; i < 8 && await page.isVisible('#btnNext'); i++) { await page.click('#btnNext'); await page.waitForTimeout(90); }
  await page.evaluate(() => {   // a busy night: wolves, squirrels, fires, fences
    for (let i = 0; i < 6; i++) G.ents.push(makeEnt('wolf', G.den.x + rnd(300, -300), G.den.y - 260 + rnd(120), { fear: 0 }));
    for (let i = 0; i < 6; i++) G.ents.push(makeEnt('squirrel', G.den.x + rnd(300, -300), G.den.y + 240 + rnd(120), { fear: 0 }));
    for (let i = 0; i < 3; i++) G.ents.push(makeEnt('fire', G.den.x + rnd(200, -200), G.den.y + rnd(200, -200), { fuel: 40, frame: 0 }));
    for (let i = 0; i < 6; i++) G.ents.push(makeEnt('fence', G.den.x - 180 + i * 70, G.den.y - 200));
    G.time.k = G.time.target = 1;
  });
  async function measure(view, secs) {
    await page.evaluate(v => { G.view = v; QUALITY.detail = 1; QUALITY.dpr = 2; QUALITY.cool = 1e9; resize(); }, view);
    return await page.evaluate(async s => {
      const times = [];
      await new Promise(res => {
        let last = performance.now(), n = 0;
        const tick = t => { times.push(t - last); last = t; if (++n < s * 60) requestAnimationFrame(tick); else res(); };
        requestAnimationFrame(tick);
      });
      times.sort((a, b) => a - b);
      return { avg: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(2), p95: +times[Math.floor(times.length * .95)].toFixed(2), frames: times.length };
    }, secs);
  }
  console.log('map view      ', JSON.stringify(await measure('top', 3)));
  console.log('first person  ', JSON.stringify(await measure('fp', 3)));
  console.log('entities      ', await page.evaluate(() => G.ents.length));
  await browser.close();
})();
