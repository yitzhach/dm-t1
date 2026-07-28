// wv-export.js — the one export path (Core, stage 3 of MOBILE_PLAN.md).
// buildCanvas / renderCanvasAtScale / framedBitmap / drawCaptionBar, lifted verbatim
// out of index.html and threaded with (scene, ctx, opts) instead of reading `this`.
// Load after wv-config.js, wv-render-helpers.js, wv-scene.js, wv-stage.js.
//
// ctx = {
//   dims, fullDims,            // image maps (live Image objects — never serialized)
//   frameCache,                // shared mutable cache object, owned by the shell
//   cacheScope,                // 'stage' | 'export' — separate cache slots (see below)
//   accent,                    // measure-annotation colour
//   fmtMeasureLen, fmtMeasureDelta,
// }
//
// Framed-bitmap cache (the §7.2 carry-over): the cache slot is now
// `<pieceId>@<scope>` and the key carries the exact pxPerIn instead of
// Math.round(pxPerIn * 4). The stage and the export therefore no longer share a
// slot, and a rounded-key collision can no longer hand the export a bitmap
// rasterised at stage resolution. Rekeying on exact pxPerIn was measured
// byte-identical at stage 2; the scope split only removes mutual eviction.

var wvExport = (function () {
  function wallWIn(scene) { return wvScene.wallWIn(scene); }
  function wallHIn(scene, ctx) { return wvScene.wallHIn(scene, ctx.dims); }
  function wallLabel(scene, ctx) {
    return 'WALL \u2248 ' + wvFmtFt(wallWIn(scene)) + ' W \u00d7 ' + wvFmtFt(wallHIn(scene, ctx)) + ' H';
  }
  function visibleArt(scene) {
    return scene.pieces.filter(function (p) { return p.kind !== 'object' && !scene.hiddenArt.includes(p.src) && !p.hidden; });
  }

  function framedBitmap(scene, p, artPxW, ctx) {
    // Frame + mat + art baked into one bitmap. The mesh warp / DOM matrix3d then
    // transforms this bitmap, so frames follow the perspective exactly (stage = export).
    const f = p.frame, d = ctx.fullDims[p.src] || ctx.dims[p.src];
    if (!f || f.profile === 'none' || !d) return null;
    const pxPerIn = clamp((artPxW || 600) / Math.max(1, p.wIn), 2, 80);
    const lightB = Math.round(scene.lightAngle / 30) % 12;
    const key = [p.src.length, p.src.slice(0, 64), p.wIn.toFixed(2), p.hIn.toFixed(2), JSON.stringify(f), p.fit, p.zoom.toFixed(3), p.panX.toFixed(3), p.panY.toFixed(3), pxPerIn.toFixed(4), lightB].join('|');
    const slot = p.id + '@' + (ctx.cacheScope || 'stage');
    const cached = ctx.frameCache[slot];
    if (cached && cached.key === key) return cached;
    const ex = wvScene.frameExtraIn(p);
    const W = Math.max(8, Math.round((p.wIn + 2 * ex) * pxPerIn));
    const H = Math.max(8, Math.round((p.hIn + 2 * ex) * pxPerIn));
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const cx = c.getContext('2d');
    const facePx = (f.faceIn || 0.5) * pxPerIn;
    const lv = wvStage.lightVec(scene);
    wvDrawFrameFace(cx, W, H, facePx, f, pxPerIn, lv);
    const inX = facePx, inY = facePx, inW = W - 2 * facePx, inH = H - 2 * facePx;
    if (f.profile === 'float') {
      cx.fillStyle = f.matColor || '#F6F2E8';
      cx.fillRect(inX, inY, inW, inH);
      const gapPx = (f.gapIn ?? 0.35) * pxPerIn;
      const ax = inX + gapPx, ay = inY + gapPx, aw = Math.max(1, inW - 2 * gapPx), ah = Math.max(1, inH - 2 * gapPx);
      wvDrawInnerLipShadow(cx, inX, inY, inW, inH, Math.max(1.5, gapPx * 0.6), lv);
      cx.save();
      cx.shadowColor = 'rgba(10,8,6,0.45)';
      cx.shadowBlur = Math.max(2, gapPx * 0.9);
      cx.shadowOffsetX = -lv.x * gapPx * 0.5;
      cx.shadowOffsetY = -lv.y * gapPx * 0.5;
      cx.fillStyle = '#8d867c';
      cx.fillRect(ax, ay, aw, ah);
      cx.restore();
      wvDrawArtInto(cx, p, d, ax, ay, aw, ah);
    } else {
      const matPx = (f.matIn || 0) * pxPerIn;
      if (matPx > 0.5) { cx.fillStyle = f.matColor || '#F6F2E8'; cx.fillRect(inX, inY, inW, inH); }
      const ax = inX + matPx, ay = inY + matPx, aw = Math.max(1, inW - 2 * matPx), ah = Math.max(1, inH - 2 * matPx);
      if (matPx > 0.5 && f.matDouble) {
        const rev = 0.3 * pxPerIn;
        cx.fillStyle = wvShade(f.matColor || '#F6F2E8', 0.86, -6);
        cx.fillRect(ax - rev, ay - rev, aw + 2 * rev, ah + 2 * rev);
      }
      cx.fillStyle = '#FFFFFF';
      cx.fillRect(ax, ay, aw, ah);
      wvDrawArtInto(cx, p, d, ax, ay, aw, ah);
      if (matPx > 0.5) {
        const core = Math.max(1, 0.06 * pxPerIn);
        cx.strokeStyle = 'rgba(255,255,253,0.95)';
        cx.lineWidth = core;
        cx.strokeRect(ax - core / 2, ay - core / 2, aw + core, ah + core);
        cx.strokeStyle = 'rgba(70,58,45,0.3)';
        cx.lineWidth = 1;
        cx.strokeRect(ax - core - 0.5, ay - core - 0.5, aw + 2 * core + 1, ah + 2 * core + 1);
      }
      wvDrawInnerLipShadow(cx, inX, inY, inW, inH, Math.max(1.5, 0.22 * pxPerIn), lv);
    }
    const entry = { key, canvas: c, url: c.toDataURL('image/jpeg', 0.9) };
    ctx.frameCache[slot] = entry;
    return entry;
  }

  // opts = { preset, clean, cropX, caption }
  function buildCanvas(scene, ctx, opts) {
    opts = opts || {};
    // Render at a higher resolution than the final export, then downscale — the
    // downscale blur hides any residual mesh-warp seams from the perspective triangles.
    let baseW = 1600;
    if (opts.preset === 'print') baseW = clamp(Math.round(wallWIn(scene) * 300), 1600, 4000);
    const SS = baseW > 2400 ? 1.5 : 2;
    const full = renderCanvasAtScale(scene, ctx, { scale: SS, baseW: baseW, clean: !!opts.clean });
    if (!full) return null;
    let sx = 0, sy = 0, sw = full.width, sh = full.height;
    if (opts.preset === 'square' || opts.preset === 'social45') {
      const ar = opts.preset === 'square' ? 1 : 0.8;
      const pan = scene.exportCropX ?? 0.5;
      if (full.width / full.height >= ar) { sw = Math.round(full.height * ar); sx = Math.round(pan * (full.width - sw)); }
      else { sh = Math.round(full.width / ar); sy = Math.round(pan * (full.height - sh)); }
    }
    const outW = Math.round(sw / SS), outH = Math.round(sh / SS);
    const out = document.createElement('canvas');
    out.width = outW; out.height = outH;
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(full, sx, sy, sw, sh, 0, 0, outW, outH);
    if (scene.exportCaption) return drawCaptionBar(scene, ctx, out);
    return out;
  }

  // opts = { scale, baseW, clean }
  function renderCanvasAtScale(scene, ctxIn, opts) {
    opts = opts || {};
    const scale = opts.scale, baseW = opts.baseW, clean = opts.clean;
    const { wall, annotate } = scene;
    const pieces = scene.pieces.filter((p) => !scene.hiddenArt.includes(p.src) && !p.hidden);
    const wd = ctxIn.fullDims[wall.src] || ctxIn.dims[wall.src];
    if (!wd) return null;
    const W = Math.round((baseW || 1600) * scale), H = Math.round(W * (wd.ih / wd.iw));
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.drawImage(wd.img, 0, 0, W, H);
    const ppi = W / wallWIn(scene);
    const proOn = scene.pro && WV.features.proMode !== false;
    const lightVec = wvStage.lightVec(scene);
    const warmColor = proOn ? wvStage.warmthColor(scene) : null;
    const expColor = proOn ? wvStage.exposureColor(scene) : null;
    if (proOn) {
      // wall adjustments (WALL scope, then BOTH scope) — canvas holds only the wall here
      applyAdjustCanvas(c, [scene.wallAdjust, scene.sceneAdjust]);
      const wwc = adjWarmColor(adjGet(scene.wallAdjust).warmth);
      if (wwc) { ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = wwc; ctx.fillRect(0, 0, W, H); ctx.restore(); }
      const bgw = wvWarmthColor(scene.bgWarmth);
      if (bgw) { ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = bgw; ctx.fillRect(0, 0, W, H); ctx.restore(); }
      const bge = wvExposureColor(scene.bgExposure);
      if (bge) { ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = bge; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    }
    pieces.forEach((p) => {
      const exIn = wvScene.frameExtraIn(p);
      const bx = (p.xIn - exIn) * ppi, by = (p.yIn - exIn) * ppi, bw = (p.wIn + 2 * exIn) * ppi, bh = (p.hIn + 2 * exIn) * ppi;
      const d = ctxIn.fullDims[p.src] || ctxIn.dims[p.src];
      const fbe = exIn > 0 && d ? framedBitmap(scene, p, Math.min(2400, Math.max(200, p.wIn * ppi)), ctxIn) : null;
      const fbc = fbe ? fbe.canvas : null;
      if (!d) { if (p.kind !== 'object') { ctx.fillStyle = '#ddd'; ctx.fillRect(bx, by, bw, bh); } return; }
      if (p.kind === 'object') {
        ctx.save();
        const objSh = wvObjShadowFilter(p, bw);
        const objRot = p.rot || 0;
        ctx.translate(bx + bw / 2, by + bh / 2);
        if (objRot) ctx.rotate(objRot * Math.PI / 180);
        if (p.flip) ctx.scale(-1, 1);
        const wc = proOn ? wvWarmthColor(p.owWarmth) : null;
        const ec = proOn ? wvExposureColor(p.owExposure) : null;
        if (proOn && (wc || ec)) {
          const ow = Math.max(1, Math.round(bw)), oh = Math.max(1, Math.round(bh));
          const off = document.createElement('canvas'); off.width = ow; off.height = oh;
          const octx = off.getContext('2d');
          octx.drawImage(d.img, 0, 0, ow, oh);
          octx.globalCompositeOperation = 'soft-light';
          if (wc) { octx.fillStyle = wc; octx.fillRect(0, 0, ow, oh); }
          if (ec) { octx.fillStyle = ec; octx.fillRect(0, 0, ow, oh); }
          octx.globalCompositeOperation = 'destination-in';
          octx.drawImage(d.img, 0, 0, ow, oh);
          if (objSh) { try { ctx.filter = objSh; } catch (err) {} }
          ctx.drawImage(off, -bw / 2, -bh / 2, bw, bh);
        } else {
          if (objSh) { try { ctx.filter = objSh; } catch (err) {} }
          ctx.drawImage(d.img, -bw / 2, -bh / 2, bw, bh);
        }
        ctx.restore();
        return;
      }
      if (p.perspOn && p.persp) {
        let off = fbc;
        if (!off) {
          const ow = Math.max(1, Math.round(bw)), oh = Math.max(1, Math.round(bh));
          off = document.createElement('canvas');
          off.width = ow; off.height = oh;
          const octx = off.getContext('2d');
          if (p.fit === 'stretch') {
            octx.drawImage(d.img, 0, 0, ow, oh);
          } else {
            const sc2 = Math.max(ow / d.iw, oh / d.ih) * p.zoom;
            const sw2 = ow / sc2, sh2 = oh / sc2;
            const sx2 = p.panX * (d.iw - sw2), sy2 = p.panY * (d.ih - sh2);
            octx.drawImage(d.img, sx2, sy2, sw2, sh2, 0, 0, ow, oh);
          }
        }
        if (proOn && (adjFilterActive(p.adjust) || adjFilterActive(scene.sceneAdjust))) {
          if (off === fbc) { const cp = document.createElement('canvas'); cp.width = off.width; cp.height = off.height; cp.getContext('2d').drawImage(off, 0, 0); off = cp; }
          applyAdjustCanvas(off, [p.adjust, scene.sceneAdjust]);
        }
        const sc = p.scale ?? 1;
        const scaledBw = bw * sc, scaledBh = bh * sc;
        const centerX = bx + bw / 2, centerY = by + bh / 2;
        const corner = (key) => ({ x: centerX + (p.persp[key].x * bw - bw / 2) * sc, y: centerY + (p.persp[key].y * bh - bh / 2) * sc });
        const quadPts = PERSP_KEYS.map((k) => corner(k));
        if (proOn && (p.shadowOn ?? true) && (p.shadowOpacity ?? 28) > 0) {
          wvDrawShadowPoly(ctx, quadPts, wvStage.shadowGeom(scene, ppi), (p.shadowOpacity ?? 28) / 100);
        }
        const H = heckbertH(corner('nw'), corner('ne'), corner('se'), corner('sw'));
        meshWarp(ctx, off, H, 36);
        if (proOn) wvApplyAdjWarmQuad(ctx, quadPts, p);
        if (proOn) wvApplyPieceLight(ctx, quadPts, p, warmColor, expColor, lightVec);
        // Draw edge if visible
        if (p.edgeThickness > 0 && p.edgeSide) {
          const thickness = p.edgeThickness * scale * 1.5;
          const side = p.edgeSide;
          const sgn = side === 'left' ? -1 : 1;
          const kt = side === 'left' ? 'nw' : 'ne', kb = side === 'left' ? 'sw' : 'se';
          const x1 = corner(kt).x + sgn * thickness * 0.5;
          const y1 = corner(kt).y;
          const x2 = corner(kb).x + sgn * thickness * 0.5;
          const y2 = corner(kb).y;
          const offset = thickness / 20;
          const minY = Math.min(y1, y2) - offset;
          const maxY = Math.max(y1, y2) + offset;
          // Draw shadow if enabled (per-piece)
          if ((p.edgeShadowOn ?? true) && (p.edgeShadowOpacity ?? 60) > 0) {
            const shBlur = (p.edgeShadowBlur ?? 6) * scale * 1.5;
            ctx.save();
            if (shBlur > 0) ctx.filter = 'blur(' + shBlur.toFixed(1) + 'px)';
            ctx.strokeStyle = 'rgba(0,0,0,' + ((p.edgeShadowOpacity ?? 60) / 100) + ')';
            ctx.lineWidth = thickness + 8;
            ctx.lineCap = 'butt';
            // shadow sits fully on the outer side of the edge (2px tucked under it)
            const shDx = sgn * (thickness / 2 + (thickness + 8) / 2 - 2);
            ctx.beginPath();
            ctx.moveTo(x1 + shDx, minY);
            ctx.lineTo(x2 + shDx, maxY);
            ctx.stroke();
            ctx.restore();
          }
          // Draw edge
          ctx.strokeStyle = '#7A7570';
          ctx.lineWidth = thickness;
          ctx.lineCap = 'butt';
          ctx.beginPath();
          ctx.moveTo(x1, minY);
          ctx.lineTo(x2, maxY);
          ctx.stroke();
        }
        return;
      }
      const rectQuad = [{ x: bx, y: by }, { x: bx + bw, y: by }, { x: bx + bw, y: by + bh }, { x: bx, y: by + bh }];
      const sc = p.scale ?? 1;
      if (sc !== 1) {
        const cx = bx + bw / 2, cy = by + bh / 2;
        rectQuad.forEach((pt) => {
          pt.x = cx + (pt.x - cx) * sc;
          pt.y = cy + (pt.y - cy) * sc;
        });
      }
      if (proOn) {
        if ((p.shadowOn ?? true) && (p.shadowOpacity ?? 28) > 0) {
          wvDrawShadowPoly(ctx, rectQuad, wvStage.shadowGeom(scene, ppi), (p.shadowOpacity ?? 28) / 100);
        }
      } else {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.36)';
        ctx.shadowBlur = W * 0.022;
        ctx.shadowOffsetY = W * 0.007;
        ctx.fillStyle = '#9a938a';
        ctx.fillRect(bx, by, bw, bh);
        ctx.restore();
      }
      const needsAdj = proOn && (adjFilterActive(p.adjust) || adjFilterActive(scene.sceneAdjust));
      if (needsAdj) {
        // draw the piece into an offscreen, adjust it there, then composite —
        // keeps the adjustment clipped to the piece exactly like the stage CSS filter
        const ow = Math.max(1, Math.round(bw)), oh = Math.max(1, Math.round(bh));
        const off = document.createElement('canvas');
        off.width = ow; off.height = oh;
        const octx2 = off.getContext('2d');
        if (fbc) octx2.drawImage(fbc, 0, 0, ow, oh);
        else if (p.fit === 'stretch') octx2.drawImage(d.img, 0, 0, ow, oh);
        else {
          const sc2 = Math.max(ow / d.iw, oh / d.ih) * p.zoom;
          const sw2 = ow / sc2, sh2 = oh / sc2;
          const sx2 = p.panX * (d.iw - sw2), sy2 = p.panY * (d.ih - sh2);
          octx2.drawImage(d.img, sx2, sy2, sw2, sh2, 0, 0, ow, oh);
        }
        applyAdjustCanvas(off, [p.adjust, scene.sceneAdjust]);
        ctx.drawImage(off, bx, by, bw, bh);
      } else if (fbc) {
        ctx.drawImage(fbc, bx, by, bw, bh);
      } else if (p.fit === 'stretch') {
        ctx.drawImage(d.img, bx, by, bw, bh);
      } else {
        const sc = Math.max(bw / d.iw, bh / d.ih) * p.zoom;
        const sw = bw / sc, sh = bh / sc;
        const sx = p.panX * (d.iw - sw), sy = p.panY * (d.ih - sh);
        ctx.drawImage(d.img, sx, sy, sw, sh, bx, by, bw, bh);
      }
      if (proOn) wvApplyAdjWarmQuad(ctx, rectQuad, p);
      if (proOn) wvApplyPieceLight(ctx, rectQuad, p, warmColor, expColor, lightVec);
    });
    if (proOn) wvDrawAmbience(ctx, W, H, scene.amb, scene.lightStrength, scene.lightAngle, lightVec);
    if (proOn) {
      // BOTH-scope warmth covers the whole scene (matches the stage overlay)
      const scw = adjWarmColor(adjGet(scene.sceneAdjust).warmth);
      if (scw) { ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = scw; ctx.fillRect(0, 0, W, H); ctx.restore(); }
      const allw = wvWarmthColor(scene.allWarmth);
      if (allw) { ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = allw; ctx.fillRect(0, 0, W, H); ctx.restore(); }
      const alle = wvExposureColor(scene.allExposure);
      if (alle) { ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = alle; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    }
    if (annotate && !clean) {
      const fs = Math.round(W * 0.014);
      ctx.font = '500 ' + fs + 'px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 2;
      const y0 = H * 0.035, xl = W * 0.07, xr = W * 0.93;
      ctx.beginPath();
      ctx.moveTo(xl, y0 + 14); ctx.lineTo(xl, y0); ctx.lineTo(xr, y0); ctx.lineTo(xr, y0 + 14);
      ctx.stroke();
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 6;
      ctx.fillStyle = '#fff';
      ctx.fillText(wallLabel(scene, ctxIn), W / 2, y0 + fs + 16);
      ctx.restore();
      pieces.forEach((p) => {
        if (p.kind === 'object') return;
        const text = wvStage.chipLabel(p);
        const exIn2 = wvScene.frameExtraIn(p);
        const tx = (p.xIn + p.wIn / 2) * ppi, ty = (p.yIn + p.hIn + exIn2) * ppi + fs + 14;
        const tw = ctx.measureText(text).width;
        ctx.fillStyle = 'rgba(22,20,18,0.82)';
        ctx.fillRect(tx - tw / 2 - 10, ty - fs - 6, tw + 20, fs + 14);
        ctx.fillStyle = '#F2EFE9';
        ctx.fillText(text, tx, ty - 2);
      });
      const wallW2 = wallWIn(scene), wallH2 = wallHIn(scene, ctxIn);
      const measCalibrated2 = !!(scene.wall && scene.wall.calibrated);
      const measAccent = WV.brand.accentColor || (ctxIn.accent ?? '#A34A24');
      (scene.measures || []).forEach((m) => {
        const mx1 = m.x1 * W, my1 = m.y1 * H, mx2 = m.x2 * W, my2 = m.y2 * H;
        ctx.strokeStyle = measAccent;
        ctx.fillStyle = measAccent;
        ctx.lineWidth = Math.max(2, Math.round(W * 0.0015));
        ctx.beginPath(); ctx.moveTo(mx1, my1); ctx.lineTo(mx2, my2); ctx.stroke();
        [[mx1, my1], [mx2, my2]].forEach(([px, py]) => {
          ctx.beginPath(); ctx.arc(px, py, Math.max(4, W * 0.003), 0, Math.PI * 2); ctx.fill();
        });
        const dxIn = Math.abs((m.x2 - m.x1) * wallW2);
        const dyIn = Math.abs((m.y2 - m.y1) * wallH2);
        const len = Math.hypot(dxIn, dyIn);
        const ang = (dxIn < 1e-6 && dyIn < 1e-6) ? 0 : Math.round(Math.atan2(dyIn, dxIn) * 180 / Math.PI);
        const lenText = (measCalibrated2 ? '' : '\u2248 ') + ctxIn.fmtMeasureLen(len);
        const detailText = '\u2220 ' + ang + '\u00b0 \u00b7 \u0394 ' + ctxIn.fmtMeasureDelta(dxIn) + ' \u00d7 ' + ctxIn.fmtMeasureDelta(dyIn);
        const mx = (mx1 + mx2) / 2, my = (my1 + my2) / 2;
        ctx.textAlign = 'center';
        const lenFs = Math.round(fs * 1.05), detailFs = Math.round(fs * 0.82);
        ctx.font = '600 ' + lenFs + 'px "IBM Plex Mono", monospace';
        const w1 = ctx.measureText(lenText).width;
        ctx.font = '400 ' + detailFs + 'px "IBM Plex Mono", monospace';
        const w2 = ctx.measureText(detailText).width;
        const boxW = Math.max(w1, w2) + 20, boxH = lenFs + detailFs + 20;
        ctx.fillStyle = 'rgba(20,18,16,0.9)';
        ctx.fillRect(mx - boxW / 2, my - boxH / 2, boxW, boxH);
        ctx.fillStyle = '#EDEAE3';
        ctx.font = '600 ' + lenFs + 'px "IBM Plex Mono", monospace';
        ctx.fillText(lenText, mx, my - boxH / 2 + lenFs + 4);
        ctx.fillStyle = '#B8B2A6';
        ctx.font = '400 ' + detailFs + 'px "IBM Plex Mono", monospace';
        ctx.fillText(detailText, mx, my - boxH / 2 + lenFs + detailFs + 8);
      });
    }
    if (!clean && WV.features.watermark !== false) {
      const wm = (WV.watermarkText || '\u00A9 ' + WV.brand.name) + ' ' + new Date().getFullYear();
      const wfs = Math.round(W * 0.011);
      ctx.font = '500 ' + wfs + 'px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 4;
      ctx.fillText(wm, W * 0.02, H - W * 0.016);
    }
    return c;
  }

  function drawCaptionBar(scene, ctxIn, src) {
    const art = visibleArt(scene);
    const W = src.width;
    const barH = Math.max(70, Math.round(W * 0.088));
    const out = document.createElement('canvas');
    out.width = W; out.height = src.height + barH;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#1B1917';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(src, 0, 0);
    const padX = Math.round(W * 0.038);
    const cy = src.height + barH / 2;
    const titleFs = Math.round(barH * 0.30);
    const subFs = Math.round(barH * 0.21);
    let leftText = '', subText = '';
    if (art.length === 1) { leftText = art[0].title || 'Artwork'; subText = wvStage.outerLabel(art[0]); }
    else if (art.length > 1) { leftText = art.length + ' pieces'; subText = art.slice(0, 3).map((p) => wvStage.outerLabel(p)).join('   \u00b7   '); }
    else { leftText = (WV.brand && WV.brand.name) || 'Wall mockup'; subText = ''; }
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#EDEAE3';
    ctx.font = "600 " + titleFs + "px 'Bodoni Moda', Georgia, serif";
    ctx.fillText(leftText, padX, subText ? cy - subFs * 0.7 : cy);
    if (subText) {
      ctx.fillStyle = '#B8B2A6';
      ctx.font = "500 " + subFs + "px 'IBM Plex Mono', monospace";
      ctx.fillText(subText, padX, cy + titleFs * 0.62);
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = '#8A8378';
    ctx.font = "500 " + subFs + "px 'IBM Plex Mono', monospace";
    ctx.fillText(wallLabel(scene, ctxIn), W - padX, cy);
    return out;
  }

  return {
    framedBitmap: framedBitmap,
    buildCanvas: buildCanvas,
    renderCanvasAtScale: renderCanvasAtScale,
    drawCaptionBar: drawCaptionBar,
    wallLabel: wallLabel,
    visibleArt: visibleArt,
  };
})();
