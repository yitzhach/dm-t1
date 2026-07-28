// wv-stage.js — presentation geometry (Core, stage 2 of MOBILE_PLAN.md). Pure;
// returns plain style/geometry objects. Neither shell (React desktop / plain-DOM
// mobile) is assumed. Load after wv-config.js, wv-render-helpers.js, wv-scene.js.
//
// Lifted verbatim out of index.html's renderVals(): the per-piece style builder,
// resize/persp handle geometry, and a new quad-aware hitTest for touch (desktop
// hit-tests via DOM event targets, which doesn't work for a fat finger over a
// warped piece).

var wvStage = (function () {
  function lightVec(scene) {
    var a = scene.lightAngle * Math.PI / 180;
    return { x: Math.sin(a), y: -Math.cos(a) };
  }
  function shadowGeom(scene, ppi) {
    var lv = lightVec(scene);
    var off = (0.35 + (85 - scene.lightElev) / 75 * 2.6) * ppi;
    var std = (0.15 + scene.lightSoft / 100 * 1.1) * ppi;
    return { dx: -lv.x * off, dy: -lv.y * off, std: std };
  }
  function warmthColor(scene) { return wvWarmthColor(scene.sceneWarmth); }
  function exposureColor(scene) { return wvExposureColor(scene.sceneExposure); }
  function outerLabel(p) {
    var ex = wvScene.frameExtraIn(p);
    return wvFmtWH(p.wIn + 2 * ex, p.hIn + 2 * ex);
  }
  function chipLabel(p) { return outerLabel(p) + (wvScene.frameExtraIn(p) > 0 ? ' framed' : ''); }

  // scene-wide wall <img> CSS filter (WALL scope then BOTH scope, same order as export).
  function wallFilter(scene, opts) {
    opts = opts || {};
    if (!opts.proOn || opts.imgCompare) return 'none';
    return [adjCss(scene.wallAdjust), adjCss(scene.sceneAdjust)].filter(Boolean).join(' ') || 'none';
  }
  function ambience(scene, lv, opts) {
    opts = opts || {};
    if (!opts.proOn) return { light: false, vignette: false };
    return {
      light: wvAmbLightStyle(scene.amb, scene.lightStrength, scene.lightAngle, lv),
      vignette: wvAmbVigStyle(scene.amb, scene.lightStrength),
    };
  }
  function guides(snapGuides) {
    return (snapGuides || []).map(function (g) {
      return {
        style: g.axis === 'v'
          ? { position: 'absolute', left: (g.pos * 100) + '%', top: 0, bottom: 0, width: 0, borderLeft: '1px dashed var(--aw-accent,#A34A24)', opacity: 0.85, pointerEvents: 'none', zIndex: 15 }
          : { position: 'absolute', top: (g.pos * 100) + '%', left: 0, right: 0, height: 0, borderTop: '1px dashed var(--aw-accent,#A34A24)', opacity: 0.85, pointerEvents: 'none', zIndex: 15 },
      };
    });
  }

  // ctx = { dims, ppi, proOn, lv, warmColor, expColor, glareGrad, imgCompare, annotate,
  //         selP, inCrop, layerIdx, framedSrc(piece, artPxW) -> url|null }
  function pieceGeometry(scene, p, ctx) {
    ctx = ctx || {};
    var ppi = ctx.ppi;
    var selP = !!ctx.selP, inCrop = !!ctx.inCrop, layerIdx = ctx.layerIdx || 0;
    var perspOn = !!(p.perspOn && p.persp);
    var isObj = p.kind === 'object';
    var dims = ctx.dims || {};
    var d = dims[p.src];
    var exIn = wvScene.frameExtraIn(p);
    var framed = exIn > 0;
    var bw = (p.wIn + 2 * exIn) * ppi, bh = (p.hIn + 2 * exIn) * ppi;
    var fsrc = p.src;
    if (framed && d && ctx.framedSrc) {
      fsrc = ctx.framedSrc(p, Math.min(1100, Math.max(240, p.wIn * ppi * 1.5))) || p.src;
    }
    var imgStyle, perspH = null;
    // Edge + edge-shadow px sizing is tuned for a 1066.7px-wide stage (export's baseW/1.5).
    var edgeK = (ctx.stageW || 1066.7) / 1066.7;

    if (perspOn) {
      perspH = heckbertH(
        { x: p.persp.nw.x * bw, y: p.persp.nw.y * bh }, { x: p.persp.ne.x * bw, y: p.persp.ne.y * bh },
        { x: p.persp.se.x * bw, y: p.persp.se.y * bh }, { x: p.persp.sw.x * bw, y: p.persp.sw.y * bh }
      );
      imgStyle = {
        width: '100%', height: '100%', objectFit: (framed || p.fit === 'stretch') ? 'fill' : 'cover', display: 'block',
        userSelect: 'none', pointerEvents: 'none', transformOrigin: '0 0', transform: matrix3dCss(perspH, bw, bh),
      };
    } else if (framed || p.fit === 'stretch' || !d) {
      imgStyle = { width: '100%', height: '100%', objectFit: (framed || p.fit === 'stretch') ? 'fill' : 'cover', display: 'block', userSelect: 'none', pointerEvents: 'none' };
      if (isObj) {
        var objTf = ((p.rot || 0) ? 'rotate(' + (p.rot || 0) + 'deg)' : '') + (p.flip ? ' scaleX(-1)' : '');
        imgStyle.transform = objTf.trim() || 'none';
        var objSh = wvObjShadowFilter(p, bw);
        if (objSh) imgStyle.filter = objSh;
      }
    } else {
      var scale = Math.max(bw / d.iw, bh / d.ih) * p.zoom;
      var imgW = d.iw * scale, imgH = d.ih * scale;
      imgStyle = {
        position: 'absolute', width: imgW + 'px', height: imgH + 'px', maxWidth: 'none',
        left: -p.panX * (imgW - bw) + 'px', top: -p.panY * (imgH - bh) + 'px',
        userSelect: 'none', pointerEvents: 'none',
      };
    }
    var proOn = !!ctx.proOn;
    var adjFcss = proOn && !isObj && !ctx.imgCompare ? [adjCss(p.adjust), adjCss(scene.sceneAdjust)].filter(Boolean).join(' ') : '';
    if (adjFcss) imgStyle.filter = imgStyle.filter ? imgStyle.filter + ' ' + adjFcss : adjFcss;
    var adjWc = proOn && !isObj && !ctx.imgCompare ? adjWarmColor(adjGet(p.adjust).warmth) : null;
    var shadowOn = proOn && !isObj && (p.shadowOn ?? true) && (p.shadowOpacity ?? 28) > 0;
    var shadowPts = '', shadowStd = '0';
    if (shadowOn) {
      var geo = shadowGeom(scene, ppi);
      var quad = perspOn ? PERSP_KEYS.map(function (k) { return { x: p.persp[k].x * bw, y: p.persp[k].y * bh }; })
        : [{ x: 0, y: 0 }, { x: bw, y: 0 }, { x: bw, y: bh }, { x: 0, y: bh }];
      shadowPts = quad.map(function (q) { return (q.x + geo.dx).toFixed(1) + ',' + (q.y + geo.dy).toFixed(1); }).join(' ');
      shadowStd = Math.max(1, geo.std).toFixed(1);
    }
    var ovl = function (bg, blend) {
      var st = { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none', background: bg, mixBlendMode: blend };
      if (perspH) { st.transformOrigin = '0 0'; st.transform = matrix3dCss(perspH, bw, bh); }
      return st;
    };
    var owWarmColor = proOn && isObj ? wvWarmthColor(p.owWarmth) : null;
    var owExpColor = proOn && isObj ? wvExposureColor(p.owExposure) : null;
    var objGradeMask = isObj ? { WebkitMaskImage: 'url("' + fsrc + '")', maskImage: 'url("' + fsrc + '")', WebkitMaskSize: '100% 100%', maskSize: '100% 100%', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', transform: p.flip ? 'scaleX(-1)' : undefined } : null;
    var objOvl = function (col) { return Object.assign({}, ovl(col, 'soft-light'), objGradeMask); };
    var warmColor = ctx.warmColor, expColor = ctx.expColor;
    return {
      title: p.title, src: fsrc,
      shadowPolyOn: shadowOn,
      shadowFid: 'shf' + p.id,
      shadowFilterRef: 'url(#shf' + p.id + ')',
      shadowStd: shadowStd,
      shadowPts: shadowPts,
      shadowFill: 'rgba(8,6,4,' + ((p.shadowOpacity ?? 28) / 100) + ')',
      adjTintStyle: adjWc ? ovl(adjWc, 'soft-light') : false,
      tintStyle: proOn && (isObj ? owWarmColor : warmColor) ? (isObj ? objOvl(owWarmColor) : ovl(warmColor, 'soft-light')) : false,
      liftStyle: proOn && (isObj ? owExpColor : expColor) ? (isObj ? objOvl(owExpColor) : ovl(expColor, 'soft-light')) : false,
      glareStyle: proOn && !isObj && p.glass ? ovl(ctx.glareGrad, 'screen') : false,
      innerStyle: { position: 'absolute', inset: 0, overflow: (perspOn || isObj) ? 'visible' : 'hidden' },
      boxStyle: {
        position: 'absolute', left: (p.xIn - exIn) * ppi + 'px', top: (p.yIn - exIn) * ppi + 'px', width: bw + 'px', height: bh + 'px',
        cursor: inCrop ? 'grab' : 'move', touchAction: 'none', zIndex: 2 + layerIdx,
        boxShadow: perspOn || isObj || proOn ? 'none' : '0 2px 4px rgba(0,0,0,.15), 0 8px 18px rgba(0,0,0,.25), 0 20px 48px rgba(0,0,0,.3)',
        outline: inCrop ? '2px dashed var(--aw-accent, #A34A24)' : selP && !perspOn ? '2px ' + (isObj ? 'dashed' : 'solid') + ' var(--aw-accent, #A34A24)' : 'none',
        outlineOffset: '2px', background: perspOn || isObj || framed ? 'transparent' : '#c9c2b6',
        opacity: p.opacity ?? 1,
      },
      imgStyle: imgStyle,
      edgeStyle: !isObj && perspOn && (p.edgeThickness > 0 || p.edgeExtension > 0) ? wvGetEdgeStyle(p, bw, bh, edgeK) : null,
      edgeLine: !isObj && perspOn && (p.edgeThickness > 0 || p.edgeExtension > 0) ? wvGetEdgeStyle(p, bw, bh, edgeK) : { x1: 0, y1: 0, x2: 0, y2: 0, thickness: 0 },
      edgeShadowLine: (!isObj && perspOn && p.edgeThickness > 0 && (p.edgeShadowOn ?? true) && wvGetEdgeShadowStyle(p, bw, bh, edgeK)) || { x1: 0, y1: 0, x2: 0, y2: 0, width: 0, stroke: 'none', style: {} },
      showChip: isObj ? false : (selP || ctx.annotate || !!p.group),
      chipText: chipLabel(p),
      showKeep: !!p.group,
      showHandles: selP && !inCrop && !perspOn && !p.locked,
      showPerspHandles: selP && !inCrop && perspOn && !p.locked,
      bw: bw, bh: bh, exIn: exIn,
    };
  }

  // Resize-handle geometry only (no onDown — caller wires the handler). opts.size
  // overrides the hit target box (default 38, desktop's value; mobile passes 44).
  function handles(opts) {
    opts = opts || {};
    var size = opts.size || 38;
    return HANDLE_DIRS.map(function (hd) {
      var dir = hd[0], fx = hd[1], fy = hd[2];
      return {
        dir: dir,
        style: {
          position: 'absolute', left: fx * 100 + '%', top: fy * 100 + '%', transform: 'translate(-50%,-50%)',
          width: size + 'px', height: size + 'px', display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: CURSORS[dir], touchAction: 'none', zIndex: 6,
        },
        inner: {
          width: dir.length === 2 ? '12px' : dir === 'n' || dir === 's' ? '22px' : '7px',
          height: dir.length === 2 ? '12px' : dir === 'n' || dir === 's' ? '7px' : '22px',
          background: '#fff', boxShadow: '0 0 0 1px rgba(0,0,0,.5)', borderRadius: '2px',
        },
      };
    });
  }

  // Corner + side/vert perspective-handle geometry (no onDown). bw/bh = piece box px.
  function perspHandles(p, bw, bh) {
    if (!(p.persp && p.perspOn)) return [];
    var corners = PERSP_KEYS.map(function (key) {
      return {
        kind: 'corner', key: key,
        style: {
          position: 'absolute', left: p.persp[key].x * bw + 'px', top: p.persp[key].y * bh + 'px',
          transform: 'translate(-50%,-50%)', width: '18px', height: '18px', background: 'var(--aw-accent, #A34A24)',
          boxShadow: '0 0 0 2px #fff, 0 1px 4px rgba(0,0,0,.4)', cursor: 'move', touchAction: 'none', zIndex: 9,
        },
      };
    });
    var mids = [
      ['side', 'w', 'nw', 'sw', '14px', '26px', 'ew-resize'],
      ['side', 'e', 'ne', 'se', '14px', '26px', 'ew-resize'],
      ['vert', 'n', 'nw', 'ne', '26px', '14px', 'ns-resize'],
      ['vert', 's', 'sw', 'se', '26px', '14px', 'ns-resize'],
    ].map(function (m) {
      var kind = m[0], key = m[1], a = m[2], b = m[3], w = m[4], h = m[5], cur = m[6];
      return {
        kind: kind, key: key,
        style: {
          position: 'absolute',
          left: ((p.persp[a].x + p.persp[b].x) / 2) * bw + 'px', top: ((p.persp[a].y + p.persp[b].y) / 2) * bh + 'px',
          transform: 'translate(-50%,-50%)', width: w, height: h, borderRadius: '3px',
          background: 'var(--aw-accent, #A34A24)', boxShadow: '0 0 0 2px #fff, 0 1px 4px rgba(0,0,0,.4)',
          cursor: cur, touchAction: 'none', zIndex: 9,
        },
      };
    });
    return corners.concat(mids);
  }

  // ---- hit testing (new, mobile touch) ---------------------------------------

  function pointInQuad(pt, quad) {
    var inside = false;
    for (var i = 0, j = quad.length - 1; i < quad.length; j = i++) {
      var xi = quad[i].x, yi = quad[i].y, xj = quad[j].x, yj = quad[j].y;
      var hit = ((yi > pt.y) !== (yj > pt.y)) && (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi + 1e-9) + xi);
      if (hit) inside = !inside;
    }
    return inside;
  }
  function distToSeg(pt, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var len2 = dx * dx + dy * dy;
    var t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / len2)) : 0;
    var px = a.x + t * dx, py = a.y + t * dy;
    return Math.hypot(pt.x - px, pt.y - py);
  }
  function nearQuad(pt, quad, slop) {
    for (var i = 0, j = quad.length - 1; i < quad.length; j = i++) {
      if (distToSeg(pt, quad[i], quad[j]) < slop) return true;
    }
    return false;
  }
  // pt = {xIn, yIn} in wall inches (same coordinate space as piece.xIn/yIn), so the
  // caller converts a screen/touch point through the stage's px-per-inch first.
  // opts = { slopIn } (default ~0.12in, roughly a 10px slop at typical stage scale).
  // Quad-aware: a warped piece's axis-aligned bounding box would lie about where the
  // finger actually landed, so this tests the true (possibly perspective) quad.
  function hitTest(scene, pt, opts) {
    opts = opts || {};
    var slop = opts.slopIn == null ? 0.12 : opts.slopIn;
    var pieces = scene.pieces, hidden = scene.hiddenArt || [];
    for (var i = pieces.length - 1; i >= 0; i--) {
      var p = pieces[i];
      if (p.hidden || hidden.indexOf(p.src) !== -1) continue;
      var exIn = wvScene.frameExtraIn(p);
      var bx = p.xIn - exIn, by = p.yIn - exIn, bw = p.wIn + 2 * exIn, bh = p.hIn + 2 * exIn;
      var quad;
      if (p.perspOn && p.persp) {
        quad = PERSP_KEYS.map(function (k) { return { x: bx + p.persp[k].x * bw, y: by + p.persp[k].y * bh }; });
      } else {
        quad = [{ x: bx, y: by }, { x: bx + bw, y: by }, { x: bx + bw, y: by + bh }, { x: bx, y: by + bh }];
      }
      if (pointInQuad(pt, quad) || (slop > 0 && nearQuad(pt, quad, slop))) return p.id;
    }
    return null;
  }

  return {
    lightVec: lightVec, shadowGeom: shadowGeom, warmthColor: warmthColor, exposureColor: exposureColor,
    outerLabel: outerLabel, chipLabel: chipLabel,
    wallFilter: wallFilter, ambience: ambience, guides: guides,
    pieceGeometry: pieceGeometry, handles: handles, perspHandles: perspHandles,
    hitTest: hitTest,
  };
})();
if (typeof window !== 'undefined') window.wvStage = wvStage;
