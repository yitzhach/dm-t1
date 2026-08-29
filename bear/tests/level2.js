const { launch, phone, OUT, GAME_URL } = require('./_lib');
const log = [];
const ok = (l, c) => log.push((c ? '  PASS  ' : '**FAIL** ') + l);

(async () => {
 let errs = [];
 try {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + ' | ' + (e.stack || '').split('\n')[1]));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errs.push('CONSOLE: ' + m.text()); });

  await page.goto(GAME_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);

  // --- pick level 2 from the title screen ---
  const picks = await page.$$('#levelPick .pick');
  ok('title screen offers both levels', picks.length === 2);
  await page.screenshot({ path: OUT + '40-title-pickers.png' });
  await picks[1].click();
  await page.waitForTimeout(150);
  await page.click('#btnStart');
  await page.waitForTimeout(700);
  ok('level 2 started', await page.evaluate(() => G.level === 2 && G.started));

  const step = () => page.evaluate(() => Story.i);
  async function clearDialogue(max = 40) {
    for (let i = 0; i < max; i++) {
      if (!(await page.isVisible('#dlg'))) return true;
      const n = await page.evaluate(() => document.querySelectorAll('#dlgChoices .btn').length);
      if (n > 0) await page.click('#dlgChoices .btn:first-child'); else await page.click('#btnNext');
      await page.waitForTimeout(110);
    }
    return !(await page.isVisible('#dlg'));
  }
  async function act() { await page.click('#btnAct'); await page.waitForTimeout(300); }
  async function waitStep(n, secs = 14) {
    for (let i = 0; i < secs * 5; i++) {
      await clearDialogue();
      if (await step() >= n) return true;
      await page.waitForTimeout(200);
    }
    return false;
  }
  async function waveOf(type, secs = 12) {
    for (let i = 0; i < secs * 5; i++) {
      const n = await page.evaluate(t => foes().filter(f => f.type === t).length, type);
      if (n > 0) return n;
      await clearDialogue();
      await page.waitForTimeout(200);
    }
    return 0;
  }
  async function rout() {
    await page.evaluate(() => { foes().forEach(f => { f.flee = true; f.stuckIn = 0; f.x = 60; f.y = 60; }); });
    await page.waitForTimeout(2600);
    await clearDialogue();
  }

  await clearDialogue();
  ok('intro done -> find the crow', await step() === 1);

  // --- world shape ---
  const world = await page.evaluate(() => ({
    rivers: G.water.length, falls: G.ents.filter(e => e.type === 'fall').length, ford: G.water.some(w => w.shallow),
    vines: G.ents.filter(e => e.type === 'vine').length,
    allies: Object.keys(G.allies), gator: G.ents.filter(e => e.type === 'gator').length,
    turtle: G.ents.filter(e => e.type === 'turtle').length
  }));
  log.push('  INFO  world: ' + JSON.stringify(world));
  ok('rivers, waterfall, ford, vines and river dwellers all present',
    world.rivers >= 4 && world.falls === 1 && world.ford && world.vines === 3 && world.gator === 1 && world.turtle === 1);
  ok('three neighbours to hire', world.allies.length === 3);

  // --- deep water stops a bear ---
  const blocked = await page.evaluate(async () => {
    G.bear.x = 1120; G.bear.y = 830; G.bear.a = 0;
    const before = G.bear.x;
    for (let i = 0; i < 60; i++) { G.bear.x += 6; collideWorld(G.bear, .016); }
    return { before, after: G.bear.x };
  });
  ok('the gorge is not walkable (' + Math.round(blocked.after) + ' < 1180)', blocked.after < 1180);

  // --- talk to Sooty ---
  await page.evaluate(() => { G.bear.x = G.allies.crow.x + 40; G.bear.y = G.allies.crow.y; });
  await page.waitForTimeout(200);
  await act();
  ok('the crow talks', await page.isVisible('#dlg'));
  await page.screenshot({ path: OUT + '41-crow.png' });
  await clearDialogue();
  ok('crow beat done -> cross the gorge', await step() === 2);

  // --- swing on a vine ---
  // You swing through the vine along the way you are facing, and doAct turns
  // the bear to face it as she grabs on. Standing her due west of the vine and
  // then pressing the button a frame later is not the same thing: she drifts a
  // little in between and lands north-east instead of across the gorge. Press
  // it in the same breath as placing her — still the button's own handler.
  const swung = await page.evaluate(() => {
    const v = G.ents.find(e => e.type === 'vine');
    G.bear.x = v.x - 40; G.bear.y = v.y; G.bear.a = 0;
    const t = actionTarget();
    const kind = t && t.kind, x0 = G.bear.x;
    const btn = document.getElementById('btnAct');
    btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
    return { kind, x0, vine: [Math.round(v.x), Math.round(v.y)] };
  });
  ok('a vine offers SWING (got ' + swung.kind + ')', swung.kind === 'swing');
  await page.waitForTimeout(1700);
  await clearDialogue();
  const after = await page.evaluate(() => ({
    x: G.bear.x, y: G.bear.y, swinging: !!G.bear.swing, z: G.bear.z,
    a: +G.bear.a.toFixed(3), kindNow: (actionTarget() || {}).kind,
    dlg: Dlg.open, near: G.ents.filter(e => !e.dead && dist(e.x, e.y, G.bear.x, G.bear.y) < 110).map(e => e.type)
  }));
  if (!(after.x - swung.x0 > 250)) log.push('  NOTE  swing detail: ' + JSON.stringify({ swung, after }));
  ok('swinging carries the bear across (' + Math.round(after.x - swung.x0) + ' units)', after.x - swung.x0 > 250 && !after.swinging);

  // --- build a bridge and walk over it ---
  const bridged = await page.evaluate(() => {
    G.res.wood = 20;
    G.bear.x = 1120; G.bear.y = 900; G.bear.a = 0;
    G.build.open = true; G.build.sel = 'bridge'; UI.renderSheet();
    const okNow = ghostOk();
    placeBuild();
    const b = G.ents.find(e => e.type === 'bridge');
    return { okNow, built: !!b, x: b && Math.round(b.x) };
  });
  ok('a bridge can be laid across the water', bridged.okNow && bridged.built);
  const crossed = await page.evaluate(() => {
    const b = G.ents.find(e => e.type === 'bridge');
    G.bear.x = b.x - 90; G.bear.y = b.y; G.bear.a = 0;
    for (let i = 0; i < 60; i++) { G.bear.x += 5; collideWorld(G.bear, .016); }
    return Math.round(G.bear.x);
  });
  ok('the bridge is walkable (' + crossed + ' > 1330)', crossed > 1330);
  await page.screenshot({ path: OUT + '42-bridge.png' });
  await page.waitForTimeout(600);
  ok('reaching the far bank advances the story', await step() === 3);

  // --- hire the neighbours ---
  const hires = await page.evaluate(() => { G.res.fish = 6; G.res.berry = 20; return true; });
  await page.evaluate(() => { G.bear.x = G.allies.badger.x + 40; G.bear.y = G.allies.badger.y; });
  await page.waitForTimeout(200);
  await act();
  const badgerOffer = await page.evaluate(() => document.querySelectorAll('#dlgChoices .btn').length);
  await clearDialogue();
  const pits = await page.evaluate(() => G.ents.filter(e => e.type === 'pit').length);
  ok('the badger digs two pits when paid (' + pits + ')', pits === 2);
  await page.evaluate(() => { G.bear.x = G.allies.beaver.x + 40; G.bear.y = G.allies.beaver.y; });
  await page.waitForTimeout(200);
  await act(); await clearDialogue();
  const bridges = await page.evaluate(() => G.ents.filter(e => e.type === 'bridge').length);
  ok('the beaver lays a bridge when paid (' + bridges + ' bridges now)', bridges === 2);

  // --- lift a fence, carry it, put it down ---
  const moved = await page.evaluate(() => {
    // actionTarget() is tiered: a wanderer within talking distance outranks
    // the fence we mean to lift. Send them home first so this measures
    // lifting and not who happened to stroll past.
    [G.foxEnt].concat(Object.values(G.allies)).forEach(e => { e.x = 120; e.y = 120; e.tx = 120; e.ty = 120; });
    G.res.wood = 30;
    G.bear.x = G.den.x + 150; G.bear.y = G.den.y - 150; G.bear.a = 0;
    G.build.open = true; G.build.sel = 'fence'; UI.renderSheet();
    for (let i = 0; i < 48 && !ghostOk(); i++) G.bear.a = i / 48 * Math.PI * 2;
    placeBuild();
    const f = G.ents.find(e => e.type === 'fence' && !e.dead);
    if (!f) return { why: 'the fence would not go down', ghost: ghostOk(), at: [Math.round(G.bear.x), Math.round(G.bear.y)] };
    const from = { x: Math.round(f.x), y: Math.round(f.y) };
    G.bear.x = f.x - 40; G.bear.y = f.y;
    const t = actionTarget();
    if (t && t.kind === 'lift') doAct();
    const carrying = !!G.carry;
    // when this fails it is almost always something else in reach, so say what
    const why = carrying ? null : { got: t && t.kind, on: t && t.e && t.e.type,
      near: G.ents.filter(e => !e.dead && dist(e.x, e.y, G.bear.x, G.bear.y) < 100).map(e => e.type + '@' + Math.round(dist(e.x, e.y, G.bear.x, G.bear.y))) };
    G.bear.x = G.den.x - 250; G.bear.y = G.den.y - 250;
    for (let i = 0; i < 48 && !ghostOk(); i++) G.bear.a = i / 48 * Math.PI * 2;
    placeBuild();
    const f2 = G.ents.find(e => e.type === 'fence' && !e.dead);
    return { from, carrying, why, to: f2 && { x: Math.round(f2.x), y: Math.round(f2.y) }, stillCarrying: !!G.carry };
  });
  log.push('  INFO  fence move: ' + JSON.stringify(moved));
  ok('a built fence can be lifted', moved.carrying);
  ok('and set down somewhere else', moved.to && dist2(moved.from, moved.to) > 100 && !moved.stillCarrying);
  function dist2(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  // --- salvage gives materials back ---
  const salv = await page.evaluate(() => {
    [G.foxEnt].concat(Object.values(G.allies)).forEach(e => { e.x = 120; e.y = 120; e.tx = 120; e.ty = 120; });
    G.res.wood = 0;
    const f = G.ents.find(e => e.type === 'fence' && !e.dead);
    G.bear.x = f.x - 40; G.bear.y = f.y;
    doAct();
    salvageCarried();
    return { wood: G.res.wood, carrying: !!G.carry };
  });
  ok('salvaging a fence returns wood (' + salv.wood + ')', salv.wood >= 2 && !salv.carrying);

  // --- fill the larder ---
  await page.evaluate(() => { G.res.berry = 12; G.bear.x = G.stock.x + 30; G.bear.y = G.stock.y; G.bear.hp = G.bear.maxhp; useStockpile(); });
  await page.waitForTimeout(500);
  await clearDialogue();
  ok('storing 12 food -> the wildcats', await step() === 4);

  // --- wildcats ---
  const cats = await waveOf('wildcat');
  ok('a wildcat pack arrives (' + cats + ')', cats >= 4);
  await page.screenshot({ path: OUT + '43-wildcats.png' });
  await rout();
  ok('pack turned -> dig in', await waitStep(5));

  // --- dig a pit by hand ---
  const dug = await page.evaluate(() => {
    G.bear.x = G.den.x + 200; G.bear.y = G.den.y - 300;
    G.build.open = true; G.build.sel = 'pit'; UI.renderSheet();
    for (let i = 0; i < 48 && !ghostOk(); i++) G.bear.a = i / 48 * Math.PI * 2;
    placeBuild();
    return { digging: G.bear.digT > 0 };
  });
  ok('placing a pit starts a dig', dug.digging);
  await page.screenshot({ path: OUT + '44-digging.png' });
  await page.waitForTimeout(3200);
  ok('the dig finishes and a pit appears', await page.evaluate(() => G.ents.some(e => e.type === 'pit' && !e.dead)));

  // --- a pit catches what walks, and not what flies ---
  const trap = await page.evaluate(() => {
    const pit = G.ents.find(e => e.type === 'pit' && e.uses > 0 && !e.dead);
    const cat = makeEnt('wildcat', pit.x - 25, pit.y, { fear: 0 });
    G.ents.push(cat);
    for (let i = 0; i < 90; i++) updateFoe(cat, .03);
    const r = { stuck: cat.stuckIn > 0 };
    cat.dead = true;
    return r;
  });
  ok('a walking animal falls into a pit', trap.stuck);
  const flyOver = await page.evaluate(() => {
    const pit = G.ents.find(e => e.type === 'pit' && e.uses > 0 && !e.dead);
    if (!pit) return { skipped: true };
    const v = makeEnt('vulture', pit.x - 40, pit.y, { fear: 0, z: 60 });
    G.ents.push(v);
    for (let i = 0; i < 40; i++) updateFoe(v, .03);
    const r = { stuck: v.stuckIn > 0 };
    v.dead = true;
    return r;
  });
  ok('but a bird flies straight over it', flyOver.skipped || !flyOver.stuck);

  // --- build the second defence to finish the objective, then the ostriches ---
  await page.evaluate(() => {
    G.res.wood = 30;
    G.bear.x = G.den.x + 260; G.bear.y = G.den.y - 180;
    G.build.open = true; G.build.sel = 'hedge'; UI.renderSheet();
    for (let i = 0; i < 48 && !ghostOk(); i++) G.bear.a = i / 48 * Math.PI * 2;
    placeBuild();
  });
  ok('a long hedge counts as a defence', await page.evaluate(() => G.ents.some(e => e.type === 'hedge' && !e.dead)));
  ok('-> the ostriches', await waitStep(6));
  const os = await waveOf('ostrich');
  ok('ostriches charge the pile (' + os + ')', os >= 2);
  await page.screenshot({ path: OUT + '45-ostrich.png' });
  await rout();

  // --- albatross ---
  ok('-> the albatross', await waitStep(7));
  const alb = await waveOf('albatross');
  ok('the albatross comes for the fish (' + alb + ')', alb >= 1);
  ok('it flies (z above the ground)', await page.evaluate(() => foes().some(f => f.fly && f.z > 20)));

  // --- a totem turns birds ---
  const totemTest = await page.evaluate(() => {
    const bird = foes().find(f => f.fly);
    if (!bird) return { skipped: true };
    G.ents.push(makeEnt('totem', bird.x + 80, bird.y));
    const before = bird.fear || 0;
    for (let i = 0; i < 60; i++) updateFoe(bird, .05);
    return { before: +before.toFixed(2), after: +bird.fear.toFixed(2), fleeing: !!bird.flee };
  });
  log.push('  INFO  totem vs bird: ' + JSON.stringify(totemTest));
  ok('a carved totem drives birds off', totemTest.fleeing);
  await rout();

  // --- vultures at dusk ---
  ok('-> vultures at dusk', await waitStep(8));
  const vult = await waveOf('vulture', 16);
  ok('vultures at dusk (' + vult + ')', vult >= 3);
  await page.screenshot({ path: OUT + '46-vultures.png' });
  await rout();

  // --- the fox's moment ---
  ok('-> the fox makes good', await waitStep(9));
  await page.waitForTimeout(700);
  await clearDialogue();
  ok('Rustle draws some of them away', await page.evaluate(() => !!G.lure));
  await page.waitForTimeout(1200);
  await rout();
  await rout();
  ok('-> dawn', await waitStep(10, 20));
  await page.waitForTimeout(2400);
  ok('level 2 complete screen', await page.isVisible('#endScreen'));
  await page.screenshot({ path: OUT + '47-level2-complete.png' });

  console.log(log.join('\n'));
  console.log('ERRORS: ' + (errs.length ? '\n' + errs.join('\n') : 'none'));
  console.log('FAILURES: ' + log.filter(l => l.startsWith('**FAIL**')).length);
  await browser.close();
 } catch (e) {
  console.log(log.join('\n'));
  console.log('THREW: ' + e.message.split('\n')[0]);
  console.log('ERRORS: ' + (errs.length ? errs.join('\n') : 'none'));
  process.exit(1);
 }
})();
