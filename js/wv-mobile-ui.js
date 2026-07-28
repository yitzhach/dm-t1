// wv-mobile-ui.js — the mobile shell (MOBILE_PLAN.md stages 4–5): plain DOM, no React,
// no support.js.
//
// Stage 4 gave this file the stage renderer and the gesture state machine. Stage 5 adds the
// chrome that sits on top of it: the left drawer, the bottom bar and its sheets, the chip
// row + slider, the persistent undo/redo pair, the pro tools (calibrate, measure, image
// adjustments, light rig, layers, share, backup, export) and the warp loupe.
//
// Everything geometric still comes from Core: wvScene (model/mutators/snap), wvStage (style
// objects + hitTest), wvExport (framedBitmap + the one export path). This file owns only the
// store, the DOM writer, the gesture machine and the chrome.
// Load after wv-config.js, wv-render-helpers.js, wv-scene.js, wv-stage.js, wv-export.js,
// wv-blobstore.js.

(function () {
  var cl = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  // React's unitless set, trimmed to what the Core style objects actually emit.
  var UNITLESS = { zIndex: 1, opacity: 1, flexGrow: 1, flexShrink: 1, order: 1, lineHeight: 1, fontWeight: 1 };
  var MONO = "'IBM Plex Mono',monospace";
  var INK = '#EDEAE3', INK2 = '#B8B2A6', INK3 = '#877F72';
  var PANEL = 'rgba(18,16,14,.82)', HAIR = '1px solid rgba(255,255,255,.08)';
  var BLUR = 'blur(20px)';

  function applyStyle(el, o) {
    for (var k in o) {
      var v = o[k];
      if (v == null || v === false) { el.style[k] = ''; continue; }
      if (typeof v === 'number' && !UNITLESS[k] && v !== 0) v = v + 'px';
      el.style[k] = v;
    }
  }
  function resetStyle(el, o) { el.style.cssText = ''; applyStyle(el, o); }
  function elem(tag, style, parent) {
    var e = document.createElement(tag);
    if (style) applyStyle(e, style);
    if (parent) parent.appendChild(e);
    return e;
  }
  function svgEl(tag, parent) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (parent) parent.appendChild(e);
    return e;
  }
  function show(el, on) { el.style.display = on ? '' : 'none'; }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  // ---- store -----------------------------------------------------------------

  var S = {
    scene: null, sel: null, warp: false, stageW: 0, stageH: 0, dims: {}, fullDims: {}, frameCache: {},
    mode: 'advanced', guides: [], drag: null, pointers: {},
    hist: [], histIdx: -1, restoring: false,
    blobKey: {},          // runtime src -> 'idb:<hash>' (only for uploads made here)
    calib: null,          // { pts: [{x,y}] } while calibrating
    view: { z: 1, x: 0, y: 0 },   // phase 3: view-only zoom/pan, never part of the scene
    measuring: false, measures: [], measDraft: null,
    dragLite: false,      // §6.4 — filters dropped on the dragged piece only
    ui: {
      sheet: null, drawer: false, dim: false,
      exportPreset: 'web', exportFormat: 'png', exportCaption: false, exportCropX: 0.5,
      annotate: false, imgScope: 'scene', lightTarget: 'scene',
      drawerSection: 'art',   // library strip: which accordion section is open (one at a time)
      // two-row tab bar (chrome phase 2): which row-1 group is open, which row-2 tab owns
      // the panel, whether a stage tap has retracted them, and what to restore on the way back
      nav: { group: null, tab: null, hidden: false, scroll: 0 },
      panelSig: null, stageShift: 0,
    },
  };
  var stage, stageInner, wallImg, wallAdjTint, bgTint, bgLift, ambLight, ambVig, adjSceneTint, allTint, allLift,
    guideLayer, measLayer, calibLayer, emptyNote;
  var hud, hudLabel, hudWarp, hudReset, scrim, drawer, drawerTab, drawerPanel, undoWrap,
    undoBtn, redoBtn, loupe, loupeInner, toast, fileInput, chromeEls = [];
  var navWrap, navPanel, navRow2, navRow1, navRow1Btns = {}, navRow2Btns = {};
  var nodes = {};        // pieceId -> node bundle
  var sheets = {};       // name -> sheet object
  var syncFns = [];      // per-open-sheet value updaters
  var rafPending = false, commitTimer = null, toastTimer = null, fileCb = null, uid = 0;

  function selPiece() { return S.sel ? wvScene.pieceById(S.scene, S.sel) : null; }
  function ppi() { return wvScene.ppi(S.scene, S.stageW || 800); }
  function wallW() { return wvScene.wallWIn(S.scene); }
  function wallH() { return wvScene.wallHIn(S.scene, S.dims); }
  function proOn() { return S.mode === 'pro' && WV.features.proMode !== false; }
  function accent() { return (WV.brand && WV.brand.accentColor) || '#A34A24'; }

  function scheduleRender() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(function () { rafPending = false; render(); });
  }
  function setScene(next) { if (next && next !== S.scene) { S.scene = next; scheduleRender(); scheduleCommit(); } }
  function scheduleCommit() {
    clearTimeout(commitTimer);
    commitTimer = setTimeout(commit, 350);
  }
  function commit() {
    pushHist();
    autosave();
  }

  // ---- history (stage 5; Core mutators are immutable so a snapshot stack is enough) ------

  function pushHist() {
    if (S.restoring) return;
    var snap = wvScene.snapshot(S.scene);
    var sig = JSON.stringify(snap);
    if (S.histIdx >= 0 && S.hist[S.histIdx].sig === sig) return;
    S.hist = S.hist.slice(0, S.histIdx + 1);
    S.hist.push({ snap: snap, sig: sig });
    if (S.hist.length > 60) S.hist.shift();
    S.histIdx = S.hist.length - 1;
    renderChrome();
  }
  function applySnapshot(entry) {
    S.restoring = true;
    var snap = JSON.parse(entry.sig);
    S.scene = Object.assign({}, S.scene, snap);
    if (S.sel && !wvScene.pieceById(S.scene, S.sel)) { S.sel = null; S.warp = false; }
    S.frameCache = {};
    preloadScene(S.scene);
    scheduleRender();
    autosave();
    setTimeout(function () { S.restoring = false; }, 0);
  }
  function undo() { if (S.histIdx > 0) { S.histIdx--; applySnapshot(S.hist[S.histIdx]); renderChrome(); } }
  function redo() { if (S.histIdx < S.hist.length - 1) { S.histIdx++; applySnapshot(S.hist[S.histIdx]); renderChrome(); } }

  // ---- session (aw_session) + blob keys --------------------------------------

  // Walk every image src in a scene through fn. Uploads made on mobile are stored as
  // "idb:<hash>" (§6.3); srcs this shell did not create (built-ins, desktop-written data
  // URLs) pass through untouched, so a desktop session still opens here unchanged.
  function mapSceneSrcs(scene, fn) {
    var out = Object.assign({}, scene);
    if (out.wall && out.wall.src) out.wall = Object.assign({}, out.wall, { src: fn(out.wall.src) });
    out.pieces = (out.pieces || []).map(function (p) { return p.src ? Object.assign({}, p, { src: fn(p.src) }) : p; });
    ['artLib', 'wallLib', 'objLib'].forEach(function (k) {
      out[k] = (out[k] || []).map(function (e) { return e.src ? Object.assign({}, e, { src: fn(e.src) }) : e; });
    });
    return out;
  }
  function toStored(scene) { return mapSceneSrcs(scene, function (src) { return S.blobKey[src] || src; }); }
  // Resolve any idb: keys back to object URLs before the scene is rendered.
  function fromStored(scene) {
    var keys = [];
    mapSceneSrcs(scene, function (src) { if (wvBlobs.isKey(src) && keys.indexOf(src) === -1) keys.push(src); return src; });
    if (!keys.length) return Promise.resolve(scene);
    return Promise.all(keys.map(function (k) { return wvBlobs.url(k); })).then(function (urls) {
      var map = {};
      keys.forEach(function (k, i) { if (urls[i]) { map[k] = urls[i]; S.blobKey[urls[i]] = k; } });
      return mapSceneSrcs(scene, function (src) { return map[src] || src; });
    });
  }
  function autosave() {
    try {
      var payload = wvScene.serialize(Object.assign({}, toStored(S.scene), { sel: S.sel, cropId: null }), { mode: S.mode });
      localStorage.setItem('aw_session', JSON.stringify(payload));
    } catch (e) {
      flashToast('Could not save this session in the browser.');
    }
  }

  function loadDims(src, cb) {
    if (!src || S.dims[src]) { cb && cb(S.dims[src]); return; }
    var img = new Image();
    img.onload = function () {
      S.dims[src] = { iw: img.naturalWidth, ih: img.naturalHeight, img: img };
      scheduleRender();
      cb && cb(S.dims[src]);
    };
    img.src = src;
  }
  function preloadScene(scene) {
    var srcs = {};
    (scene.pieces || []).forEach(function (p) { if (p.src) srcs[p.src] = 1; });
    (scene.artLib || []).forEach(function (a) { if (a.src) srcs[a.src] = 1; });
    (scene.wallLib || []).forEach(function (w) { if (w.src) srcs[w.src] = 1; });
    (scene.objLib || []).forEach(function (o) { if (o.src) srcs[o.src] = 1; });
    if (scene.wall && scene.wall.src) srcs[scene.wall.src] = 1;
    Object.keys(srcs).forEach(function (s) { loadDims(s); });
  }

  // ---- DOM scaffold ----------------------------------------------------------

  function buildStage(host) {
    stage = elem('div', {
      position: 'relative', overflow: 'hidden', background: '#D8D3C8', userSelect: 'none',
      WebkitUserSelect: 'none', WebkitTouchCallout: 'none', touchAction: 'none',
      boxShadow: '0 16px 44px rgba(0,0,0,.45)', transition: 'transform 220ms cubic-bezier(.32,.72,0,1)',
    }, host);
    stage.setAttribute('data-aw-stage', '1');
    // Everything that belongs to the wall lives in stageInner, which carries the view
    // transform (phase 3). The stage box itself stays put, so the chrome never zooms.
    stageInner = elem('div', { position: 'absolute', inset: 0, transformOrigin: '0 0' }, stage);
    wallImg = elem('img', { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', userSelect: 'none', pointerEvents: 'none' }, stageInner);
    wallImg.draggable = false;
    wallImg.alt = 'Wall';
    wallAdjTint = elem('div', {}, stageInner);
    bgTint = elem('div', {}, stageInner);
    bgLift = elem('div', {}, stageInner);
    ambLight = elem('div', {}, stageInner);
    ambVig = elem('div', {}, stageInner);
    adjSceneTint = elem('div', {}, stageInner);
    allTint = elem('div', {}, stageInner);
    allLift = elem('div', {}, stageInner);
    guideLayer = elem('div', { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 15 }, stageInner);
    measLayer = elem('div', { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 44 }, stageInner);
    calibLayer = elem('div', { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 45 }, stageInner);
    emptyNote = elem('div', {
      position: 'absolute', left: '50%', top: '45%', transform: 'translate(-50%,-50%)', background: 'rgba(22,20,18,.75)',
      color: '#F2EFE9', padding: '12px 18px', font: '500 11px ' + MONO, letterSpacing: '.08em', pointerEvents: 'none', zIndex: 20,
    }, stageInner);
    emptyNote.textContent = 'NO PIECES IN THIS SCENE';
  }

  function pieceNode(p) {
    var n = nodes[p.id];
    if (n) return n;
    var root = elem('div', {}, stageInner);
    var shSvg = svgEl('svg', root);
    shSvg.setAttribute('style', 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;overflow:visible;');
    var defs = svgEl('defs', shSvg);
    var filt = svgEl('filter', defs);
    filt.setAttribute('x', '-80%'); filt.setAttribute('y', '-80%'); filt.setAttribute('width', '260%'); filt.setAttribute('height', '260%');
    var blur = svgEl('feGaussianBlur', filt);
    var poly = svgEl('polygon', shSvg);
    var inner = elem('div', {}, root);
    var img = elem('img', {}, inner);
    img.draggable = false;
    var adjTint = elem('div', {}, inner);
    var tint = elem('div', {}, inner);
    var lift = elem('div', {}, inner);
    var glare = elem('div', {}, inner);
    var edgeSvg = svgEl('svg', root);
    edgeSvg.setAttribute('style', 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:5;');
    var edgeShLine = svgEl('line', edgeSvg);
    var edgeLine = svgEl('line', edgeSvg);
    var chip = elem('div', {
      position: 'absolute', left: '50%', bottom: '-32px', transform: 'translateX(-50%)', background: 'rgba(22,20,18,.82)',
      color: '#F2EFE9', padding: '4px 9px', font: '500 11px ' + MONO, letterSpacing: '.05em',
      whiteSpace: 'nowrap', pointerEvents: 'none', zIndex: 6,
    }, root);
    n = nodes[p.id] = { root: root, shSvg: shSvg, filt: filt, blur: blur, poly: poly, inner: inner, img: img, adjTint: adjTint, tint: tint, lift: lift, glare: glare, edgeSvg: edgeSvg, edgeShLine: edgeShLine, edgeLine: edgeLine, chip: chip, corners: [] };
    return n;
  }

  function paintPiece(p, geo, n) {
    // §6.4: when a drag can't hold frame budget, filters are dropped on the piece under the
    // finger only — the rest of the scene stays live, so it reads as "this piece is moving".
    var lite = S.dragLite && S.drag && S.drag.id === p.id;
    resetStyle(n.root, geo.boxStyle);
    show(n.shSvg, !!geo.shadowPolyOn && !lite);
    if (geo.shadowPolyOn && !lite) {
      n.filt.setAttribute('id', geo.shadowFid);
      n.blur.setAttribute('stdDeviation', geo.shadowStd);
      n.poly.setAttribute('points', geo.shadowPts);
      n.poly.setAttribute('fill', geo.shadowFill);
      n.poly.setAttribute('filter', geo.shadowFilterRef);
    }
    resetStyle(n.inner, geo.innerStyle);
    if (n.img.getAttribute('src') !== geo.src) n.img.setAttribute('src', geo.src);
    n.img.alt = geo.title || '';
    resetStyle(n.img, geo.imgStyle);
    if (lite) { n.inner.style.filter = 'none'; n.img.style.filter = 'none'; }
    [['adjTint', geo.adjTintStyle], ['tint', geo.tintStyle], ['lift', geo.liftStyle], ['glare', geo.glareStyle]].forEach(function (pair) {
      var el = n[pair[0]];
      show(el, !!pair[1] && !lite);
      if (pair[1] && !lite) resetStyle(el, pair[1]);
    });
    show(n.edgeSvg, !!geo.edgeStyle);
    if (geo.edgeStyle) {
      var es = geo.edgeShadowLine, e = geo.edgeLine;
      n.edgeShLine.setAttribute('x1', es.x1); n.edgeShLine.setAttribute('y1', es.y1);
      n.edgeShLine.setAttribute('x2', es.x2); n.edgeShLine.setAttribute('y2', es.y2);
      n.edgeShLine.setAttribute('stroke', es.stroke); n.edgeShLine.setAttribute('stroke-width', es.width);
      n.edgeShLine.setAttribute('stroke-linecap', 'butt');
      n.edgeShLine.setAttribute('style', styleToCss(es.style));
      n.edgeLine.setAttribute('x1', e.x1); n.edgeLine.setAttribute('y1', e.y1);
      n.edgeLine.setAttribute('x2', e.x2); n.edgeLine.setAttribute('y2', e.y2);
      n.edgeLine.setAttribute('stroke', '#7A7570'); n.edgeLine.setAttribute('stroke-width', e.thickness);
      n.edgeLine.setAttribute('stroke-linecap', 'butt');
    }
    show(n.chip, !!geo.showChip);
    if (geo.showChip) n.chip.textContent = geo.chipText;
    // Warp corner handles — geometry from Core; hit-testing lives in the gesture layer.
    var handles = (geo.showPerspHandles && S.warp) ? wvStage.perspHandles(p, geo.bw, geo.bh).filter(function (h) { return h.kind === 'corner'; }) : [];
    while (n.corners.length > handles.length) n.root.removeChild(n.corners.pop());
    handles.forEach(function (h, i) {
      var el = n.corners[i] || (n.corners[i] = elem('div', {}, n.root));
      resetStyle(el, h.style);
      el.style.width = '22px'; el.style.height = '22px'; el.style.pointerEvents = 'none';
      el.setAttribute('data-corner', h.key);
    });
  }
  function styleToCss(o) {
    var out = [];
    for (var k in o) {
      var v = o[k];
      if (v == null || v === false) continue;
      out.push(k.replace(/[A-Z]/g, function (m) { return '-' + m.toLowerCase(); }) + ':' + v);
    }
    return out.join(';');
  }

  function framedSrc(piece, artPxW) {
    var fbe = wvExport.framedBitmap(S.scene, piece, artPxW, {
      dims: S.dims, fullDims: {}, frameCache: S.frameCache, cacheScope: 'stage',
    });
    return fbe ? fbe.url : null;
  }

  function render() {
    var s = S.scene;
    if (!s) return;
    var wd = S.dims[s.wall.src];
    var wiw = s.wall.iw || (wd ? wd.iw : 4), wih = s.wall.ih || (wd ? wd.ih : 3);
    fitStage(wiw / wih);
    var pp = ppi();
    var pro = !!s.pro && WV.features.proMode !== false;
    var lv = wvStage.lightVec(s);
    var warmColor = pro ? wvStage.warmthColor(s) : null;
    var expColor = pro ? wvStage.exposureColor(s) : null;
    var glareGrad = 'linear-gradient(' + ((s.lightAngle + 180) % 360) + 'deg, rgba(255,255,255,0) 32%, rgba(255,255,255,0.07) 44%, rgba(255,255,255,0.18) 50%, rgba(255,255,255,0.07) 56%, rgba(255,255,255,0) 68%)';

    if (wallImg.getAttribute('src') !== s.wall.src) wallImg.setAttribute('src', s.wall.src);
    wallImg.style.filter = wvStage.wallFilter(s, { proOn: pro, imgCompare: false });

    var ovl = function (el, st) { show(el, !!st); if (st) resetStyle(el, st); };
    var tintStyle = function (color, z) {
      if (!color) return false;
      var o = { position: 'absolute', inset: 0, pointerEvents: 'none', mixBlendMode: 'soft-light', background: color };
      if (z) o.zIndex = z;
      return o;
    };
    ovl(wallAdjTint, pro ? tintStyle(adjWarmColor(adjGet(s.wallAdjust).warmth)) : false);
    ovl(bgTint, pro ? tintStyle(wvWarmthColor(s.bgWarmth)) : false);
    ovl(bgLift, pro ? tintStyle(wvExposureColor(s.bgExposure)) : false);

    var live = {};
    s.pieces.filter(function (p) { return s.hiddenArt.indexOf(p.src) === -1 && !p.hidden; })
      .forEach(function (p, layerIdx) {
        live[p.id] = 1;
        var geo = wvStage.pieceGeometry(s, p, {
          dims: S.dims, ppi: pp, proOn: pro, lv: lv, warmColor: warmColor, expColor: expColor, glareGrad: glareGrad,
          imgCompare: false, annotate: s.annotate, selP: p.id === S.sel, inCrop: false, layerIdx: layerIdx,
          stageW: S.stageW,
          framedSrc: framedSrc,
        });
        paintPiece(p, geo, pieceNode(p));
      });
    Object.keys(nodes).forEach(function (id) {
      if (!live[id]) { stageInner.removeChild(nodes[id].root); delete nodes[id]; }
    });

    var amb = wvStage.ambience(s, lv, { proOn: pro });
    ovl(ambLight, amb.light);
    ovl(ambVig, amb.vignette);
    ovl(adjSceneTint, pro ? tintStyle(adjWarmColor(adjGet(s.sceneAdjust).warmth)) : false);
    ovl(allTint, pro ? tintStyle(wvWarmthColor(s.allWarmth), 40) : false);
    ovl(allLift, pro ? tintStyle(wvExposureColor(s.allExposure), 40) : false);

    guideLayer.textContent = '';
    wvStage.guides(S.guides).forEach(function (g) { resetStyle(elem('div', null, guideLayer), g.style); });
    show(emptyNote, s.pieces.length === 0);
    renderMeasures();
    renderCalib();
    renderChrome();
  }

  function fitStage(ar) {
    var host = stage.parentNode;
    var cs = getComputedStyle(host);
    var hw = host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var hh = host.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (!hw || !hh) return;
    var w = Math.min(hw, hh * ar);
    var h = w / ar;
    stage.style.width = w + 'px';
    stage.style.height = h + 'px';
    if (Math.abs(w - S.stageW) > 0.5) S.stageW = w;
    S.stageH = h;
    applyView(false);
    applyStageShift();
    positionLibraryTab();
  }

  // ---- small UI kit ----------------------------------------------------------

  function label(text, parent, extra) {
    return elem('div', Object.assign({ font: '600 10px ' + MONO, letterSpacing: '.12em', color: INK2 }, extra || {}), parent);
  }
  function section(title, parent) {
    var h = elem('div', {
      font: '600 10px ' + MONO, letterSpacing: '.12em', color: INK2, padding: '14px 0 8px',
      borderTop: HAIR, marginTop: '6px', position: 'sticky', top: 0, background: 'rgba(18,16,14,.92)', zIndex: 2,
    }, parent);
    h.textContent = title;
    return h;
  }
  function row(parent, extra) {
    return elem('div', Object.assign({ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }, extra || {}), parent);
  }
  function btn(text, onTap, parent, opt) {
    opt = opt || {};
    var b = elem('button', Object.assign({
      appearance: 'none', background: opt.active ? accent() : (opt.solid ? INK : 'none'),
      border: '1px solid ' + (opt.active ? accent() : 'rgba(255,255,255,.18)'),
      color: opt.active ? '#F5F1E9' : (opt.solid ? '#161412' : INK),
      font: '600 11px ' + MONO, letterSpacing: '.08em', minHeight: '44px', padding: '0 14px',
      cursor: 'pointer', flex: opt.flex || 'none', whiteSpace: 'nowrap',
    }, opt.style || {}), parent);
    b.textContent = text;
    b.addEventListener('click', function (e) { e.preventDefault(); onTap(b); });
    return b;
  }
  function toggleCtl(text, get, set, parent) {
    var wrap = elem('label', { display: 'flex', alignItems: 'center', gap: '10px', minHeight: '44px', font: '400 12px ' + MONO, color: INK, cursor: 'pointer' }, parent);
    var box = elem('span', { width: '18px', height: '18px', flex: '0 0 18px', border: '1px solid rgba(255,255,255,.35)', display: 'block' }, wrap);
    var t = elem('span', {}, wrap);
    t.textContent = text;
    var paint = function () { box.style.background = get() ? accent() : 'transparent'; };
    wrap.addEventListener('click', function (e) { e.preventDefault(); set(!get()); paint(); scheduleRender(); });
    paint();
    syncFns.push(paint);
    return wrap;
  }
  function swatchRow(colors, get, set, parent) {
    var r = row(parent, { flexWrap: 'wrap' });
    colors.forEach(function (c) {
      var hex = c[1], sw = elem('button', {
        appearance: 'none', width: '44px', height: '44px', flex: '0 0 44px', background: hex, border: 'none',
        cursor: 'pointer', outline: get() === hex ? '2px solid ' + accent() : '1px solid rgba(255,255,255,.18)', outlineOffset: '-1px',
      }, r);
      sw.title = c[0];
      sw.addEventListener('click', function () { set(hex); rebuildSheet(); scheduleRender(); });
    });
    return r;
  }

  // Slider: ticks, a detent at 0, a value readout above the thumb while dragging, and
  // double-tap to reset (§3). Chrome fades to 0.15 while it is being dragged.
  function slider(parent, opt) {
    var wrap = elem('div', { padding: '2px 0 10px' }, parent);
    var head = elem('div', { display: 'flex', justifyContent: 'space-between', font: '400 10px ' + MONO, color: INK2, marginBottom: '6px' }, wrap);
    var lab = elem('span', {}, head), val = elem('span', { color: INK }, head);
    var track = elem('div', { position: 'relative', height: '44px', touchAction: 'none', cursor: 'pointer' }, wrap);
    var line = elem('div', { position: 'absolute', left: 0, right: 0, top: '21px', height: '2px', background: 'rgba(255,255,255,.16)' }, track);
    var fill = elem('div', { position: 'absolute', top: '21px', height: '2px', background: accent() }, track);
    var thumb = elem('div', { position: 'absolute', top: '11px', width: '22px', height: '22px', marginLeft: '-11px', borderRadius: '50%', background: INK, boxShadow: '0 2px 8px rgba(0,0,0,.5)' }, track);
    var bubble = elem('div', {
      position: 'absolute', bottom: '38px', transform: 'translateX(-50%)', background: 'rgba(0,0,0,.8)', color: INK,
      font: '600 11px ' + MONO, padding: '4px 8px', pointerEvents: 'none', display: 'none', whiteSpace: 'nowrap',
    }, track);
    if (opt.min < 0 && opt.max > 0) {
      elem('div', { position: 'absolute', left: (100 * (0 - opt.min) / (opt.max - opt.min)) + '%', top: '15px', width: '1px', height: '14px', background: 'rgba(255,255,255,.3)' }, track);
    }
    var cur = opt;
    var dragging = false, lastTap = 0;
    function frac() { return cl((cur.get() - cur.min) / (cur.max - cur.min), 0, 1); }
    function paint() {
      if (dragging) return;
      lab.textContent = cur.label;
      val.textContent = cur.fmt ? cur.fmt(cur.get()) : Math.round(cur.get());
      var f = frac() * 100;
      fill.style.width = f + '%';
      thumb.style.left = f + '%';
    }
    function fromX(clientX) {
      var r = track.getBoundingClientRect();
      var f = cl((clientX - r.left) / Math.max(1, r.width), 0, 1);
      var v = cur.min + f * (cur.max - cur.min);
      if (cur.step) v = Math.round(v / cur.step) * cur.step;
      // detent at 0
      if (cur.min < 0 && cur.max > 0 && Math.abs(v) < (cur.max - cur.min) * 0.025) v = 0;
      return cl(v, cur.min, cur.max);
    }
    function write(v) {
      cur.set(v);
      lab.textContent = cur.label;
      var txt = cur.fmt ? cur.fmt(v) : String(Math.round(v));
      val.textContent = txt;
      bubble.textContent = txt;
      var f = cl((v - cur.min) / (cur.max - cur.min), 0, 1) * 100;
      fill.style.width = f + '%';
      thumb.style.left = f + '%';
      bubble.style.left = f + '%';
      scheduleRender();
    }
    track.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      var now = Date.now();
      if (now - lastTap < 320) { lastTap = 0; write(cur.reset == null ? 0 : cur.reset); scheduleCommit(); return; }
      lastTap = now;
      dragging = true;
      bubble.style.display = 'block';
      setDim(true);
      try { track.setPointerCapture(e.pointerId); } catch (err) {}
      write(fromX(e.clientX));
    });
    track.addEventListener('pointermove', function (e) { if (dragging) write(fromX(e.clientX)); });
    var end = function () {
      if (!dragging) return;
      dragging = false;
      bubble.style.display = 'none';
      setDim(false);
      scheduleCommit();
      paint();
    };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    paint();
    syncFns.push(paint);
    return { bind: function (o) { cur = o; paint(); }, paint: paint };
  }

  // Chip row + one slider: the chips pick which parameter the slider drives, and each chip
  // shows that parameter's current value (§3).
  function chipSlider(parent, items) {
    if (!items.length) return;
    var chips = elem('div', { display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '8px', WebkitOverflowScrolling: 'touch' }, parent);
    var active = 0, sl = null, chipEls = [];
    items.forEach(function (it, i) {
      var c = elem('button', {
        appearance: 'none', flex: '0 0 auto', background: 'none', border: '1px solid rgba(255,255,255,.18)',
        color: INK2, font: '600 10px ' + MONO, letterSpacing: '.06em', minHeight: '38px', padding: '0 12px', cursor: 'pointer',
      }, chips);
      chipEls.push(c);
      c.addEventListener('click', function () { active = i; sl.bind(items[i]); paintChips(); });
    });
    function paintChips() {
      chipEls.forEach(function (c, i) {
        var it = items[i], v = it.fmt ? it.fmt(it.get()) : String(Math.round(it.get()));
        c.textContent = it.label.toUpperCase() + '  ' + v;
        c.style.borderColor = i === active ? accent() : 'rgba(255,255,255,.18)';
        c.style.color = i === active ? INK : INK2;
      });
    }
    sl = slider(parent, items[0]);
    paintChips();
    syncFns.push(paintChips);
  }

  // ---- sheets ----------------------------------------------------------------

  function makeSheet(name, title, build, sig) {
    var el = elem('div', {
      position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 71, display: 'none', flexDirection: 'column',
      maxHeight: '76vh', background: PANEL, backdropFilter: BLUR, WebkitBackdropFilter: BLUR,
      borderTop: HAIR, borderRadius: '18px 18px 0 0', overflow: 'hidden', color: INK,
      transform: 'translateY(100%)', transition: 'transform 280ms cubic-bezier(.32,.72,0,1)',
    }, document.getElementById('wv-root'));
    var head = elem('div', { padding: '8px 16px 10px', touchAction: 'none', flex: '0 0 auto' }, el);
    elem('div', { width: '38px', height: '4px', borderRadius: '2px', background: 'rgba(255,255,255,.25)', margin: '0 auto 10px' }, head);
    var titleEl = elem('div', { font: '600 11px ' + MONO, letterSpacing: '.14em', color: INK }, head);
    titleEl.textContent = title;
    var body = elem('div', {
      overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: '0 16px',
      paddingBottom: 'calc(20px + env(safe-area-inset-bottom))', flex: '1 1 auto',
    }, el);
    var sh = { name: name, el: el, body: body, build: build, sig: sig, lastSig: null, titleEl: titleEl };
    // drag-to-dismiss with velocity
    var d = null;
    head.addEventListener('pointerdown', function (e) {
      d = { y: e.clientY, t: Date.now(), dy: 0 };
      el.style.transition = 'none';
      try { head.setPointerCapture(e.pointerId); } catch (err) {}
    });
    head.addEventListener('pointermove', function (e) {
      if (!d) return;
      d.dy = Math.max(0, e.clientY - d.y);
      el.style.transform = 'translateY(' + d.dy + 'px)';
    });
    var end = function () {
      if (!d) return;
      var v = d.dy / Math.max(1, Date.now() - d.t);
      el.style.transition = 'transform 280ms cubic-bezier(.32,.72,0,1)';
      if (d.dy > el.offsetHeight * 0.28 || v > 0.5) closeSheet();
      else el.style.transform = 'translateY(0)';
      d = null;
    };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
    sheets[name] = sh;
    return sh;
  }
  function rebuildSheet() {
    if (!S.ui.sheet) { if (navPanelOpen()) buildNavPanel(); return; }
    var sh = sheets[S.ui.sheet];
    if (!sh) return;
    syncFns = [];
    clear(sh.body);
    sh.build(sh.body);
    sh.lastSig = sh.sig ? sh.sig() : null;
  }
  function openSheet(name) {
    if (S.ui.sheet === name) { closeSheet(); return; }
    if (S.ui.sheet) closeSheet(true);
    var sh = sheets[name];
    if (!sh) return;
    S.ui.sheet = name;
    syncFns = [];
    clear(sh.body);
    sh.build(sh.body);
    sh.lastSig = sh.sig ? sh.sig() : null;
    sh.el.style.display = 'flex';
    scrim.style.display = 'block';
    void sh.el.offsetHeight;
    sh.el.style.transform = 'translateY(0)';
    renderChrome();
  }
  function closeSheet(immediate) {
    var name = S.ui.sheet;
    if (!name) { scrim.style.display = 'none'; navHide(); return; }
    var sh = sheets[name];
    S.ui.sheet = null;
    syncFns = [];
    scrim.style.display = 'none';
    sh.el.style.transform = 'translateY(100%)';
    var hide = function () { if (S.ui.sheet !== name) sh.el.style.display = 'none'; };
    if (immediate) hide(); else setTimeout(hide, 300);
    renderChrome();
  }

  // ---- two-row tab bar (chrome phase 2) --------------------------------------
  // Row 1 is always visible. Row 2 appears when a row-1 group is picked. The tool panel
  // appears when a row-2 tab is picked, is capped at 30vh and scrolls inside; there is no
  // scrim, so the wall stays live under it.

  function navGroups() {
    return [
      { id: 'adjust', label: 'ADJUST', icon: '\u25D1', tabs: [
        { id: 'wall', label: 'Wall size', build: buildWallSize },
        { id: 'light', label: 'Scene light', build: buildSceneLight },
        { id: 'amb', label: 'Ambience', build: buildAmbience },
        { id: 'image', label: 'Image', build: buildImageAdjust },
      ] },
      { id: 'piece', label: 'PIECE', icon: '\u25A3', needsPiece: true, tabs: [
        { id: 'size', label: 'Size', build: buildPieceSize },
        { id: 'frame', label: 'Frame', build: buildPieceFrame },
        { id: 'warp', label: 'Warp', build: buildPieceWarp },
        { id: 'edge', label: 'Edge', build: buildPieceEdge },
        { id: 'arrange', label: 'Arrange', build: buildPieceArrange },
      ] },
      { id: 'pro', label: 'PRO', icon: '\u2726', tabs: [
        { id: 'promode', label: 'Pro studio', build: buildProToggle },
        { id: 'layers', label: 'Layers', build: buildLayers },
        { id: 'calibrate', label: 'Calibrate', build: buildCalibrateTab },
        { id: 'measure', label: 'Measure', build: buildMeasureTab },
        { id: 'studio', label: 'Studio light', build: buildStudioLight },
        { id: 'backup', label: 'Backup', build: buildBackup },
        { id: 'device', label: 'Desktop site', build: buildDevice },
      ] },
      { id: 'export', label: 'EXPORT', icon: '\u2191', tabs: [
        { id: 'preset', label: 'Preset', build: buildExportPreset },
        { id: 'format', label: 'Format', build: buildExportFormat },
        { id: 'save', label: 'Save & share', build: buildExportSave },
      ] },
      { id: 'contact', label: 'CONTACT', icon: '\u2709', tabs: [], build: buildContact },
    ];
  }
  function navGroup(id) {
    var g = null;
    navGroups().forEach(function (x) { if (x.id === id) g = x; });
    return g;
  }
  function navTabDef() {
    var g = navGroup(S.ui.nav.group);
    if (!g) return null;
    if (!g.tabs.length) return S.ui.nav.tab === g.id ? { id: g.id, label: g.label, build: g.build } : null;
    var t = null;
    g.tabs.forEach(function (x) { if (x.id === S.ui.nav.tab) t = x; });
    return t;
  }
  function navPanelOpen() { return !!navTabDef() && !S.ui.nav.hidden; }

  function buildNav(root) {
    navWrap = elem('div', {
      position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 62, display: 'flex', flexDirection: 'column',
    }, root);

    navPanel = elem('div', {
      display: 'none', maxHeight: '30vh', boxSizing: 'border-box', overflowY: 'auto', WebkitOverflowScrolling: 'touch',
      background: PANEL, backdropFilter: BLUR, WebkitBackdropFilter: BLUR, borderTop: HAIR,
      color: INK, padding: '0 16px 12px',
    }, navWrap);

    navRow2 = elem('div', {
      display: 'none', gap: '1px', overflowX: 'auto', WebkitOverflowScrolling: 'touch',
      background: PANEL, backdropFilter: BLUR, WebkitBackdropFilter: BLUR, borderTop: HAIR,
    }, navWrap);

    navRow1 = elem('div', {
      display: 'flex', gap: '1px', background: PANEL, backdropFilter: BLUR, WebkitBackdropFilter: BLUR,
      borderTop: HAIR, paddingBottom: 'env(safe-area-inset-bottom)',
    }, navWrap);

    navGroups().forEach(function (g) {
      var b = elem('button', {
        appearance: 'none', flex: '1 1 0', background: 'none', border: 'none', color: INK2,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        gap: '3px', minHeight: '56px', padding: '0 2px', cursor: 'pointer',
      }, navRow1);
      var ic = elem('span', { font: '400 15px ' + MONO, lineHeight: 1 }, b);
      ic.textContent = g.icon;
      var lb = elem('span', { font: '600 8.5px ' + MONO, letterSpacing: '.1em' }, b);
      lb.textContent = g.label;
      b.addEventListener('click', function (e) { e.preventDefault(); navPick(g.id); });
      navRow1Btns[g.id] = b;
    });
  }

  function buildNavRow2() {
    clear(navRow2);
    navRow2Btns = {};
    var g = navGroup(S.ui.nav.group);
    if (!g || !g.tabs.length) { navRow2.style.display = 'none'; return; }
    g.tabs.forEach(function (t) {
      var b = elem('button', {
        appearance: 'none', flex: '1 0 auto', background: 'none', border: 'none', color: INK2,
        font: '600 9.5px ' + MONO, letterSpacing: '.08em', minHeight: '46px', padding: '0 14px',
        cursor: 'pointer', whiteSpace: 'nowrap', borderTop: '2px solid transparent',
      }, navRow2);
      b.textContent = t.label.toUpperCase();
      b.addEventListener('click', function (e) { e.preventDefault(); navTab(t.id); });
      navRow2Btns[t.id] = b;
    });
    navRow2.style.display = 'flex';
  }

  function buildNavPanel() {
    var t = navTabDef();
    if (!t) { navPanel.style.display = 'none'; return; }
    syncFns = [];
    clear(navPanel);
    var head = elem('div', {
      position: 'sticky', top: 0, zIndex: 3, background: 'rgba(18,16,14,.94)', display: 'flex',
      alignItems: 'center', justifyContent: 'space-between', padding: '10px 0 8px',
    }, navPanel);
    var ttl = elem('div', { font: '600 10px ' + MONO, letterSpacing: '.14em', color: INK2 }, head);
    ttl.textContent = t.label.toUpperCase();
    btn('\u2715', function () { navHide(); }, head, { style: { minHeight: '36px', padding: '0 10px', border: 'none', color: INK2 } });
    t.build(navPanel);
    S.ui.panelSig = panelSig();
    navPanel.style.display = 'block';
    navPanel.scrollTop = 0;
    syncChromeOffsets();
  }

  function navPick(id) {
    var n = S.ui.nav;
    if (n.group === id && !n.hidden) {
      n.group = null; n.tab = null; n.hidden = false;
      clear(navRow2);
      navRow2Btns = {};
      navRow2.style.display = 'none';
      navPanel.style.display = 'none';
      syncChromeOffsets();
      renderChrome();
      return;
    }
    n.group = id;
    n.hidden = false;
    var g = navGroup(id);
    if (g && !g.tabs.length) { n.tab = g.id; buildNavRow2(); buildNavPanel(); }
    else { n.tab = null; navPanel.style.display = 'none'; buildNavRow2(); }
    syncChromeOffsets();
    renderChrome();
  }

  function navTab(id) {
    var g = navGroup(S.ui.nav.group);
    if (g && g.needsPiece && !selPiece()) { flashToast('Select a piece on the wall first.'); return; }
    S.ui.nav.tab = id;
    S.ui.nav.hidden = false;
    buildNavPanel();          // swaps content in place — no close/reopen animation
    renderChrome();
  }

  function navHide() {
    var n = S.ui.nav;
    if (!n.group || n.hidden) return;
    n.scroll = navPanel.scrollTop;
    n.hidden = true;
    navPanel.style.display = 'none';
    navRow2.style.display = 'none';
    clear(navRow2);
    navRow2Btns = {};
    syncChromeOffsets();
    renderChrome();
  }

  function navRestore() {
    var n = S.ui.nav;
    if (!n.group || !n.hidden) return;
    n.hidden = false;
    buildNavRow2();
    if (n.tab) { buildNavPanel(); navPanel.scrollTop = n.scroll; }
    syncChromeOffsets();
    renderChrome();
  }

  function panelSig() {
    var p = selPiece();
    return [
      S.sel || '-', S.mode, S.ui.imgScope, S.ui.lightTarget, S.ui.exportPreset, S.ui.exportFormat,
      S.measuring ? 'm' : '', S.measures.length, S.scene ? S.scene.pieces.length : 0,
      p ? [p.kind, p.frame && p.frame.profile, !!p.perspOn, !!(p.frame && p.frame.matDouble), p.sizeLocked === false, p.edgeSide].join(',') : '',
    ].join('|');
  }

  // Chrome height drives two things: where the floating bits sit, and how far the wall is
  // nudged up so the panel covers as little of it as possible.
  function chromeHeight() { return navWrap ? navWrap.getBoundingClientRect().height : 0; }
  function syncChromeOffsets() {
    var h = Math.round(chromeHeight());
    if (hud) hud.style.bottom = 'calc(' + (h + 10) + 'px)';
    if (toast) toast.style.bottom = (h + 60) + 'px';
    applyStageShift();
    positionLibraryTab();
  }
  function applyStageShift() {
    if (!stage) return;
    var host = stage.parentNode;
    if (!host || !S.stageH) return;
    var hr = host.getBoundingClientRect();
    var cs = getComputedStyle(host);
    var padT = parseFloat(cs.paddingTop), padB = parseFloat(cs.paddingBottom);
    var innerTop = hr.top + padT;
    var innerH = host.clientHeight - padT - padB;
    if (innerH <= 0) return;
    // the stage is centred in the host box; work from that, not from the (animating) rect
    var baseTop = innerTop + Math.max(0, (innerH - S.stageH) / 2);
    var overlap = Math.max(0, (baseTop + S.stageH) - (window.innerHeight - chromeHeight()));
    var shift = Math.min(overlap, Math.max(0, baseTop - innerTop));
    if (Math.abs(shift - S.ui.stageShift) < 0.5) return;
    S.ui.stageShift = shift;
    stage.style.transform = shift ? 'translateY(' + (-shift) + 'px)' : '';
    positionLibraryTab();
  }

  // ---- chrome ----------------------------------------------------------------

  function buildChrome(root) {
    scrim = elem('div', { position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.35)', display: 'none' }, root);
    scrim.addEventListener('pointerdown', function () { closeSheet(); });

    // undo / redo — persistent, top-left, fades with the rest of the chrome (§6.6)
    undoWrap = elem('div', {
      position: 'fixed', top: 'calc(10px + env(safe-area-inset-top))', left: '10px', zIndex: 60, display: 'flex', gap: '6px',
      background: PANEL, backdropFilter: BLUR, WebkitBackdropFilter: BLUR, border: HAIR, padding: '4px',
    }, root);
    undoBtn = btn('\u21B6', undo, undoWrap, { style: { minHeight: '40px', padding: '0 12px', border: 'none', fontSize: '15px' } });
    redoBtn = btn('\u21B7', redo, undoWrap, { style: { minHeight: '40px', padding: '0 12px', border: 'none', fontSize: '15px' } });
    undoBtn.title = 'Undo';
    redoBtn.title = 'Redo';

    // selection HUD (stage 4) — sits above the bottom bar
    hud = elem('div', {
      position: 'fixed', left: '50%', transform: 'translateX(-50%)',
      bottom: 'calc(76px + env(safe-area-inset-bottom))', zIndex: 60, display: 'none',
      alignItems: 'center', gap: '8px', padding: '6px 8px', background: PANEL,
      backdropFilter: BLUR, WebkitBackdropFilter: BLUR, border: HAIR,
      color: INK, font: '600 11px ' + MONO, letterSpacing: '.06em',
    }, root);
    hudLabel = elem('div', { color: INK2, whiteSpace: 'nowrap', padding: '0 4px' }, hud);
    hudWarp = btn('WARP', function () {
      var p = selPiece();
      if (!p) return;
      if (!p.persp || !p.perspOn) setScene(wvScene.togglePersp(S.scene, p.id));
      S.warp = !S.warp;
      scheduleRender();
    }, hud, { style: { minHeight: '38px', padding: '0 12px' } });
    hudReset = btn('RESET WARP', function () {
      var p = selPiece();
      if (p) setScene(wvScene.resetPersp(S.scene, p.id));
    }, hud, { style: { minHeight: '38px', padding: '0 12px' } });

    // bottom chrome: row 1 (always) → row 2 → tool panel, built bottom-up in buildNav
    buildNav(root);

    buildDrawer(root);

    // warp loupe (§6.8)
    loupe = elem('div', {
      position: 'fixed', width: '96px', height: '96px', borderRadius: '50%', overflow: 'hidden', zIndex: 68,
      border: '1px solid rgba(255,255,255,.35)', boxShadow: '0 8px 24px rgba(0,0,0,.55)', display: 'none',
      pointerEvents: 'none', background: '#D8D3C8',
    }, root);
    loupeInner = elem('div', { position: 'absolute', left: 0, top: 0, transformOrigin: '0 0' }, loupe);
    var chx = elem('div', { position: 'absolute', left: '50%', top: 0, bottom: 0, width: '1px', background: 'rgba(255,255,255,.6)' }, loupe);
    var chy = elem('div', { position: 'absolute', top: '50%', left: 0, right: 0, height: '1px', background: 'rgba(255,255,255,.6)' }, loupe);

    toast = elem('div', {
      position: 'fixed', left: '12px', right: '12px', bottom: 'calc(140px + env(safe-area-inset-bottom))', zIndex: 90,
      background: 'rgba(18,16,14,.94)', border: HAIR, color: INK, font: '400 11.5px ' + MONO, lineHeight: 1.5,
      padding: '12px 14px', display: 'none', textAlign: 'center',
    }, root);
    toast.addEventListener('click', function () { toast.style.display = 'none'; });

    fileInput = elem('input', { display: 'none' }, root);
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.addEventListener('change', function () {
      var f = fileInput.files[0];
      fileInput.value = '';
      if (f && fileCb) fileCb(f);
    });

    chromeEls = [undoWrap, hud, navWrap, drawerTab];
    buildSheets();
    syncChromeOffsets();
  }

  function setDim(on) {
    if (S.ui.dim === on) return;
    S.ui.dim = on;
    chromeEls.forEach(function (el) {
      el.style.transition = 'opacity 140ms linear';
      el.style.opacity = on ? '0.15' : '1';
    });
  }

  function flashToast(msg) {
    toast.textContent = msg;
    toast.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.style.display = 'none'; }, 3600);
  }

  function renderChrome() {
    var p = selPiece();
    hud.style.display = p ? 'flex' : 'none';
    if (p) {
      hudLabel.textContent = wvStage.chipLabel(p);
      var warping = S.warp && !!(p.persp && p.perspOn);
      hudWarp.textContent = warping ? 'WARP: ON' : 'WARP';
      hudWarp.style.background = warping ? accent() : 'none';
      hudWarp.style.borderColor = warping ? accent() : 'rgba(255,255,255,.18)';
      show(hudReset, warping);
    } else if (S.warp) { S.warp = false; }
    undoBtn.style.opacity = S.histIdx > 0 ? '1' : '.32';
    redoBtn.style.opacity = S.histIdx < S.hist.length - 1 ? '1' : '.32';
    syncNav();
    var sh = S.ui.sheet && sheets[S.ui.sheet];
    if (sh) {
      if (sh.sig && sh.sig() !== sh.lastSig) rebuildSheet();
      else syncFns.forEach(function (f) { f(); });
    } else if (navPanelOpen()) {
      if (panelSig() !== S.ui.panelSig) buildNavPanel();
      else syncFns.forEach(function (f) { f(); });
    }
  }

  function syncNav() {
    if (!navRow1) return;
    var n = S.ui.nav, hasPiece = !!selPiece();
    navGroups().forEach(function (g) {
      var b = navRow1Btns[g.id];
      if (!b) return;
      var on = n.group === g.id && !n.hidden;
      b.style.color = on ? INK : INK2;
      b.style.background = on ? 'rgba(255,255,255,.07)' : 'none';
      b.style.opacity = (g.needsPiece && !hasPiece) ? '.45' : '1';
    });
    Object.keys(navRow2Btns).forEach(function (id) {
      var b = navRow2Btns[id];
      var g = navGroup(n.group);
      var on = n.tab === id && !n.hidden;
      b.style.color = on ? INK : INK2;
      b.style.borderTopColor = on ? accent() : 'transparent';
      b.style.opacity = (g && g.needsPiece && !hasPiece) ? '.45' : '1';
    });
  }

  // ---- drawer ----------------------------------------------------------------

  function buildDrawer(root) {
    // Phase 4: the tab sits at the left edge ABOVE the top of the wall image, so it never
    // covers the composition. positionLibraryTab() keeps it there as the stage re-fits.
    drawerTab = elem('button', {
      position: 'fixed', left: '10px', top: '10px', zIndex: 63, appearance: 'none',
      background: PANEL, backdropFilter: BLUR, WebkitBackdropFilter: BLUR, border: HAIR,
      color: INK, font: '600 10px ' + MONO, letterSpacing: '.14em', cursor: 'pointer',
      minHeight: '38px', padding: '0 14px',
    }, root);
    drawerTab.textContent = 'LIBRARY';
    drawerTab.addEventListener('click', function () { setDrawer(!S.ui.drawer); });

    drawer = elem('div', { position: 'fixed', inset: 0, zIndex: 66, display: 'none' }, root);
    // no scrim tint — the wall stays fully visible next to the strip; the layer only
    // catches the tap that closes it
    var dscrim = elem('div', { position: 'absolute', inset: 0, background: 'transparent' }, drawer);
    dscrim.addEventListener('pointerdown', function () { setDrawer(false); });
    drawerPanel = elem('div', {
      position: 'absolute', left: 0, top: 0, bottom: 0, width: '112px', boxSizing: 'border-box',
      background: PANEL, backdropFilter: BLUR, WebkitBackdropFilter: BLUR, borderRight: HAIR,
      overflowY: 'auto', WebkitOverflowScrolling: 'touch', color: INK,
      padding: 'calc(10px + env(safe-area-inset-top)) 8px calc(16px + env(safe-area-inset-bottom))',
      transform: 'translateX(-100%)', transition: 'transform 280ms cubic-bezier(.32,.72,0,1)',
    }, drawer);
    // swipe-left to close
    var sx = null;
    drawerPanel.addEventListener('pointerdown', function (e) { sx = e.clientX; });
    drawerPanel.addEventListener('pointerup', function (e) { if (sx != null && e.clientX - sx < -40) setDrawer(false); sx = null; });
  }
  // Keep the tab clear of the wall image: above it when there is headroom, otherwise in the
  // left gutter beside it; only if the wall fills both does it fall back to the top-left.
  function positionLibraryTab() {
    if (!drawerTab || !stage) return;
    var r = stage.getBoundingClientRect();
    var h = drawerTab.offsetHeight || 38, w = drawerTab.offsetWidth || 86;
    var floor = (undoWrap ? undoWrap.getBoundingClientRect().bottom : 10) + 8;
    var above = r.top - h - 8;
    drawerTab.style.left = '10px';
    if (above >= floor) drawerTab.style.top = above + 'px';
    else if (r.left >= w + 20) drawerTab.style.top = Math.max(floor, r.top) + 'px';
    else drawerTab.style.top = floor + 'px';
  }
  function setDrawer(on) {
    S.ui.drawer = on;
    if (drawerTab) drawerTab.style.visibility = on ? 'hidden' : '';
    if (on) {
      buildDrawerBody();
      drawer.style.display = 'block';
      void drawerPanel.offsetHeight;
      drawerPanel.style.transform = 'translateX(0)';
    } else {
      drawerPanel.style.transform = 'translateX(-100%)';
      setTimeout(function () { if (!S.ui.drawer) drawer.style.display = 'none'; }, 300);
    }
  }
  function pulse(el) {
    el.style.transition = 'none';
    el.style.outline = '2px solid ' + accent();
    setTimeout(function () { el.style.transition = 'outline-color 400ms linear'; el.style.outlineColor = 'transparent'; }, 20);
  }
  function thumbGrid(parent, items, onPick) {
    var g = elem('div', { display: 'grid', gridTemplateColumns: '1fr', gap: '6px', marginBottom: '4px' }, parent);
    items.forEach(function (it) {
      var cell = elem('button', {
        appearance: 'none', border: '1px solid rgba(255,255,255,.12)', background: 'rgba(255,255,255,.04)',
        padding: '4px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '4px', minHeight: '76px',
      }, g);
      var im = elem('img', { width: '100%', height: '48px', objectFit: 'contain', display: 'block' }, cell);
      im.src = it.src;
      im.alt = '';
      im.draggable = false;
      var t = elem('span', { font: '400 8.5px ' + MONO, color: INK2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, cell);
      t.textContent = it.label;
      cell.addEventListener('click', function () { onPick(it); pulse(cell); });
    });
    if (!items.length) {
      var e = elem('div', { font: '400 9px ' + MONO, color: INK3, padding: '4px 0 10px' }, parent);
      e.textContent = 'Nothing here yet.';
    }
    return g;
  }
  function uploadBtn(parent, kind) {
    return btn('+ UPLOAD', function () { pickFile(kind); }, parent, { style: { width: '100%', minHeight: '38px', padding: '0 6px', font: '600 8.5px ' + MONO, letterSpacing: '.06em', marginBottom: '6px' } });
  }
  // Single-column accordion: one section open at a time, each collapsed section showing one
  // representative thumbnail so the strip still reads as a library at a glance.
  function buildDrawerBody() {
    var s = S.scene;
    clear(drawerPanel);
    var head = elem('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }, drawerPanel);
    var h = elem('div', { font: '600 9px ' + MONO, letterSpacing: '.12em' }, head);
    h.textContent = 'LIBRARY';
    btn('\u2715', function () { setDrawer(false); }, head, { style: { minHeight: '34px', padding: '0 8px', border: 'none', font: '600 11px ' + MONO } });

    var uploadItems = [].concat(
      (s.wallLib || []).map(function (w) { return { src: w.src, label: w.label, pick: function () { pickWall(w); } }; }),
      (s.artLib || []).map(function (a) { return { src: a.src, label: a.title, pick: function () { addCatalog(a); } }; }),
      (s.objLib || []).map(function (o) { return { src: o.src, label: o.title, pick: function () { addObject(o); } }; })
    );
    var sections = [
      { id: 'walls', title: 'WALLS', kind: 'wall',
        items: WALLS.concat(s.wallLib || []).map(function (w) { return { src: w.src, label: w.label, entry: w }; }),
        pick: function (it) { pickWall(it.entry); } },
      { id: 'art', title: 'ART', kind: 'art',
        items: CATALOG.concat((s.artLib || []).map(function (a) {
          return { id: a.id, title: a.title, src: a.src, widthIn: a.widthIn, heightIn: a.heightIn, price: a.price || '' };
        })).map(function (c) { return { src: c.src, label: c.title, item: c }; }),
        pick: function (it) { addCatalog(it.item); } },
      { id: 'objects', title: 'OBJECTS', kind: 'object',
        items: OBJECTS.concat(s.objLib || []).map(function (o) { return { src: o.src, label: o.title, item: o }; }),
        pick: function (it) { addObject(it.item); } },
      { id: 'uploads', title: 'MY UPLOADS', kind: 'art',
        items: uploadItems,
        pick: function (it) { it.pick(); } },
    ];

    sections.forEach(function (sec) {
      var open = S.ui.drawerSection === sec.id;
      var hdr = elem('button', {
        appearance: 'none', width: '100%', background: open ? 'rgba(255,255,255,.07)' : 'none',
        border: 'none', borderTop: HAIR, color: open ? INK : INK2, cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px',
        minHeight: '40px', padding: '0 2px', font: '600 9px ' + MONO, letterSpacing: '.1em',
      }, drawerPanel);
      var ht = elem('span', {}, hdr);
      ht.textContent = sec.title;
      var hc = elem('span', { font: '400 9px ' + MONO, color: INK3 }, hdr);
      hc.textContent = (open ? '\u2212' : '+') + ' ' + sec.items.length;
      hdr.addEventListener('click', function () {
        S.ui.drawerSection = open ? null : sec.id;
        buildDrawerBody();
      });
      if (open) {
        uploadBtn(drawerPanel, sec.kind);
        thumbGrid(drawerPanel, sec.items, sec.pick);
      } else if (sec.items.length) {
        // one representative thumbnail while collapsed
        var prev = elem('button', {
          appearance: 'none', width: '100%', border: '1px solid rgba(255,255,255,.10)', background: 'rgba(255,255,255,.03)',
          padding: '3px', margin: '0 0 6px', cursor: 'pointer', display: 'block',
        }, drawerPanel);
        var pim = elem('img', { width: '100%', height: '38px', objectFit: 'contain', display: 'block', opacity: '.75' }, prev);
        pim.src = sec.items[0].src;
        pim.alt = '';
        pim.draggable = false;
        prev.addEventListener('click', function () { S.ui.drawerSection = sec.id; buildDrawerBody(); });
      }
    });
  }

  // ---- library actions -------------------------------------------------------

  function addCatalog(item) {
    loadDims(item.src);
    addPiece({ title: item.title, src: item.src, price: item.price, url: item.url, wIn: item.widthIn, hIn: item.heightIn, fit: item.isUpload ? 'stretch' : 'crop', isCatalog: !item.isUpload });
  }
  function addObject(item) {
    loadDims(item.src, function (d) {
      var wIn = Math.min(item.widthIn, wallW() * 0.8);
      addPiece({ title: item.title, src: item.src, wIn: wIn, hIn: wIn * (d.ih / d.iw), fit: 'stretch', kind: 'object' });
    });
  }
  function addPiece(cfg) {
    var r = wvScene.addPiece(S.scene, cfg, { dims: S.dims, id: 'p' + (++uid) + Date.now() });
    S.sel = r.id;
    S.warp = false;
    setScene(r.scene);
  }
  function pickWall(entry) {
    loadDims(entry.src);
    var next = Object.assign({}, S.scene, { wall: Object.assign({}, entry) });
    setScene(wvScene.reclampAll(next, S.dims));
  }
  function pickFile(kind) {
    fileCb = function (file) { readUpload(file, kind); };
    fileInput.click();
  }
  // Uploads land in IndexedDB (§6.3): the working copy stays an object URL at runtime and
  // only the "idb:<hash>" key is written into aw_session.
  function readUpload(file, kind) {
    wvReadFileAsImage(file, S.dims, S.fullDims, function (url, img) {
      var finish = function (src) {
        if (src !== url) {
          if (S.dims[url]) S.dims[src] = S.dims[url];
          if (S.fullDims[url]) S.fullDims[src] = S.fullDims[url];
        }
        var scene = S.scene;
        if (kind === 'wall') {
          var entry = { id: 'u' + (++uid), label: 'Your wall ' + ((scene.wallLib || []).length + 1), src: src, iw: img.naturalWidth, ih: img.naturalHeight, wallWidthFt: scene.widthFt, calibrated: false };
          var light = wvSampleWallLight(img);
          var next = Object.assign({}, scene, { wallLib: (scene.wallLib || []).concat([entry]), wall: Object.assign({}, entry) });
          if (light) next = Object.assign({}, next, { lightAngle: light.angle, lightStrength: light.strength, sceneExposure: light.exposure });
          setScene(wvScene.reclampAll(next, S.dims));
        } else if (kind === 'object') {
          var wInO = Math.min(48, wallW() * 0.5);
          var titleO = 'Object ' + ((scene.objLib || []).length + 1);
          setScene(Object.assign({}, scene, { objLib: (scene.objLib || []).concat([{ id: 'o' + (++uid), title: titleO, src: src, widthIn: Math.round(wInO) }]) }));
          addPiece({ title: titleO, src: src, wIn: wInO, hIn: wInO * (img.naturalHeight / img.naturalWidth), fit: 'stretch', kind: 'object' });
        } else {
          var wIn = Math.min(30, wallW() * 0.4);
          var hIn = wIn * (img.naturalHeight / img.naturalWidth);
          var title = 'Your artwork ' + ((scene.artLib || []).length + 1);
          setScene(Object.assign({}, scene, { artLib: (scene.artLib || []).concat([{ id: 'a' + (++uid), title: title, src: src, widthIn: Math.round(wIn), heightIn: Math.round(hIn), price: '' }]) }));
          addPiece({ title: title, src: src, wIn: wIn, hIn: hIn, fit: 'stretch' });
        }
        if (S.ui.drawer) buildDrawerBody();
      };
      wvBlobs.putDataUrl(url).then(function (r) {
        S.blobKey[r.url] = r.key;
        finish(r.url);
      }).catch(function () { finish(url); });  // no IDB: keep today's data-URL behaviour
    });
  }

  // ---- sheets: adjust / frame / export / more --------------------------------

  function buildSheets() {
    // Only the two modal surfaces stay sheets: the long-press context menu and the
    // calibrate prompt. Everything else lives in the row-2 tool panel now.
    makeSheet('calibrate', 'CALIBRATE', buildCalibrate, function () { return S.calib ? String(S.calib.pts.length) : '0'; });
    makeSheet('context', 'PIECE', buildContext, function () { return S.sel || '-'; });
  }

  function setPiecePatch(patch) {
    var p = selPiece();
    if (p) setScene(wvScene.setPiece(S.scene, p.id, patch));
  }
  function sceneSet(patch) { setScene(Object.assign({}, S.scene, patch)); }

  function buildWallSize(b) {
    var s = S.scene;
    var wrow = row(b);
    var step = function (d) {
      sceneSet({ widthFt: cl(Math.round((s.widthFt + d) * 4) / 4, 1, 80) });
      rebuildSheet();
    };
    btn('\u2212', function () { step(-0.5); }, wrow, { style: { minWidth: '54px' } });
    var val = elem('button', {
      appearance: 'none', flex: '1 1 auto', background: 'none', border: '1px solid rgba(255,255,255,.18)',
      color: INK, font: '600 14px ' + MONO, minHeight: '44px', cursor: 'pointer',
    }, wrow);
    val.textContent = wvFmtFt(wallW()) + ' wide';
    val.addEventListener('click', function () {
      var v = prompt('Wall width in feet', String(Math.round(s.widthFt * 100) / 100));
      if (v && Number(v) > 0) { sceneSet({ widthFt: cl(Number(v), 1, 80) }); rebuildSheet(); }
    });
    btn('+', function () { step(0.5); }, wrow, { style: { minWidth: '54px' } });
    btn('CALIBRATE AGAINST SOMETHING IN THE PHOTO', function () { startCalibrate(); }, b, { style: { width: '100%', minHeight: '46px', font: '600 10px ' + MONO } });
    var note = elem('div', { font: '400 10px ' + MONO, color: INK3, padding: '8px 0 2px' }, b);
    note.textContent = 'Wall \u2248 ' + wvFmtFt(wallW()) + ' \u00d7 ' + wvFmtFt(wallH()) + (s.wall.calibrated ? ' \u00b7 calibrated' : '');
  }

  function buildSceneLight(b) {
    chipSlider(b, [
      { label: 'Light from', min: 0, max: 359, step: 1, reset: 315, get: function () { return S.scene.lightAngle; }, set: function (v) { sceneSet({ lightAngle: Math.round(v) }); }, fmt: function (v) { return Math.round(v) + '\u00B0'; } },
      { label: 'Elevation', min: 10, max: 85, step: 1, reset: 55, get: function () { return S.scene.lightElev; }, set: function (v) { sceneSet({ lightElev: Math.round(v) }); }, fmt: function (v) { return Math.round(v) + '\u00B0'; } },
      { label: 'Softness', min: 0, max: 100, step: 1, reset: 50, get: function () { return S.scene.lightSoft; }, set: function (v) { sceneSet({ lightSoft: Math.round(v) }); }, fmt: function (v) { return Math.round(v) + '%'; } },
    ]);
  }

  function buildAmbience(b) {
    var arow = row(b);
    [['none', 'NONE'], ['window', 'WINDOW'], ['spot', 'SPOT']].forEach(function (a) {
      btn(a[1], function () { sceneSet({ amb: a[0] }); rebuildSheet(); }, arow, { active: S.scene.amb === a[0], flex: '1 1 0', style: { padding: '0 4px' } });
    });
    chipSlider(b, [{ label: 'Strength', min: 0, max: 100, step: 1, reset: 45, get: function () { return S.scene.lightStrength; }, set: function (v) { sceneSet({ lightStrength: Math.round(v) }); }, fmt: function (v) { return Math.round(v) + '%'; } }]);
  }

  function buildStudioLight(b) {
    var targets = [['scene', 'EVERYTHING'], ['artwork', 'ARTWORK'], ['background', 'WALL']];
    var trow = row(b, { flexWrap: 'wrap' });
    targets.forEach(function (t) {
      btn(t[1], function () { S.ui.lightTarget = t[0]; rebuildSheet(); }, trow, { active: S.ui.lightTarget === t[0], flex: '1 1 30%', style: { minHeight: '42px', padding: '0 6px', font: '600 9.5px ' + MONO } });
    });
    var lt = S.ui.lightTarget;
    var gk = lt === 'background' ? ['bgWarmth', 'bgExposure'] : lt === 'artwork' ? ['sceneWarmth', 'sceneExposure'] : ['allWarmth', 'allExposure'];
    chipSlider(b, [
      { label: 'Warmth', min: -100, max: 100, step: 1, get: function () { return S.scene[gk[0]]; }, set: function (v) { var o = {}; o[gk[0]] = Math.round(v); sceneSet(o); } },
      { label: 'Exposure', min: -100, max: 100, step: 1, get: function () { return S.scene[gk[1]]; }, set: function (v) { var o = {}; o[gk[1]] = Math.round(v); sceneSet(o); } },
    ]);
    var mrow = row(b);
    btn('MATCH ROOM', matchRoom, mrow, { flex: '1 1 auto' });
    btn('RESET', function () {
      sceneSet({ lightAngle: 315, lightElev: 55, lightSoft: 50, lightStrength: 45, amb: 'none', allWarmth: 0, allExposure: 0, sceneWarmth: 0, sceneExposure: 0, bgWarmth: 0, bgExposure: 0 });
      rebuildSheet();
    }, mrow);
  }

  function buildImageAdjust(b) {
    if (!proOn()) {
      var w0 = elem('div', { font: '400 10.5px ' + MONO, color: INK3, padding: '2px 0 10px', lineHeight: 1.6 }, b);
      w0.textContent = 'Image adjustments are a Pro Studio tool.';
      btn('TURN ON PRO STUDIO', function () { setMode('pro'); rebuildSheet(); }, b, { style: { width: '100%' } });
      return;
    }
    var scopes = [['wall', 'WALL'], ['scene', 'BOTH'], ['piece', 'PIECE']];
    var srow = row(b);
    scopes.forEach(function (sc) {
      btn(sc[1], function () { S.ui.imgScope = sc[0]; rebuildSheet(); }, srow, { active: S.ui.imgScope === sc[0], flex: '1 1 0', style: { padding: '0 6px' } });
    });
    var selArt = selPiece() && selPiece().kind !== 'object' ? selPiece() : null;
    if (S.ui.imgScope === 'piece' && !selArt) {
      var w = elem('div', { font: '400 10.5px ' + MONO, color: INK3, padding: '2px 0 10px' }, b);
      w.textContent = 'Select a piece to adjust it.';
      return;
    }
    var getAdj = function () {
      if (S.ui.imgScope === 'piece') return adjGet(selPiece() && selPiece().adjust);
      return adjGet(S.ui.imgScope === 'wall' ? S.scene.wallAdjust : S.scene.sceneAdjust);
    };
    var setAdj = function (patch) {
      if (S.ui.imgScope === 'piece') { var p = selPiece(); if (p) setScene(wvScene.setPiece(S.scene, p.id, { adjust: Object.assign(getAdj(), patch) })); }
      else if (S.ui.imgScope === 'wall') sceneSet({ wallAdjust: Object.assign(getAdj(), patch) });
      else sceneSet({ sceneAdjust: Object.assign(getAdj(), patch) });
    };
    var prow = elem('div', { display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '8px' }, b);
    IMG_PRESETS.forEach(function (pr) {
      btn(pr.label, function () { setAdj(Object.assign({}, pr.adj)); rebuildSheet(); }, prow, {
        active: adjEq(getAdj(), pr.adj), style: { minHeight: '38px', padding: '0 12px', font: '600 9.5px ' + MONO },
      });
    });
    chipSlider(b, ['exposure', 'contrast', 'saturation', 'warmth', 'hue'].map(function (k) {
      return {
        label: k.charAt(0).toUpperCase() + k.slice(1), min: k === 'hue' ? -180 : -100, max: k === 'hue' ? 180 : 100, step: 1,
        get: function () { return getAdj()[k]; },
        set: function (v) { var o = {}; o[k] = Math.round(v); setAdj(o); },
      };
    }));
  }

  function noPieceNote(b) {
    var e = elem('div', { font: '400 11px ' + MONO, color: INK3, padding: '12px 0 20px' }, b);
    e.textContent = 'Select a piece on the wall first.';
  }

  function buildPieceSize(b) {
    var p = selPiece();
    if (!p) return noPieceNote(b);
    chipSlider(b, [
      { label: 'Width', min: 6, max: 300, step: 1, reset: p.origWIn, get: function () { var q = selPiece(); return q ? q.wIn : 0; }, set: function (v) { setScene(wvScene.setPieceWidth(S.scene, p.id, v)); }, fmt: function (v) { return Math.round(v) + '\u2033'; } },
      { label: 'Height', min: 6, max: 300, step: 1, reset: p.origHIn, get: function () { var q = selPiece(); return q ? q.hIn : 0; }, set: function (v) { setScene(wvScene.setPieceHeight(S.scene, p.id, v)); }, fmt: function (v) { return Math.round(v) + '\u2033'; } },
    ]);
    var srow = row(b);
    var sz = elem('div', { font: '400 10px ' + MONO, color: INK3, flex: '1 1 auto' }, srow);
    sz.textContent = wvFmtWH(p.wIn, p.hIn);
    btn(p.sizeLocked === false ? 'RATIO: FREE' : 'RATIO: LOCKED', function () { setPiecePatch({ sizeLocked: p.sizeLocked === false }); rebuildSheet(); }, srow, { style: { minHeight: '40px', font: '600 9.5px ' + MONO } });
    btn('\u21BA', function () { setScene(wvScene.resetPieceSize(S.scene, p.id)); rebuildSheet(); }, srow, { style: { minHeight: '40px' } });
  }

  function buildPieceFrame(b) {
    var p = selPiece();
    if (!p) return noPieceNote(b);
    if (p.kind === 'object') {
      var e = elem('div', { font: '400 10.5px ' + MONO, color: INK3, padding: '8px 0 14px' }, b);
      e.textContent = 'Objects are not framed.';
      return;
    }
    var frow = row(b, { flexWrap: 'wrap' });
    [['none', 'NONE'], ['float', 'FLOAT'], ['metal', 'METAL'], ['wood', 'WOOD']].forEach(function (f) {
      var active = (p.frame ? p.frame.profile : 'none') === f[0];
      btn(f[1], function () { setScene(wvScene.setFrameProfile(S.scene, p.id, f[0])); rebuildSheet(); }, frow, { active: active, flex: '1 1 22%', style: { padding: '0 6px', font: '600 10px ' + MONO } });
    });
    if (p.frame && p.frame.profile !== 'none') {
      var def = FRAME_PROFILES[p.frame.profile];
      label('FINISH', b, { padding: '4px 0 6px' });
      swatchRow(def.finishes, function () { return selPiece().frame.color; }, function (hex) { setScene(wvScene.updateFrame(S.scene, p.id, { color: hex })); }, b);
      var items = [{ label: 'Face', min: def.faceMin, max: def.faceMax, step: 0.125, reset: def.face, get: function () { return selPiece().frame.faceIn; }, set: function (v) { setScene(wvScene.updateFrame(S.scene, p.id, { faceIn: v })); }, fmt: function (v) { return v.toFixed(2) + '\u2033'; } }];
      if (p.frame.profile === 'float') {
        items.push({ label: 'Gap', min: 0, max: 1.5, step: 0.05, reset: 0.35, get: function () { return selPiece().frame.gapIn == null ? 0.35 : selPiece().frame.gapIn; }, set: function (v) { setScene(wvScene.updateFrame(S.scene, p.id, { gapIn: v })); }, fmt: function (v) { return v.toFixed(2) + '\u2033'; } });
      } else {
        items.push({ label: 'Mat', min: 0, max: 6, step: 0.25, reset: 2, get: function () { return selPiece().frame.matIn || 0; }, set: function (v) { setScene(wvScene.updateFrame(S.scene, p.id, { matIn: v })); }, fmt: function (v) { return v.toFixed(2) + '\u2033'; } });
      }
      chipSlider(b, items);
      if (p.frame.profile !== 'float') {
        label('MAT COLOR', b, { padding: '2px 0 6px' });
        swatchRow(MAT_COLORS, function () { return selPiece().frame.matColor; }, function (hex) { setScene(wvScene.updateFrame(S.scene, p.id, { matColor: hex })); }, b);
        toggleCtl('Double mat', function () { return !!selPiece().frame.matDouble; }, function (v) { setScene(wvScene.updateFrame(S.scene, p.id, { matDouble: v })); }, b);
      }
    }
  }

  function buildPieceWarp(b) {
    var p = selPiece();
    if (!p) return noPieceNote(b);
    var prow2 = row(b, { flexWrap: 'wrap' });
    btn(p.perspOn ? 'WARP: ON' : 'WARP', function () { setScene(wvScene.togglePersp(S.scene, p.id)); S.warp = !p.perspOn; rebuildSheet(); }, prow2, { active: !!p.perspOn });
    if (p.persp) {
      btn('STRETCH', function () { setScene(wvScene.togglePerspStretch(S.scene, p.id)); rebuildSheet(); }, prow2, { active: !!p.perspStretch });
      btn('LOCK', function () { setScene(wvScene.togglePerspMirror(S.scene, p.id)); rebuildSheet(); }, prow2, { active: !!p.perspMirror });
      btn('RESET', function () { setScene(wvScene.resetPersp(S.scene, p.id)); }, prow2);
    }
    var n = elem('div', { font: '400 10px ' + MONO, color: INK3, padding: '4px 0 2px', lineHeight: 1.6 }, b);
    n.textContent = p.perspOn ? 'Drag the corner handles on the wall to shape the perspective.' : 'Turn warp on to drag the corners of this piece.';
  }

  function buildPieceEdge(b) {
    var p = selPiece();
    if (!p) return noPieceNote(b);
    if (!p.perspOn || p.kind === 'object') {
      var e = elem('div', { font: '400 10.5px ' + MONO, color: INK3, padding: '8px 0 10px', lineHeight: 1.6 }, b);
      e.textContent = p.kind === 'object' ? 'Objects have no canvas edge.' : 'The canvas edge shows once warp is on.';
      if (p.kind !== 'object') btn('TURN ON WARP', function () { setScene(wvScene.togglePersp(S.scene, p.id)); rebuildSheet(); }, b, { style: { width: '100%' } });
      return;
    }
    var erow = row(b);
    ['left', 'right'].forEach(function (side) {
      btn(side.toUpperCase(), function () { setPiecePatch({ edgeSide: side }); rebuildSheet(); }, erow, { active: (p.edgeSide || 'left') === side, flex: '1 1 0' });
    });
    chipSlider(b, [
      { label: 'Thickness', min: 0, max: 20, step: 1, reset: 12, get: function () { var q = selPiece(); return q.edgeThickness == null ? 12 : q.edgeThickness; }, set: function (v) { setPiecePatch({ edgeThickness: Math.round(v) }); }, fmt: function (v) { return Math.round(v) + 'px'; } },
      { label: 'Shadow', min: 0, max: 100, step: 1, reset: 60, get: function () { var q = selPiece(); return q.edgeShadowOpacity == null ? 60 : q.edgeShadowOpacity; }, set: function (v) { setPiecePatch({ edgeShadowOpacity: Math.round(v) }); }, fmt: function (v) { return Math.round(v) + '%'; } },
      { label: 'Soften', min: 0, max: 20, step: 1, reset: 6, get: function () { var q = selPiece(); return q.edgeShadowBlur == null ? 6 : q.edgeShadowBlur; }, set: function (v) { setPiecePatch({ edgeShadowBlur: Math.round(v) }); }, fmt: function (v) { return Math.round(v) + 'px'; } },
    ]);
    toggleCtl('Edge shadow', function () { var q = selPiece(); return q.edgeShadowOn !== false; }, function (v) { setPiecePatch({ edgeShadowOn: v }); }, b);
  }

  function buildPieceArrange(b) {
    var p = selPiece();
    if (!p) return noPieceNote(b);
    if (p.kind === 'object') {
      chipSlider(b, [
        { label: 'Rotation', min: -180, max: 180, step: 1, get: function () { return selPiece().rot || 0; }, set: function (v) { setPiecePatch({ rot: Math.round(v) }); }, fmt: function (v) { return Math.round(v) + '\u00B0'; } },
        { label: 'Shadow', min: 0, max: 60, step: 1, reset: 28, get: function () { var q = selPiece(); return q.objShadowOpacity == null ? 28 : q.objShadowOpacity; }, set: function (v) { setPiecePatch({ objShadowOpacity: Math.round(v), objShadowOn: true }); }, fmt: function (v) { return Math.round(v) + '%'; } },
        { label: 'Sh. angle', min: -180, max: 180, step: 1, get: function () { var q = selPiece(); return q.objShadowAngle == null ? 0 : q.objShadowAngle; }, set: function (v) { setPiecePatch({ objShadowAngle: Math.round(v) }); }, fmt: function (v) { return Math.round(v) + '\u00B0'; } },
        { label: 'Sh. soft', min: 0, max: 100, step: 1, reset: 40, get: function () { var q = selPiece(); return q.objShadowSoft == null ? 40 : q.objShadowSoft; }, set: function (v) { setPiecePatch({ objShadowSoft: Math.round(v) }); }, fmt: function (v) { return Math.round(v) + '%'; } },
      ]);
      toggleCtl('Cast shadow', function () { return selPiece().objShadowOn !== false; }, function (v) { setPiecePatch({ objShadowOn: v }); }, b);
    } else {
      chipSlider(b, [
        { label: 'Opacity', min: 5, max: 100, step: 1, reset: 100, get: function () { var q = selPiece(); return q.opacity == null ? 100 : q.opacity; }, set: function (v) { setPiecePatch({ opacity: Math.round(v) }); }, fmt: function (v) { return Math.round(v) + '%'; } },
        { label: 'Shadow', min: 0, max: 60, step: 1, reset: 28, get: function () { var q = selPiece(); return q.shadowOpacity == null ? 28 : q.shadowOpacity; }, set: function (v) { setPiecePatch({ shadowOpacity: Math.round(v), shadowOn: true }); }, fmt: function (v) { return Math.round(v) + '%'; } },
      ]);
      toggleCtl('Cast shadow', function () { return selPiece().shadowOn !== false; }, function (v) { setPiecePatch({ shadowOn: v }); }, b);
      toggleCtl('Glass glare', function () { return !!selPiece().glass; }, function (v) { setPiecePatch({ glass: v }); }, b);
    }
    var lrow = row(b, { flexWrap: 'wrap' });
    btn('BRING FORWARD', function () { setScene(wvScene.moveLayer(S.scene, p.id, 1)); }, lrow, { flex: '1 1 auto', style: { font: '600 9.5px ' + MONO } });
    btn('SEND BACK', function () { setScene(wvScene.moveLayer(S.scene, p.id, -1)); }, lrow, { flex: '1 1 auto', style: { font: '600 9.5px ' + MONO } });
    var arow2 = row(b, { flexWrap: 'wrap' });
    if (p.kind === 'object') btn('FLIP', function () { setPiecePatch({ flip: !p.flip }); rebuildSheet(); }, arow2, { active: !!p.flip });
    btn(p.locked ? 'UNLOCK' : 'LOCK', function () { setPiecePatch({ locked: !p.locked }); rebuildSheet(); }, arow2, { active: !!p.locked });
    btn('DUPLICATE', function () {
      var r = wvScene.duplicate(S.scene, p.id, { dims: S.dims, id: 'p' + (++uid) + Date.now(), insertAfter: true, deep: true, unlock: true });
      S.sel = r.id;
      setScene(r.scene);
      rebuildSheet();
    }, arow2, { flex: '1 1 auto' });
    btn('REMOVE', function () { setScene(wvScene.removePiece(S.scene, p.id)); S.sel = null; S.warp = false; rebuildSheet(); }, arow2);
    if (p.kind !== 'object') {
      var n2 = elem('div', { font: '400 10px ' + MONO, color: INK3, padding: '6px 0 2px' }, b);
      n2.textContent = 'Flip and rotate are available on objects.';
    }
  }

  function buildExportPreset(b) {
    var prow = row(b);
    [['web', 'WEB'], ['print', 'PRINT'], ['square', 'SQUARE'], ['social45', '4:5']].forEach(function (e) {
      btn(e[1], function () { S.ui.exportPreset = e[0]; rebuildSheet(); }, prow, { active: S.ui.exportPreset === e[0], flex: '1 1 0', style: { padding: '0 4px', font: '600 10px ' + MONO } });
    });
    var note = elem('div', { font: '400 10px ' + MONO, color: INK3, padding: '2px 0 8px' }, b);
    note.textContent = exportSizeNote();
    if (S.ui.exportPreset === 'square' || S.ui.exportPreset === 'social45') {
      chipSlider(b, [{ label: 'Reframe', min: 0, max: 1, step: 0.01, reset: 0.5, get: function () { return S.ui.exportCropX; }, set: function (v) { S.ui.exportCropX = v; }, fmt: function (v) { return Math.round(v * 100) + '%'; } }]);
    }
  }

  function buildExportFormat(b) {
    var frow = row(b);
    [['png', 'PNG'], ['jpeg', 'JPEG'], ['pdf', 'PDF']].forEach(function (f) {
      btn(f[1], function () { S.ui.exportFormat = f[0]; rebuildSheet(); }, frow, { active: S.ui.exportFormat === f[0], flex: '1 1 0' });
    });
    toggleCtl('Add caption bar (title & size)', function () { return S.ui.exportCaption; }, function (v) { S.ui.exportCaption = v; }, b);
    toggleCtl('Annotate wall dimensions', function () { return S.ui.annotate; }, function (v) { S.ui.annotate = v; sceneSet({ annotate: v }); }, b);
  }

  function buildExportSave(b) {
    var note = elem('div', { font: '400 10px ' + MONO, color: INK3, padding: '2px 0 8px' }, b);
    note.textContent = exportSizeNote() + ' \u00b7 ' + S.ui.exportFormat.toUpperCase();
    btn('DOWNLOAD ' + (S.ui.exportFormat === 'jpeg' ? 'JPEG' : S.ui.exportFormat.toUpperCase()), download, b, { solid: true, style: { width: '100%', minHeight: '52px' } });
    var r2 = row(b, { marginTop: '8px' });
    btn('SHARE IMAGE', shareImage, r2, { flex: '1 1 0' });
    btn('COPY LINK', copyShareLink, r2, { flex: '1 1 0' });
  }

  function buildProToggle(b) {
    btn(S.mode === 'pro' ? 'PRO STUDIO: ON' : 'PRO STUDIO: OFF', function () { setMode(S.mode === 'pro' ? 'advanced' : 'pro'); rebuildSheet(); }, b, { active: S.mode === 'pro', style: { width: '100%', minHeight: '48px' } });
    var n = elem('div', { font: '400 10px ' + MONO, color: INK3, padding: '8px 0 2px', lineHeight: 1.6 }, b);
    n.textContent = 'Pro Studio adds the light rig, image adjustments, glass glare and cast shadows.';
  }

  function buildCalibrateTab(b) {
    var n = elem('div', { font: '400 10.5px ' + MONO, color: INK3, padding: '2px 0 10px', lineHeight: 1.6 }, b);
    n.textContent = 'Tap two points a known distance apart on the wall, then type the real distance.';
    btn('START CALIBRATION', function () { startCalibrate(); }, b, { style: { width: '100%', minHeight: '48px' } });
    var w = elem('div', { font: '400 10px ' + MONO, color: INK3, padding: '8px 0 2px' }, b);
    w.textContent = 'Wall \u2248 ' + wvFmtFt(wallW()) + ' \u00d7 ' + wvFmtFt(wallH()) + (S.scene.wall.calibrated ? ' \u00b7 calibrated' : ' \u00b7 not calibrated');
  }

  function buildMeasureTab(b) {
    btn(S.measuring ? 'MEASURE: ON' : 'MEASURE', function () { toggleMeasure(); rebuildSheet(); }, b, { active: S.measuring, style: { width: '100%', minHeight: '48px' } });
    var n = elem('div', { font: '400 10px ' + MONO, color: INK3, padding: '8px 0 6px', lineHeight: 1.6 }, b);
    n.textContent = S.measures.length ? S.measures.length + ' measurement' + (S.measures.length === 1 ? '' : 's') + ' on the wall.' : 'Drag between two points on the wall to measure.';
    if (S.measures.length) {
      var mr = row(b);
      btn('CLEAR LAST', function () { S.measures = S.measures.slice(0, -1); scheduleRender(); rebuildSheet(); }, mr, { flex: '1 1 0' });
      btn('CLEAR ALL', function () { S.measures = []; scheduleRender(); rebuildSheet(); }, mr, { flex: '1 1 0' });
    }
  }

  function buildBackup(b) {
    var br = row(b);
    btn('SAVE .JSON', saveProject, br, { flex: '1 1 0' });
    btn('OPEN .JSON', openProject, br, { flex: '1 1 0' });
    var n = elem('div', { font: '400 10px ' + MONO, color: INK3, padding: '0 0 6px' }, b);
    n.textContent = 'Auto-saves in this browser. Photos are stored on-device.';
  }

  function buildDevice(b) {
    btn('DESKTOP SITE', function () { wvView.switchTo('desktop'); }, b, { style: { width: '100%', minHeight: '48px' } });
    var dn = elem('div', { font: '400 10px ' + MONO, color: INK3, padding: '8px 0 0', lineHeight: 1.6 }, b);
    dn.textContent = 'Remembered on this device. The full desktop tool, best on a large screen.';
  }

  function buildLayers(b) {
    var s = S.scene;
    if (!s.pieces.length) {
      var e = elem('div', { font: '400 11px ' + MONO, color: INK3, padding: '12px 0 20px' }, b);
      e.textContent = 'Nothing on the wall yet.';
      return;
    }
    s.pieces.slice().reverse().forEach(function (p) {
      var r = elem('div', { display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 0', borderTop: HAIR }, b);
      var im = elem('img', { width: '38px', height: '38px', objectFit: 'contain', flex: '0 0 38px' }, r);
      im.src = p.src;
      im.alt = '';
      var t = elem('button', {
        appearance: 'none', background: 'none', border: 'none', color: p.id === S.sel ? INK : INK2, textAlign: 'left',
        font: '400 11px ' + MONO, flex: '1 1 auto', minHeight: '44px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer',
      }, r);
      t.textContent = p.title || 'Piece';
      t.addEventListener('click', function () { S.sel = p.id; scheduleRender(); rebuildSheet(); });
      btn('\u25B2', function () { setScene(wvScene.moveLayer(S.scene, p.id, 1)); rebuildSheet(); }, r, { style: { minHeight: '40px', padding: '0 10px' } });
      btn('\u25BC', function () { setScene(wvScene.moveLayer(S.scene, p.id, -1)); rebuildSheet(); }, r, { style: { minHeight: '40px', padding: '0 10px' } });
      btn(p.hidden ? 'SHOW' : 'HIDE', function () { setScene(wvScene.setPiece(S.scene, p.id, { hidden: !p.hidden })); rebuildSheet(); }, r, { style: { minHeight: '40px', padding: '0 8px', font: '600 9px ' + MONO } });
      btn('\u2715', function () { setScene(wvScene.removePiece(S.scene, p.id)); if (S.sel === p.id) S.sel = null; rebuildSheet(); }, r, { style: { minHeight: '40px', padding: '0 10px' } });
    });
    elem('div', { height: '10px' }, b);
  }

  function buildContact(b) {
    var intro = elem('div', { font: '400 11.5px ' + MONO, color: INK2, lineHeight: 1.6, padding: '4px 0 10px' }, b);
    intro.textContent = 'Commission enquiry \u2014 tell ' + (WV.brand.name || 'the artist') + ' about the wall and the piece you have in mind.';
    var fields = {};
    [['name', 'Your name'], ['email', 'Email'], ['size', 'Wall / piece size']].forEach(function (f) {
      var i = elem('input', {
        width: '100%', boxSizing: 'border-box', minHeight: '48px', padding: '0 12px', marginBottom: '8px',
        background: 'rgba(255,255,255,.06)', border: HAIR, color: INK, font: '400 13px ' + MONO,
      }, b);
      i.placeholder = f[1];
      if (f[0] === 'email') i.type = 'email';
      fields[f[0]] = i;
    });
    var msg = elem('textarea', {
      width: '100%', boxSizing: 'border-box', minHeight: '110px', padding: '12px', marginBottom: '10px',
      background: 'rgba(255,255,255,.06)', border: HAIR, color: INK, font: '400 13px ' + MONO, resize: 'none',
    }, b);
    msg.placeholder = 'Message';
    fields.message = msg;
    var attach = { on: true };
    toggleCtl('Attach this mockup (downloads with your message)', function () { return attach.on; }, function (v) { attach.on = v; }, b);
    btn('SEND ENQUIRY', function () {
      var body = [fields.message.value, '', 'Wall / piece: ' + fields.size.value, 'Wall \u2248 ' + wvFmtFt(wallW()) + ' \u00d7 ' + wvFmtFt(wallH())].join('\n');
      if (attach.on) download();
      location.href = 'mailto:' + (CONTACT_EMAIL || '') + '?subject=' + encodeURIComponent('Commission enquiry \u2014 ' + (fields.name.value || 'Wall visualizer'))
        + '&body=' + encodeURIComponent(body);
    }, b, { solid: true, style: { width: '100%', minHeight: '52px' } });
    var links = row(b, { marginTop: '10px', flexWrap: 'wrap' });
    if (INSTAGRAM_URL) btn('INSTAGRAM', function () { window.open(INSTAGRAM_URL, '_blank'); }, links, { flex: '1 1 auto' });
    if (CONTACT_EMAIL) btn('EMAIL', function () { location.href = 'mailto:' + CONTACT_EMAIL; }, links, { flex: '1 1 auto' });
    elem('div', { height: '10px' }, b);
  }

  function buildContext(b) {
    var p = selPiece();
    if (!p) return;
    [
      ['DUPLICATE', function () { var r = wvScene.duplicate(S.scene, p.id, { dims: S.dims, id: 'p' + (++uid) + Date.now(), insertAfter: true, deep: true, unlock: true }); S.sel = r.id; setScene(r.scene); }],
      ['BRING FORWARD', function () { setScene(wvScene.moveLayer(S.scene, p.id, 1)); }],
      ['SEND BACK', function () { setScene(wvScene.moveLayer(S.scene, p.id, -1)); }],
      [p.locked ? 'UNLOCK' : 'LOCK', function () { setScene(wvScene.setPiece(S.scene, p.id, { locked: !p.locked })); }],
      ['REMOVE', function () { setScene(wvScene.removePiece(S.scene, p.id)); S.sel = null; S.warp = false; }],
    ].forEach(function (r) {
      var bt = elem('button', {
        appearance: 'none', background: 'none', border: 'none', borderTop: HAIR, width: '100%',
        color: INK, font: '600 12px ' + MONO, letterSpacing: '.08em', textAlign: 'left',
        padding: '0 4px', minHeight: '54px', cursor: 'pointer',
      }, b);
      bt.textContent = r[0];
      bt.addEventListener('click', function () { r[1](); closeSheet(); scheduleRender(); });
    });
    elem('div', { height: '10px' }, b);
  }

  // ---- pro tools -------------------------------------------------------------

  function setMode(m) {
    S.mode = m;
    try { localStorage.setItem('aw_mode', m); } catch (e) {}
    sceneSet({ pro: m === 'pro' });
    scheduleRender();
  }
  function matchRoom() {
    var wd = S.dims[S.scene.wall.src];
    if (!wd) return;
    try {
      var c = document.createElement('canvas');
      c.width = 24; c.height = 24;
      var cx = c.getContext('2d');
      cx.drawImage(wd.img, 0, 0, 24, 24);
      var data = cx.getImageData(0, 0, 24, 24).data;
      var r = 0, g = 0, bl = 0, n = data.length / 4;
      for (var i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; bl += data[i + 2]; }
      r /= n; g /= n; bl /= n;
      var lum = (0.2126 * r + 0.7152 * g + 0.0722 * bl) / 255;
      var warmth = cl(Math.round(((r - bl) / 255) * 300 * 0.6), -100, 100);
      var exposure = cl(Math.round((lum - 0.55) * 220 * 0.6), -100, 100);
      var lt = S.ui.lightTarget;
      if (lt === 'background') sceneSet({ bgWarmth: warmth, bgExposure: exposure });
      else if (lt === 'artwork') sceneSet({ sceneWarmth: warmth, sceneExposure: exposure });
      else sceneSet({ allWarmth: warmth, allExposure: exposure });
      rebuildSheet();
    } catch (err) { flashToast('Could not read the wall photo\u2019s colours.'); }
  }

  function startCalibrate() {
    S.calib = { pts: [] };
    S.measuring = false;
    closeSheet();
    flashToast('Tap two points a known distance apart on the wall.');
    scheduleRender();
  }
  function cancelCalibrate() { S.calib = null; scheduleRender(); }
  function renderCalib() {
    clear(calibLayer);
    if (!S.calib) return;
    S.calib.pts.forEach(function (pt) {
      var d = elem('div', {
        position: 'absolute', left: (pt.x * 100) + '%', top: (pt.y * 100) + '%', width: '16px', height: '16px',
        marginLeft: '-8px', marginTop: '-8px', borderRadius: '50%', border: '2px solid ' + accent(), background: 'rgba(0,0,0,.35)',
      }, calibLayer);
      d.setAttribute('data-calib', '1');
    });
    if (S.calib.pts.length === 2) {
      var a = S.calib.pts[0], b = S.calib.pts[1];
      var svg = svgEl('svg', calibLayer);
      svg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;overflow:visible;');
      var ln = svgEl('line', svg);
      ln.setAttribute('x1', a.x * S.stageW); ln.setAttribute('y1', a.y * S.stageH);
      ln.setAttribute('x2', b.x * S.stageW); ln.setAttribute('y2', b.y * S.stageH);
      ln.setAttribute('stroke', accent()); ln.setAttribute('stroke-width', '2');
    }
  }
  function buildCalibrate(b) {
    var e = elem('div', { font: '400 11.5px ' + MONO, color: INK2, lineHeight: 1.6, padding: '4px 0 10px' }, b);
    e.textContent = 'How far apart are the two points you tapped?';
    var i = elem('input', {
      width: '100%', boxSizing: 'border-box', minHeight: '52px', padding: '0 12px', marginBottom: '10px',
      background: 'rgba(255,255,255,.06)', border: HAIR, color: INK, font: '600 16px ' + MONO,
    }, b);
    i.type = 'number';
    i.inputMode = 'decimal';
    i.placeholder = WV.units === 'cm' ? 'centimetres' : 'inches';
    var r = row(b);
    btn('APPLY', function () { applyCalibration(i.value); }, r, { solid: true, flex: '1 1 0', style: { minHeight: '52px' } });
    btn('CANCEL', function () { cancelCalibrate(); closeSheet(); }, r, { style: { minHeight: '52px' } });
    setTimeout(function () { i.focus(); }, 320);
    elem('div', { height: '10px' }, b);
  }
  function applyCalibration(realVal) {
    if (!S.calib || S.calib.pts.length < 2) return;
    var realIn = Number(realVal);
    if (!realIn || realIn <= 0) { flashToast('Enter the real distance between the two points.'); return; }
    if (WV.units === 'cm') realIn = realIn / 2.54;
    var a = S.calib.pts[0], b = S.calib.pts[1];
    var distPx = Math.hypot((b.x - a.x) * S.stageW, (b.y - a.y) * S.stageH);
    if (distPx < 4) { flashToast('Those two points are too close \u2014 try again.'); return; }
    var oldWallW = wallW();
    var newWallWIn = cl(S.stageW * (realIn / distPx), 12, 12 * 80);
    var scale = newWallWIn / oldWallW;
    var next = Object.assign({}, S.scene, { widthFt: newWallWIn / 12, wall: Object.assign({}, S.scene.wall, { calibrated: true }) });
    var wallHNew = wvScene.wallHIn(next, S.dims);
    next = Object.assign({}, next, {
      pieces: next.pieces.map(function (p) {
        var sp = Object.assign({}, p, { xIn: p.xIn * scale, yIn: p.yIn * scale, wIn: p.wIn * scale, hIn: p.hIn * scale });
        return Object.assign(sp, wvClampPos(sp, newWallWIn, wallHNew));
      }),
    });
    S.calib = null;
    setScene(next);
    closeSheet();
    flashToast('Calibrated \u2014 wall \u2248 ' + wvFmtFt(newWallWIn) + ' \u00d7 ' + wvFmtFt(wallHNew) + '. Art rescaled in place.');
  }

  function toggleMeasure() {
    S.measuring = !S.measuring;
    S.measDraft = null;
    if (S.measuring) { S.calib = null; closeSheet(); flashToast('Drag between two points to measure. Tap MEASURE again to exit.'); }
    scheduleRender();
  }
  function fmtMeasureLen(inches) {
    if (WV.units === 'cm') {
      var cm = inches * 2.54;
      return cm >= 100 ? (Math.round(cm) + ' cm \u00b7 ' + (cm / 100).toFixed(2) + ' m') : (Math.round(cm) + ' cm');
    }
    return Math.round(inches) + '\u2033 \u00b7 ' + wvFmtFt(inches);
  }
  function fmtMeasureDelta(inches) {
    if (WV.units === 'cm') return Math.round(inches * 2.54) + ' cm';
    return Math.round(inches) + '\u2033';
  }
  function renderMeasures() {
    clear(measLayer);
    var all = S.measures.concat(S.measDraft ? [S.measDraft] : []);
    if (!all.length) return;
    var svg = svgEl('svg', measLayer);
    svg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;overflow:visible;');
    var ww = wallW(), wh = wallH();
    all.forEach(function (m) {
      var x1 = m.x1 * S.stageW, y1 = m.y1 * S.stageH, x2 = m.x2 * S.stageW, y2 = m.y2 * S.stageH;
      var ln = svgEl('line', svg);
      ln.setAttribute('x1', x1); ln.setAttribute('y1', y1); ln.setAttribute('x2', x2); ln.setAttribute('y2', y2);
      ln.setAttribute('stroke', '#FFF'); ln.setAttribute('stroke-width', '1.5');
      ln.setAttribute('stroke-dasharray', '6 4');
      var lenIn = Math.hypot((m.x2 - m.x1) * ww, (m.y2 - m.y1) * wh);
      var lab = elem('div', {
        position: 'absolute', left: ((m.x1 + m.x2) / 2 * 100) + '%', top: ((m.y1 + m.y2) / 2 * 100) + '%',
        transform: 'translate(-50%,-50%)', background: 'rgba(20,18,16,.9)', color: INK, padding: '3px 7px',
        font: '500 10px ' + MONO, whiteSpace: 'nowrap',
      }, measLayer);
      lab.textContent = fmtMeasureLen(lenIn);
    });
  }

  // ---- export / share / backup -----------------------------------------------

  function exportScene() {
    return Object.assign({}, S.scene, {
      pro: S.mode === 'pro',
      annotate: S.ui.annotate,
      exportCaption: S.ui.exportCaption,
      exportCropX: S.ui.exportCropX,
    });
  }
  function exportCtx() {
    return {
      dims: S.dims, fullDims: S.fullDims, frameCache: S.frameCache, cacheScope: 'export',
      accent: accent(), fmtMeasureLen: fmtMeasureLen, fmtMeasureDelta: fmtMeasureDelta,
    };
  }
  function exportSizeNote() {
    if (S.ui.exportPreset === 'print') {
      var w = cl(Math.round(wallW() * 300), 1600, 4000);
      return 'PRINT \u00b7 ' + w + 'px wide \u00b7 ~' + Math.round(w / wallW()) + ' dpi at wall size';
    }
    if (S.ui.exportPreset === 'square') return 'SQUARE 1:1 \u00b7 use Reframe to pan the crop';
    if (S.ui.exportPreset === 'social45') return 'PORTRAIT 4:5 \u00b7 use Reframe to pan the crop';
    return 'WEB \u00b7 1600px wide';
  }
  function buildExportCanvas() {
    return wvExport.buildCanvas(exportScene(), exportCtx(), { preset: S.ui.exportPreset, clean: false });
  }
  function download() {
    var c = buildExportCanvas();
    if (!c) { flashToast('The wall photo is still loading.'); return; }
    var fmt = S.ui.exportFormat;
    var base = 'wall-mockup' + (S.ui.exportPreset !== 'web' ? '-' + S.ui.exportPreset : '');
    var finish = function (blob, ext) {
      if (!blob) { flashToast('This export was too large for the browser \u2014 try a smaller size.'); return; }
      var u = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = u;
      a.download = base + '.' + ext;
      a.click();
      setTimeout(function () { URL.revokeObjectURL(u); }, 5000);
    };
    // §7 note 2: print is a one-shot — release the canvas before anything else renders.
    if (fmt === 'pdf') { wvCanvasToPdfBlob(c).then(function (b) { finish(b, 'pdf'); }); return; }
    if (fmt === 'jpeg') { c.toBlob(function (b) { finish(b, 'jpg'); }, 'image/jpeg', 0.92); return; }
    c.toBlob(function (b) { finish(b, 'png'); }, 'image/png');
  }
  function shareImage() {
    var c = buildExportCanvas();
    if (!c) return;
    c.toBlob(function (blob) {
      if (!blob) return;
      var file = new File([blob], 'wall-mockup.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: 'Wall mockup' }).catch(function () {});
      else download();
    }, 'image/png');
  }
  // Self-contained payload: idb: keys expand back to data URLs for links and .json backups.
  function portableSession() {
    var stored = toStored(S.scene);
    var keys = [];
    mapSceneSrcs(stored, function (src) { if (wvBlobs.isKey(src) && keys.indexOf(src) === -1) keys.push(src); return src; });
    return Promise.all(keys.map(function (k) { return wvBlobs.toDataUrl(k); })).then(function (urls) {
      var map = {};
      keys.forEach(function (k, i) { if (urls[i]) map[k] = urls[i]; });
      var scene = mapSceneSrcs(stored, function (src) { return map[src] || src; });
      return wvScene.serialize(Object.assign({}, scene, { sel: S.sel, cropId: null }), { mode: S.mode });
    });
  }
  function hasUploads() {
    var isData = function (v) { return typeof v === 'string' && (v.indexOf('data:') === 0 || v.indexOf('blob:') === 0); };
    var found = false;
    mapSceneSrcs(S.scene, function (src) { if (isData(src)) found = true; return src; });
    return found;
  }
  function copyShareLink() {
    if (hasUploads()) {
      saveProject();
      flashToast('This scene uses uploaded photos \u2014 saved a project file to share instead.');
      return;
    }
    portableSession().then(function (payload) {
      var code = wvScene.encodeShare(payload);
      if (!code) { flashToast('Could not build a link for this scene.'); return; }
      var url = location.origin + location.pathname + location.search + '#s=' + code;
      try { history.replaceState(null, '', '#s=' + code); } catch (e) {}
      var done = function () { flashToast('Link copied \u2014 anyone who opens it sees this exact wall.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done).catch(function () { flashToast('Link is in the address bar \u2014 copy it to share.'); });
      else done();
    });
  }
  function saveProject() {
    portableSession().then(function (payload) {
      var blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      var u = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = u;
      a.download = 'wall-project.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(u); }, 5000);
    });
  }
  function openProject() {
    fileCb = null;
    var i = document.createElement('input');
    i.type = 'file';
    i.accept = 'application/json,.json';
    i.addEventListener('change', function () {
      var f = i.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var patch = wvScene.deserialize(JSON.parse(r.result));
          if (!patch) { flashToast('That file is not a wall project.'); return; }
          loadPatch(patch);
          flashToast('Project opened.');
        } catch (e) { flashToast('Could not read that file.'); }
      };
      r.readAsText(f);
    });
    i.click();
  }
  function loadPatch(patch) {
    var sel = patch.sel || null;
    delete patch.sel;
    delete patch.cropId;
    var scene = Object.assign({}, S.scene, patch);
    fromStored(scene).then(function (resolved) {
      S.scene = resolved;
      S.scene.pro = S.mode === 'pro';
      S.sel = sel;
      S.warp = false;
      S.frameCache = {};
      preloadScene(S.scene);
      S.hist = []; S.histIdx = -1;
      pushHist();
      scheduleRender();
      autosave();
      if (S.ui.drawer) buildDrawerBody();
    });
  }

  // ---- gestures --------------------------------------------------------------

  var LONG_MS = 500, TAP_MS = 250, TAP_PX = 8, MOVE_PX = 10, CORNER_PX = 30;
  var lpTimer = null;

  function stagePt(e) {
    var r = stage.getBoundingClientRect();
    var v = S.view;
    return { x: (e.clientX - r.left - v.x) / v.z, y: (e.clientY - r.top - v.y) / v.z };
  }

  // ---- view zoom / pan (phase 3) ---------------------------------------------
  // View-only: never written to the scene, never exported, never persisted.

  var VIEW_MAX = 4, DTAP_MS = 280, DTAP_PX = 32;
  var tapTimer = null, lastTap = { t: 0, x: 0, y: 0 };

  function clampView() {
    var v = S.view;
    if (v.z <= 1) { v.z = 1; v.x = 0; v.y = 0; return; }
    v.x = cl(v.x, S.stageW * (1 - v.z), 0);
    v.y = cl(v.y, S.stageH * (1 - v.z), 0);
  }
  function applyView(animate) {
    if (!stageInner) return;
    clampView();
    var v = S.view;
    stageInner.style.transition = animate ? 'transform 200ms cubic-bezier(.32,.72,0,1)' : 'none';
    stageInner.style.transform = v.z === 1 && !v.x && !v.y ? '' : 'translate(' + v.x + 'px,' + v.y + 'px) scale(' + v.z + ')';
  }
  function zoomAt(z, sx, sy, animate) {
    var v = S.view;
    var cxp = (sx - v.x) / v.z, cyp = (sy - v.y) / v.z;   // content point under the finger
    v.z = cl(z, 1, VIEW_MAX);
    v.x = sx - cxp * v.z;
    v.y = sy - cyp * v.z;
    applyView(animate);
  }
  function resetView(animate) {
    S.view.z = 1; S.view.x = 0; S.view.y = 0;
    applyView(animate);
  }
  function onDoubleTap(sx, sy) {
    if (S.view.z > 1) resetView(true);
    else zoomAt(1.3, sx, sy, true);
  }
  function inchPt(e) {
    var pt = stagePt(e), pp = ppi();
    return { x: pt.x / pp, y: pt.y / pp };
  }
  function normPt(e) {
    var pt = stagePt(e);
    return { x: cl(pt.x / Math.max(1, S.stageW), 0, 1), y: cl(pt.y / Math.max(1, S.stageH), 0, 1) };
  }
  function cornerHit(p, e) {
    if (!(S.warp && p && p.persp && p.perspOn)) return null;
    var pp = ppi(), ex = wvScene.frameExtraIn(p);
    var bw = (p.wIn + 2 * ex) * pp, bh = (p.hIn + 2 * ex) * pp;
    var ox = (p.xIn - ex) * pp, oy = (p.yIn - ex) * pp;
    var pt = stagePt(e), best = null;
    PERSP_KEYS.forEach(function (k) {
      var cx = ox + p.persp[k].x * bw, cy = oy + p.persp[k].y * bh;
      var d = Math.hypot(pt.x - cx, pt.y - cy);
      if (d < CORNER_PX && (!best || d < best.d)) best = { d: d, key: k, bw: bw, bh: bh, orig: Object.assign({}, p.persp[k]) };
    });
    return best;
  }
  function cancelLongPress() { clearTimeout(lpTimer); lpTimer = null; }

  // §6.8 — a 96px loupe at 2.5×, pinned above-left of the finger, so the thumb never covers
  // the corner it is dragging. Reuses the stage nodes, so there is no second render path.
  function showLoupe(e, pieceId) {
    var n = nodes[pieceId];
    if (!n) return;
    var pt = stagePt(e);
    clear(loupeInner);
    applyStyle(loupeInner, { width: S.stageW + 'px', height: S.stageH + 'px', transform: 'scale(2.5)' });
    var w = elem('img', { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }, loupeInner);
    w.src = wallImg.getAttribute('src') || '';
    w.style.filter = wallImg.style.filter;
    loupeInner.appendChild(n.root.cloneNode(true));
    loupeInner.style.left = (48 - pt.x * 2.5) + 'px';
    loupeInner.style.top = (48 - pt.y * 2.5) + 'px';
    loupe.style.left = (e.clientX - 116) + 'px';
    loupe.style.top = (e.clientY - 116) + 'px';
    loupe.style.display = 'block';
  }
  function hideLoupe() { loupe.style.display = 'none'; clear(loupeInner); }

  function snapFeedback() {
    if (navigator.vibrate) { try { navigator.vibrate(10); } catch (e) {} }
  }

  function onDown(e) {
    if (S.ui.sheet || S.ui.drawer) return;
    if (S.calib) {
      var cp = normPt(e);
      S.calib.pts = S.calib.pts.length >= 2 ? [cp] : S.calib.pts.concat([cp]);
      scheduleRender();
      if (S.calib.pts.length === 2) openSheet('calibrate');
      return;
    }
    if (S.measuring) {
      var mp = normPt(e);
      S.measDraft = { x1: mp.x, y1: mp.y, x2: mp.x, y2: mp.y };
      S.drag = { mode: 'measure' };
      setDim(true);
      scheduleRender();
      return;
    }
    S.pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(S.pointers);
    if (ids.length >= 2) {
      cancelLongPress();
      var p2 = selPiece();
      if (p2 && !p2.locked && !S.warp) {
        var a = S.pointers[ids[0]], b = S.pointers[ids[1]];
        S.drag = {
          mode: 'pinch', id: p2.id,
          d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
          c0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          base: { xIn: p2.xIn, yIn: p2.yIn, wIn: p2.wIn, hIn: p2.hIn, kind: p2.kind },
        };
        setDim(true);
      } else {
        // nothing selected (or it is locked / being warped) → pinch drives the view
        var a2 = S.pointers[ids[0]], b2 = S.pointers[ids[1]];
        var r2 = stage.getBoundingClientRect();
        S.drag = {
          mode: 'vpinch',
          d0: Math.max(1, Math.hypot(a2.x - b2.x, a2.y - b2.y)),
          c0: { x: (a2.x + b2.x) / 2 - r2.left, y: (a2.y + b2.y) / 2 - r2.top },
          v0: { z: S.view.z, x: S.view.x, y: S.view.y },
        };
        setDim(true);
      }
      return;
    }
    try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    var sel = selPiece();
    var corner = cornerHit(sel, e);
    if (corner) {
      S.drag = { mode: 'persp', id: sel.id, key: corner.key, sx: e.clientX, sy: e.clientY, bw: corner.bw, bh: corner.bh, orig: corner.orig, moved: false };
      setDim(true);
      showLoupe(e, sel.id);
      return;
    }
    var hitId = wvStage.hitTest(S.scene, inchPt(e), { slopIn: 10 / ppi() });
    if (!hitId) {
      S.drag = { mode: 'empty', sx: e.clientX, sy: e.clientY, t0: Date.now(), moved: false, vx0: S.view.x, vy0: S.view.y };
      return;
    }
    var p = wvScene.pieceById(S.scene, hitId);
    if (S.sel !== hitId) { S.sel = hitId; S.warp = false; scheduleRender(); }
    S.drag = { mode: 'move', id: hitId, sx: e.clientX, sy: e.clientY, x0: p.xIn, y0: p.yIn, t0: Date.now(), moved: false, locked: !!p.locked, frames: 0, slow: 0, t: performance.now() };
    lpTimer = setTimeout(function () {
      lpTimer = null;
      if (S.drag && S.drag.mode === 'move' && !S.drag.moved) { S.drag = null; S.guides = []; openSheet('context'); scheduleRender(); }
    }, LONG_MS);
  }

  // A tap on the wall retracts the panel and row 2 (row 1 stays). The next tap on empty
  // wall brings back exactly what was hidden — same group, tab, panel and scroll position.
  // Empty-wall taps are deferred by DTAP_MS so the first tap of a double-tap does nothing.
  function onStageTap(mode, e) {
    var r = stage.getBoundingClientRect();
    var sx = e.clientX - r.left, sy = e.clientY - r.top;
    if (mode !== 'empty') { lastTap.t = 0; clearTimeout(tapTimer); tapTimer = null; applyTap(mode); return; }
    var now = Date.now();
    if (now - lastTap.t < DTAP_MS && Math.hypot(sx - lastTap.x, sy - lastTap.y) < DTAP_PX) {
      clearTimeout(tapTimer);
      tapTimer = null;
      lastTap.t = 0;
      onDoubleTap(sx, sy);
      return;
    }
    lastTap = { t: now, x: sx, y: sy };
    clearTimeout(tapTimer);
    tapTimer = setTimeout(function () { tapTimer = null; applyTap('empty'); }, DTAP_MS);
  }
  function applyTap(mode) {
    var n = S.ui.nav;
    if (n.group && !n.hidden) { navHide(); return; }
    if (mode !== 'empty') return;
    if (n.group && n.hidden) { navRestore(); return; }
    if (S.sel) { S.sel = null; S.warp = false; scheduleRender(); }
  }

  function onMove(e) {
    if (S.pointers[e.pointerId]) S.pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    var d = S.drag;
    if (!d) return;
    if (d.mode === 'measure') {
      var mp = normPt(e);
      S.measDraft = { x1: S.measDraft.x1, y1: S.measDraft.y1, x2: mp.x, y2: mp.y };
      scheduleRender();
      return;
    }
    if (d.mode === 'vpinch') {
      var vids = Object.keys(S.pointers);
      if (vids.length < 2) return;
      var va = S.pointers[vids[0]], vb = S.pointers[vids[1]];
      var vr = stage.getBoundingClientRect();
      var kz = Math.hypot(va.x - vb.x, va.y - vb.y) / d.d0;
      var cx = (va.x + vb.x) / 2 - vr.left, cy = (va.y + vb.y) / 2 - vr.top;
      var nz = cl(d.v0.z * kz, 1, VIEW_MAX);
      var c0x = (d.c0.x - d.v0.x) / d.v0.z, c0y = (d.c0.y - d.v0.y) / d.v0.z;
      S.view.z = nz;
      S.view.x = cx - c0x * nz;
      S.view.y = cy - c0y * nz;
      applyView(false);
      return;
    }
    if (d.mode === 'pinch') {
      var ids = Object.keys(S.pointers);
      if (ids.length < 2) return;
      var a = S.pointers[ids[0]], b = S.pointers[ids[1]];
      var k = cl(Math.hypot(a.x - b.x, a.y - b.y) / d.d0, 0.05, 20);
      var pp = ppi() * S.view.z;
      var nw = Math.max(6, d.base.wIn * k), nh = Math.max(6, d.base.hIn * k);
      var x = d.base.xIn + (d.base.wIn - nw) / 2 + ((a.x + b.x) / 2 - d.c0.x) / pp;
      var y = d.base.yIn + (d.base.hIn - nh) / 2 + ((a.y + b.y) / 2 - d.c0.y) / pp;
      var pos = wvScene.clampPos({ xIn: x, yIn: y, wIn: nw, hIn: nh, kind: d.base.kind }, wallW(), wallH());
      setScene(wvScene.setPiece(S.scene, d.id, { wIn: nw, hIn: nh, xIn: pos.xIn, yIn: pos.yIn }));
      return;
    }
    var dxPx = e.clientX - d.sx, dyPx = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dxPx, dyPx) > MOVE_PX) { d.moved = true; cancelLongPress(); setDim(true); }
    if (d.mode === 'empty') {
      // one finger on empty wall pans, but only when the view is zoomed in
      if (d.moved && S.view.z > 1) {
        S.view.x = d.vx0 + dxPx;
        S.view.y = d.vy0 + dyPx;
        applyView(false);
      }
      return;
    }
    if (d.mode === 'persp') {
      // dxPx is screen px; the corner lives in content px, so divide by the view zoom
      var uv = { x: d.orig.x + dxPx / d.bw / S.view.z, y: d.orig.y + dyPx / d.bh / S.view.z };
      setScene(wvScene.setPerspCorner(S.scene, d.id, d.key, uv));
      showLoupe(e, d.id);
      return;
    }
    if (d.mode !== 'move' || d.locked || !d.moved) return;
    // §6.4 watchdog: if the drag can't hold budget, drop filters on this piece only.
    var now = performance.now();
    if (d.t) { if (now - d.t > 24) { d.slow++; if (d.slow >= 3 && !S.dragLite) S.dragLite = true; } else { d.slow = 0; } }
    d.t = now;
    var pp2 = ppi() * S.view.z;
    var p = wvScene.pieceById(S.scene, d.id);
    if (!p) { S.drag = null; return; }
    var snapped = wvScene.snap(S.scene, d.id, { xIn: d.x0 + dxPx / pp2, yIn: d.y0 + dyPx / pp2 }, { wallW: wallW(), wallH: wallH() });
    if (snapped.guides.length && !S.guides.length) snapFeedback();
    S.guides = snapped.guides;
    setScene(wvScene.setPiece(S.scene, d.id, wvClampPos({ xIn: snapped.pos.xIn, yIn: snapped.pos.yIn, wIn: p.wIn, hIn: p.hIn, kind: p.kind }, wallW(), wallH())));
  }

  function onUp(e) {
    delete S.pointers[e.pointerId];
    cancelLongPress();
    var d = S.drag;
    if (d && d.mode === 'measure') {
      var m = S.measDraft;
      if (m && Math.hypot(m.x2 - m.x1, m.y2 - m.y1) >= 0.008) S.measures = S.measures.concat([m]);
      S.measDraft = null;
      S.drag = null;
      setDim(false);
      scheduleRender();
      return;
    }
    if (d && d.mode === 'pinch' && Object.keys(S.pointers).length < 2) S.drag = null;
    else if (d && d.mode === 'vpinch' && Object.keys(S.pointers).length < 2) { S.drag = null; lastTap.t = 0; }
    else if (d && d.mode !== 'pinch') {
      var quick = Date.now() - (d.t0 || 0) < TAP_MS;
      var still = Math.hypot(e.clientX - (d.sx || 0), e.clientY - (d.sy || 0)) < TAP_PX;
      if (quick && still) onStageTap(d.mode, e);
      S.drag = null;
    }
    if (!S.drag) {
      S.dragLite = false;
      hideLoupe();
      setDim(false);
    }
    if (S.guides.length) S.guides = [];
    scheduleRender();
    if (!S.drag) scheduleCommit();
  }

  // ---- boot ------------------------------------------------------------------

  function boot() {
    var root = document.getElementById('wv-root');
    var host = document.getElementById('wv-stage-host');
    // Mobile defaults to Pro for a first-time visitor only; a saved aw_mode always wins.
    S.mode = (function () {
      try {
        var saved = localStorage.getItem('aw_mode');
        if (saved) return saved === 'pro' ? 'pro' : 'advanced';
        localStorage.setItem('aw_mode', 'pro');
        return 'pro';
      } catch (e) { return 'pro'; }
    })();
    var scene = wvScene.create();
    var sel = null;
    var shareCode = (location.hash.match(/[#&]s=([A-Za-z0-9\-_]+)/) || [])[1];
    var data = null;
    try {
      if (shareCode) data = wvScene.decodeShare(shareCode);
      if (!data) {
        var saved = localStorage.getItem('aw_session');
        if (saved) data = JSON.parse(saved);
      }
      if (data) {
        var patch = wvScene.deserialize(data);
        if (patch) {
          sel = patch.sel || null;
          delete patch.sel; delete patch.cropId;
          scene = Object.assign(scene, patch);
          if (data.mode) S.mode = data.mode;
        }
      }
    } catch (e) {}
    // `pro` is not a WV_HIST_KEYS scene key, but Core's render + export paths read it
    // (MOBILE_PLAN §7.3) — set it explicitly or the non-pro path renders silently.
    scene.pro = S.mode === 'pro';
    S.scene = scene;
    S.sel = sel;
    S.ui.annotate = !!scene.annotate;

    root.style.setProperty('--aw-accent-base', accent());
    buildStage(host);
    buildChrome(root);
    preloadScene(scene);
    render();
    pushHist();

    // Uploads referenced by key need IndexedDB before they can paint.
    fromStored(scene).then(function (resolved) {
      if (resolved !== scene) {
        S.scene = resolved;
        S.scene.pro = S.mode === 'pro';
        preloadScene(S.scene);
        S.hist = []; S.histIdx = -1;
        pushHist();
        scheduleRender();
      }
    });

    stage.addEventListener('pointerdown', function (e) { e.preventDefault(); onDown(e); });
    // Tap on the black surround (host padding outside the stage box) — same as an
    // empty-wall tap: deselect + retract the panel/row2, no double-tap-zoom deferral
    // since there's no wall to zoom there.
    host.addEventListener('click', function (e) { if (e.target === host) applyTap('empty'); });
    window.addEventListener('pointermove', wvRafThrottle(onMove));
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('contextmenu', function (e) { if (stage.contains(e.target)) e.preventDefault(); });
    new ResizeObserver(function () { scheduleRender(); }).observe(host);
    window.wvMobile = S;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
