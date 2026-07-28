// wv-scene.js — the scene model (Core). No DOM, no React, no `this`.
// Stage 1 of MOBILE_PLAN.md: every function here is pure and every mutator is
// (scene, …) -> newScene, so the same call is legal from React setState (index.html)
// and from a plain-DOM store (the mobile shell).
//
// "scene" = an object carrying the WV_HIST_KEYS keys. Desktop's `state` is a superset,
// so index.html passes `this.state` straight in; wvScene.diff(prev, next) turns the
// returned scene into a minimal setState patch. Load AFTER wv-config.js and
// wv-render-helpers.js (uses WV_HIST_KEYS, WALLS, IDENTITY_PERSP, FRAME_PROFILES, wvClampPos).

var wvScene = (function () {
  var HIST_KEYS = (typeof WV_HIST_KEYS !== 'undefined') ? WV_HIST_KEYS : [];
  var SAVE_KEYS = HIST_KEYS.concat(['sel', 'cropId']);
  var cl = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var ZERO_ADJUST = { exposure: 0, contrast: 0, saturation: 0, warmth: 0, hue: 0 };

  // ---- identity / serialization ----------------------------------------------

  function snapshot(scene, keys) {
    var o = {};
    (keys || HIST_KEYS).forEach(function (k) { o[k] = scene[k]; });
    return JSON.parse(JSON.stringify(o));
  }
  function histSig(scene) { return JSON.stringify(snapshot(scene, HIST_KEYS)); }

  function serialize(scene, opts) {
    opts = opts || {};
    return {
      v: 1, app: 'artwall',
      savedAt: opts.savedAt == null ? Date.now() : opts.savedAt,
      mode: opts.mode,
      scene: snapshot(scene, SAVE_KEYS),
    };
  }
  // -> a patch of scene keys present in the file, or null if it isn't ours.
  function deserialize(data) {
    if (!data || data.app !== 'artwall' || !data.scene) return null;
    var src = data.scene, patch = {};
    SAVE_KEYS.forEach(function (k) { if (k in src) patch[k] = src[k]; });
    return patch;
  }
  // Minimal setState patch: only the scene keys whose identity changed. null = no-op.
  function diff(prev, next) {
    if (!next || prev === next) return null;
    var patch = null;
    HIST_KEYS.forEach(function (k) {
      if (prev[k] !== next[k]) { (patch || (patch = {}))[k] = next[k]; }
    });
    return patch;
  }
  function clone(scene) { return snapshot(scene, HIST_KEYS); }

  function create(opts) {
    opts = opts || {};
    var wall = opts.wall ? Object.assign({}, opts.wall)
      : (typeof WALLS !== 'undefined' ? Object.assign({}, WALLS[0]) : { src: '', iw: 4, ih: 3, wallWidthFt: 12 });
    return {
      wall: wall,
      widthFt: opts.widthFt == null ? wall.wallWidthFt : opts.widthFt,
      pieces: [], hiddenArt: [],
      edgeSide: 'left', edgeThickness: 12, edgeExtension: 0, edgeShadow: true,
      lightAngle: 315, lightElev: 55, lightSoft: 50, lightStrength: 45, amb: 'none',
      sceneWarmth: 0, sceneExposure: 0, bgWarmth: 0, bgExposure: 0, allWarmth: 0, allExposure: 0,
      wallAdjust: Object.assign({}, ZERO_ADJUST), sceneAdjust: Object.assign({}, ZERO_ADJUST),
      wallPreset: 'none', scenePreset: 'none',
      artLib: [], wallLib: [], objLib: [],
    };
  }

  function encodeShare(obj) {
    try { return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
    catch (e) { return null; }
  }
  function decodeShare(str) {
    try {
      var b = String(str).replace(/-/g, '+').replace(/_/g, '/');
      while (b.length % 4) b += '=';
      return JSON.parse(decodeURIComponent(escape(atob(b))));
    } catch (e) { return null; }
  }

  // ---- geometry reads ---------------------------------------------------------

  function wallWIn(scene) { return scene.widthFt * 12; }
  function wallHIn(scene, dims) {
    var w = scene.wall;
    var d = dims && dims[w.src];
    var iw = w.iw || (d ? d.iw : 4), ih = w.ih || (d ? d.ih : 3);
    return wallWIn(scene) * (ih / iw);
  }
  function ppi(scene, stageW) { return (stageW || 800) / wallWIn(scene); }
  function pieceById(scene, id) {
    for (var i = 0; i < scene.pieces.length; i++) if (scene.pieces[i].id === id) return scene.pieces[i];
    return null;
  }
  function frameExtraIn(p) {
    var f = p.frame;
    if (!f || f.profile === 'none' || p.kind === 'object') return 0;
    var gap = f.profile === 'float' ? (f.gapIn == null ? 0.35 : f.gapIn) : 0;
    var mat = f.profile === 'float' ? 0 : (f.matIn || 0);
    return (f.faceIn || 0.5) + gap + mat;
  }
  // Crop pan/zoom extents for a piece, in stage px. ppiVal = wvScene.ppi(scene, stageW).
  function cropMetrics(p, ppiVal, dims) {
    var d = dims && dims[p.src];
    var bw = p.wIn * ppiVal, bh = p.hIn * ppiVal;
    if (!d) return { maxX: 0, maxY: 0 };
    var scale = Math.max(bw / d.iw, bh / d.ih) * p.zoom;
    return { scale: scale, imgW: d.iw * scale, imgH: d.ih * scale, maxX: d.iw * scale - bw, maxY: d.ih * scale - bh };
  }
  var clampPos = (typeof wvClampPos !== 'undefined') ? wvClampPos : function (p) { return { xIn: p.xIn, yIn: p.yIn }; };

  // ---- piece mutators --------------------------------------------------------

  function mapPieces(scene, fn) { return Object.assign({}, scene, { pieces: scene.pieces.map(fn) }); }

  function setPiece(scene, id, patch) {
    return mapPieces(scene, function (p) { return p.id === id ? Object.assign({}, p, patch) : p; });
  }
  function setPieceWidth(scene, id, wIn) {
    var p = pieceById(scene, id);
    if (!p || wIn <= 0) return scene;
    var locked = p.sizeLocked !== false;
    var hIn = locked ? wIn * (p.hIn / p.wIn) : p.hIn;
    return setPiece(scene, id, { wIn: wIn, hIn: hIn });
  }
  function setPieceHeight(scene, id, hIn) {
    var p = pieceById(scene, id);
    if (!p || hIn <= 0) return scene;
    var locked = p.sizeLocked !== false;
    var wIn = locked ? hIn * (p.wIn / p.hIn) : p.wIn;
    return setPiece(scene, id, { wIn: wIn, hIn: hIn });
  }
  function resetPieceSize(scene, id) {
    var p = pieceById(scene, id);
    if (!p || p.origWIn == null) return scene;
    return setPiece(scene, id, { wIn: p.origWIn, hIn: p.origHIn });
  }
  function resetCropSize(scene, id) {
    var p = pieceById(scene, id);
    if (!p || p.cropEnterWIn == null) return scene;
    return setPiece(scene, id, { wIn: p.cropEnterWIn, hIn: p.cropEnterHIn });
  }

  // ctx = { dims, id, objShadow }. Returns { scene, id, piece, isObject } — the caller
  // owns selection (sel / cropId / lightTarget), which is UI state.
  function makePiece(scene, cfg, ctx) {
    ctx = ctx || {};
    var wallW = wallWIn(scene), wallH = wallHIn(scene, ctx.dims);
    var wIn = cfg.wIn, hIn = cfg.hIn;
    if (wIn > wallW * 0.9) { var f1 = (wallW * 0.9) / wIn; wIn *= f1; hIn *= f1; }
    if (hIn > wallH * 0.82) { var f2 = (wallH * 0.82) / hIn; wIn *= f2; hIn *= f2; }
    var n = scene.pieces.length;
    var id = ctx.id || ('p' + n + Date.now());
    var isObj = cfg.kind === 'object';
    var os = ctx.objShadow || {};
    var piece = Object.assign({
      id: id, title: cfg.title, src: cfg.src, price: cfg.price || '', url: cfg.url || '', isCatalog: !!cfg.isCatalog,
      kind: cfg.kind || 'art', flip: false,
      xIn: cl((wallW - wIn) / 2 + n * 6, 0, Math.max(0, wallW - wIn)),
      yIn: isObj ? Math.max(0, wallH - hIn - wallH * 0.015)
        : ((scene.wall && scene.wall.calibrated) ? cl(57 - hIn / 2, 0, Math.max(0, wallH - hIn))
          : cl(wallH * 0.46 - hIn / 2 + n * 3, 0, Math.max(0, wallH - hIn))),
      wIn: wIn, hIn: hIn, origWIn: wIn, origHIn: hIn, fit: cfg.fit, origFit: cfg.fit, zoom: 1, panX: 0.5, panY: 0.5, group: null,
      persp: null, perspOn: false, perspStretch: false, perspMirror: false, sizeLocked: true,
      shadowOn: true, shadowOpacity: 28, glass: false, frame: null, locked: false, hidden: false,
    }, isObj ? {
      objShadowOn: os.on, objShadowOpacity: os.opacity, objShadowAngle: os.angle, objShadowDist: os.dist, objShadowSoft: os.soft,
    } : {});
    return { piece: piece, id: id, isObject: isObj };
  }
  function addPiece(scene, cfg, ctx) {
    var r = makePiece(scene, cfg, ctx);
    return {
      scene: Object.assign({}, scene, { pieces: scene.pieces.concat([r.piece]) }),
      id: r.id, piece: r.piece, isObject: r.isObject,
    };
  }

  function moveLayer(scene, id, dir) {
    var i = scene.pieces.findIndex(function (p) { return p.id === id; });
    var j = i + dir;
    if (i < 0 || j < 0 || j >= scene.pieces.length) return scene;
    var arr = scene.pieces.slice();
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    return Object.assign({}, scene, { pieces: arr });
  }
  function removePiece(scene, id) {
    return Object.assign({}, scene, { pieces: scene.pieces.filter(function (q) { return q.id !== id; }) });
  }
  // ctx = { dims, id, offIn, insertAfter, unlock, deep }
  function duplicate(scene, id, ctx) {
    ctx = ctx || {};
    var p = pieceById(scene, id);
    if (!p) return { scene: scene, id: null, piece: null };
    var off = ctx.offIn == null ? 4 : ctx.offIn;
    var newId = ctx.id || ('p' + scene.pieces.length + Date.now());
    var dup = Object.assign({}, p, { id: newId, group: null, xIn: p.xIn + off, yIn: p.yIn + off });
    if (ctx.unlock) dup.locked = false;
    if (ctx.deep) {
      dup.persp = p.persp ? JSON.parse(JSON.stringify(p.persp)) : null;
      dup.frame = p.frame ? Object.assign({}, p.frame) : null;
    }
    Object.assign(dup, clampPos(dup, wallWIn(scene), wallHIn(scene, ctx.dims)));
    var arr = scene.pieces.slice();
    if (ctx.insertAfter) arr.splice(arr.findIndex(function (q) { return q.id === id; }) + 1, 0, dup);
    else arr.push(dup);
    return { scene: Object.assign({}, scene, { pieces: arr }), id: newId, piece: dup };
  }
  function reclampAll(scene, dims) {
    var wallW = wallWIn(scene), wallH = wallHIn(scene, dims);
    return mapPieces(scene, function (p) { return Object.assign({}, p, clampPos(p, wallW, wallH)); });
  }
  function toggleArt(scene, src) {
    var hiddenArt = scene.hiddenArt.indexOf(src) !== -1
      ? scene.hiddenArt.filter(function (x) { return x !== src; })
      : scene.hiddenArt.concat([src]);
    return Object.assign({}, scene, { hiddenArt: hiddenArt });
  }

  // ---- perspective -----------------------------------------------------------

  var IDENT = (typeof IDENTITY_PERSP !== 'undefined') ? IDENTITY_PERSP
    : { nw: { x: 0, y: 0 }, ne: { x: 1, y: 0 }, se: { x: 1, y: 1 }, sw: { x: 0, y: 1 } };

  function togglePersp(scene, id) {
    var p = pieceById(scene, id);
    if (!p) return scene;
    // Keep the corner data around across on/off toggles — only flip visibility/effect.
    if (!p.persp) return setPiece(scene, id, { persp: Object.assign({}, IDENT), perspOn: true, perspMirror: true, edgeThickness: 12, edgeSide: 'left', scale: 1 });
    return setPiece(scene, id, { perspOn: !p.perspOn });
  }
  function resetPersp(scene, id) {
    var p = pieceById(scene, id);
    if (!p || !p.persp) return scene;
    return setPiece(scene, id, { persp: Object.assign({}, IDENT) });
  }
  function togglePerspStretch(scene, id) {
    var p = pieceById(scene, id);
    if (!p) return scene;
    return setPiece(scene, id, { perspStretch: !p.perspStretch, perspMirror: p.perspStretch ? p.perspMirror : false });
  }
  function togglePerspMirror(scene, id) {
    var p = pieceById(scene, id);
    if (!p) return scene;
    return setPiece(scene, id, { perspMirror: !p.perspMirror, perspStretch: p.perspMirror ? p.perspStretch : false });
  }
  // uv is in unit-square space; same -0.6..1.6 range the desktop drag clamps to.
  function setPerspCorner(scene, id, key, uv) {
    var p = pieceById(scene, id);
    if (!p || !p.persp) return scene;
    var patch = {};
    patch[key] = { x: cl(uv.x, -0.6, 1.6), y: cl(uv.y, -0.6, 1.6) };
    return setPiece(scene, id, { persp: Object.assign({}, p.persp, patch) });
  }

  // ---- frames ----------------------------------------------------------------

  function setFrameProfile(scene, id, prof) {
    var p = pieceById(scene, id);
    if (!p) return scene;
    if (prof === 'none') return setPiece(scene, id, { frame: null });
    var def = FRAME_PROFILES[prof];
    var prev = p.frame || {};
    return setPiece(scene, id, {
      frame: {
        profile: prof, faceIn: def.face, color: def.finishes[0][1],
        matIn: prof === 'float' ? 0 : (prev.matIn == null ? 2 : prev.matIn),
        matColor: prev.matColor || '#F6F2E8',
        matDouble: !!prev.matDouble,
        gapIn: prev.gapIn == null ? 0.35 : prev.gapIn,
      },
    });
  }
  function updateFrame(scene, id, patch) {
    var p = pieceById(scene, id);
    if (!p || !p.frame) return scene;
    return setPiece(scene, id, { frame: Object.assign({}, p.frame, patch) });
  }

  // ---- snapping (shared by both shells) --------------------------------------

  // Smart guides: snap the piece's left/center/right (and top/mid/bottom) to the wall
  // centerlines and to any other visible piece's edges/centers.
  // opts = { wallW, wallH, disabled, threshold }  ->  { pos:{xIn,yIn}, guides:[{axis,pos}] }
  function snap(scene, id, pos, opts) {
    opts = opts || {};
    var wallW = opts.wallW == null ? wallWIn(scene) : opts.wallW;
    var wallH = opts.wallH;
    var p = pieceById(scene, id);
    var xIn = pos.xIn, yIn = pos.yIn, guides = [];
    if (opts.disabled || !p) return { pos: { xIn: xIn, yIn: yIn }, guides: guides };
    var th = wallW * (opts.threshold == null ? 0.012 : opts.threshold);
    var hidden = scene.hiddenArt;
    var others = scene.pieces.filter(function (q) { return q.id !== id && !q.hidden && hidden.indexOf(q.src) === -1; });
    var xT = [wallW / 2], yT = [wallH / 2];
    others.forEach(function (q) {
      xT.push(q.xIn, q.xIn + q.wIn / 2, q.xIn + q.wIn);
      yT.push(q.yIn, q.yIn + q.hIn / 2, q.yIn + q.hIn);
    });
    var bestX = null;
    [xIn, xIn + p.wIn / 2, xIn + p.wIn].forEach(function (val) {
      xT.forEach(function (t) { var dd = Math.abs(val - t); if (dd < th && (!bestX || dd < bestX.dd)) bestX = { dd: dd, delta: t - val, g: t }; });
    });
    if (bestX) { xIn += bestX.delta; guides.push({ axis: 'v', pos: bestX.g / wallW }); }
    var bestY = null;
    [yIn, yIn + p.hIn / 2, yIn + p.hIn].forEach(function (val) {
      yT.forEach(function (t) { var dd = Math.abs(val - t); if (dd < th && (!bestY || dd < bestY.dd)) bestY = { dd: dd, delta: t - val, g: t }; });
    });
    if (bestY) { yIn += bestY.delta; guides.push({ axis: 'h', pos: bestY.g / wallH }); }
    return { pos: { xIn: xIn, yIn: yIn }, guides: guides };
  }

  // ---- gesture-shaped transform (mobile) -------------------------------------

  // t = { dx, dy, scale } in inches / multiplier, applied about the piece centre.
  // No rotate: the piece model has no rotation field (see MOBILE_PLAN.md §8).
  function transformPiece(scene, id, t, ctx) {
    var p = pieceById(scene, id);
    if (!p) return scene;
    ctx = ctx || {};
    var wallW = wallWIn(scene), wallH = wallHIn(scene, ctx.dims);
    var wIn = p.wIn, hIn = p.hIn, xIn = p.xIn + (t.dx || 0), yIn = p.yIn + (t.dy || 0);
    if (t.scale && t.scale !== 1) {
      var k = cl(t.scale, 0.05, 20);
      var nw = Math.max(6, wIn * k), nh = Math.max(6, hIn * k);
      xIn += (wIn - nw) / 2; yIn += (hIn - nh) / 2;
      wIn = nw; hIn = nh;
    }
    var next = { xIn: xIn, yIn: yIn, wIn: wIn, hIn: hIn, kind: p.kind };
    return setPiece(scene, id, Object.assign({ wIn: wIn, hIn: hIn }, clampPos(next, wallW, wallH)));
  }

  return {
    HIST_KEYS: HIST_KEYS, SAVE_KEYS: SAVE_KEYS,
    create: create, clone: clone, snapshot: snapshot, histSig: histSig,
    serialize: serialize, deserialize: deserialize, diff: diff,
    encodeShare: encodeShare, decodeShare: decodeShare,
    wallWIn: wallWIn, wallHIn: wallHIn, ppi: ppi, pieceById: pieceById,
    frameExtraIn: frameExtraIn, cropMetrics: cropMetrics, clampPos: clampPos,
    setPiece: setPiece, setPieceWidth: setPieceWidth, setPieceHeight: setPieceHeight,
    resetPieceSize: resetPieceSize, resetCropSize: resetCropSize,
    makePiece: makePiece, addPiece: addPiece, moveLayer: moveLayer, removePiece: removePiece,
    duplicate: duplicate, reclampAll: reclampAll, toggleArt: toggleArt,
    togglePersp: togglePersp, resetPersp: resetPersp,
    togglePerspStretch: togglePerspStretch, togglePerspMirror: togglePerspMirror,
    setPerspCorner: setPerspCorner,
    setFrameProfile: setFrameProfile, updateFrame: updateFrame,
    snap: snap, transformPiece: transformPiece,
  };
})();
if (typeof window !== 'undefined') window.wvScene = wvScene;
