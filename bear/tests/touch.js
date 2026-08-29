const { launch, phone, OUT, GAME_URL } = require('./_lib');
const log = [];
const ok = (l, c) => log.push((c ? '  PASS  ' : '**FAIL** ') + l);

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  await page.goto(GAME_URL);
  await page.waitForTimeout(400);
  await page.click('#btnStart'); await page.waitForTimeout(400);
  for (let i = 0; i < 8 && await page.isVisible('#btnNext'); i++) { await page.click('#btnNext'); await page.waitForTimeout(110); }

  // --- thumbstick drives the bear north ---
  const box = await page.locator('#stick').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const before = await page.evaluate(() => ({ x: G.bear.x, y: G.bear.y }));
  await page.mouse.move(cx, cy); await page.mouse.down();
  await page.mouse.move(cx, cy - 50, { steps: 4 });
  await page.waitForTimeout(700);
  await page.mouse.up();
  const after = await page.evaluate(() => ({ x: G.bear.x, y: G.bear.y }));
  ok('thumbstick up walks the bear north (' + Math.round(before.y - after.y) + ' units)', after.y < before.y - 40);
  await page.waitForTimeout(200);
  ok('releasing the stick stops the bear', await page.evaluate(() => IN.mx === 0 && IN.my === 0));

  // --- hold ACT next to a log to gather wood ---
  await page.evaluate(() => {
    const logs = G.ents.filter(e => e.type === 'log'
      && dist(e.x, e.y, G.stock.x, G.stock.y) > 260 && dist(e.x, e.y, G.den.x, G.den.y) > 220);
    logs.sort((a, b) => nearestOther(b) - nearestOther(a));
    function nearestOther(e) {
      let m = 1e9;
      for (const o of G.ents) if (o !== e && DEF[o.type].harvest) m = Math.min(m, dist(o.x, o.y, e.x, e.y));
      return m;
    }
    const l = logs[0];
    G.bear.x = l.x + 34; G.bear.y = l.y; G.res.wood = 0;
  });
  await page.waitForTimeout(200);
  const lbl = await page.evaluate(() => document.getElementById('actLbl').textContent);
  ok('the ACT button renames itself to CHOP at a log (got "' + lbl + '")', lbl === 'CHOP');
  const ab = await page.locator('#btnAct').boundingBox();
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2);
  await page.mouse.down(); await page.waitForTimeout(2600); await page.mouse.up();
  const wood = await page.evaluate(() => G.res.wood);
  ok('holding CHOP gathers wood repeatedly (got ' + wood + ')', wood >= 6);

  // --- fishing in the shallows ---
  await page.evaluate(() => { const w = G.water[0]; G.bear.x = 900; G.bear.y = w.y1 + 30; G.res.fish = 0; });
  await page.waitForTimeout(200);
  const diag = await page.evaluate(() => { const t = actionTarget(); return { bear: [Math.round(G.bear.x), Math.round(G.bear.y)], t: t && { k: t.kind, ty: t.e.type }, gt: !!G.bear.gatherTarget }; });
  log.push('  INFO  at the water: ' + JSON.stringify(diag));
  const flbl = await page.evaluate(() => document.getElementById('actLbl').textContent);
  ok('the ACT button offers FISH at the water (got "' + flbl + '")', flbl === 'FISH');
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2);
  await page.mouse.down(); await page.waitForTimeout(9000); await page.mouse.up();
  const fish = await page.evaluate(() => G.res.fish);
  ok('fishing lands fish over time (got ' + fish + ')', fish >= 1);
  await page.screenshot({ path: OUT + '20-fishing.png' });

  // --- camera toggle and first-person look ---
  await page.click('#btnView'); await page.waitForTimeout(300);
  ok('VIEW button switches to first person', await page.evaluate(() => G.view === 'fp'));
  const a0 = await page.evaluate(() => G.bear.a);
  log.push('  INFO  before look: ' + JSON.stringify(await page.evaluate(() => ({
    view: G.view, paused: G.paused, lookId: IN.lookId, stickId: IN.stickId, acting: IN.acting,
    elAt: (document.elementFromPoint(300, 400) || {}).id || (document.elementFromPoint(300, 400) || {}).tagName
  }))));
  await page.mouse.move(300, 400); await page.mouse.down();
  await page.mouse.move(140, 400, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(200);
  const a1 = await page.evaluate(() => G.bear.a);
  log.push('  INFO  after look: ' + JSON.stringify(await page.evaluate(() => ({ look: IN.look, lookId: IN.lookId, a: +G.bear.a.toFixed(2) }))));
  ok('dragging the right half turns the bear (' + (a1 - a0).toFixed(2) + ' rad)', Math.abs(a1 - a0) > 0.3);

  // step into open ground first: sliding along a riverbank is not a movement bug
  await page.evaluate(() => {
    G.bear.x = G.den.x - 40; G.bear.y = G.den.y - 380; G.bear.a = Math.PI / 2;
  });
  await page.waitForTimeout(200);
  const p0 = await page.evaluate(() => ({ x: G.bear.x, y: G.bear.y, a: G.bear.a }));
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx, cy - 50, { steps: 4 });
  await page.waitForTimeout(700); await page.mouse.up();
  const p1 = await page.evaluate(() => ({ x: G.bear.x, y: G.bear.y }));
  const moved = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const along = Math.cos(p0.a) * (p1.x - p0.x) + Math.sin(p0.a) * (p1.y - p0.y);
  ok('stick up walks forward along the facing (moved ' + Math.round(moved) + ', forward ' + Math.round(along) + ')', moved > 40 && along > moved * 0.8);
  await page.screenshot({ path: OUT + '21-fp-after-look.png' });

  // --- pause menu and word bank ---
  await page.click('#btnMenu'); await page.waitForTimeout(250);
  ok('menu pauses the game', await page.evaluate(() => G.paused === true));
  await page.screenshot({ path: OUT + '22-menu.png' });
  await page.click('#btnWords'); await page.waitForTimeout(250);
  await page.screenshot({ path: OUT + '23-wordbank.png' });
  await page.click('#btnWordsClose'); await page.click('#btnResume'); await page.waitForTimeout(200);
  ok('resume unpauses', await page.evaluate(() => G.paused === false));

  // --- other screen shapes ---
  await page.setViewportSize({ width: 852, height: 393 });
  await page.waitForTimeout(700);
  await page.click('#btnView'); await page.waitForTimeout(300);   // back to the map
  await page.screenshot({ path: OUT + '24-landscape-top.png' });
  await page.click('#btnView'); await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '25-landscape-fp.png' });
  await page.setViewportSize({ width: 375, height: 667 });
  await page.waitForTimeout(700);
  await page.click('#btnView'); await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '26-small-phone.png' });
  const overlap = await page.evaluate(() => {
    const q = document.getElementById('questbox').getBoundingClientRect();
    const r = document.getElementById('resbar').getBoundingClientRect();
    const t = document.getElementById('topbar').getBoundingClientRect();
    const v = document.getElementById('btnView').getBoundingClientRect();
    const hit = (a, b) => !(a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top);
    return { questVsRes: hit(q, r), resVsTop: hit(r, t), topVsView: hit(t, v), resVsView: hit(r, v) };
  });
  ok('no HUD overlap on a small phone: ' + JSON.stringify(overlap), !Object.values(overlap).some(Boolean));

  console.log(log.join('\n'));
  console.log('ERRORS: ' + (errs.length ? errs.join('\n') : 'none'));
  console.log('FAILURES: ' + log.filter(l => l.startsWith('**FAIL**')).length);
  await browser.close();
})();
