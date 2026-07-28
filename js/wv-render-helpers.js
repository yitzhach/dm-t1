// wv-render-helpers.js — perspective (Heckbert homography + mesh warp) and
// image-adjustment (CSS filter / color matrix) helpers used by the Component class
// in index.html. Extracted verbatim; must load BEFORE support.js and after wv-config.js.
// Heckbert unit-square -> quad projective mapping. p0=nw(u0v0) p1=ne(u1v0) p2=se(u1v1) p3=sw(u0v1)
function heckbertH(p0, p1, p2, p3) {
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y;
  let a13 = 0, a23 = 0;
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1;
    a13 = (dx3 * dy2 - dx2 * dy3) / den;
    a23 = (dx1 * dy3 - dx3 * dy1) / den;
  }
  const a11 = p1.x - p0.x + a13 * p1.x, a21 = p3.x - p0.x + a23 * p3.x, a31 = p0.x;
  const a12 = p1.y - p0.y + a13 * p1.y, a22 = p3.y - p0.y + a23 * p3.y, a32 = p0.y;
  return { a11, a12, a13, a21, a22, a23, a31, a32 };
}
function projectH(H, u, v) {
  const w = H.a13 * u + H.a23 * v + 1;
  return { x: (H.a11 * u + H.a21 * v + H.a31) / w, y: (H.a12 * u + H.a22 * v + H.a32) / w };
}
function matrix3dCss(H, bw, bh) {
  bw = bw || 1; bh = bh || 1;
  return 'matrix3d(' + [
    H.a11 / bw, H.a12 / bw, 0, H.a13 / bw,
    H.a21 / bh, H.a22 / bh, 0, H.a23 / bh,
    0, 0, 1, 0,
    H.a31, H.a32, 0, 1,
  ].join(',') + ')';
}
function inflateTri(d0, d1, d2, amt) {
  const cx = (d0.x + d1.x + d2.x) / 3, cy = (d0.y + d1.y + d2.y) / 3;
  const push = (p) => {
    const vx = p.x - cx, vy = p.y - cy, len = Math.hypot(vx, vy) || 1;
    return { x: p.x + (vx / len) * amt, y: p.y + (vy / len) * amt };
  };
  return [push(d0), push(d1), push(d2)];
}
function drawTriAffine(ctx, img, s0, s1, s2, d0, d1, d2) {
  ctx.save();
  // inflate the clip triangle slightly so neighboring triangles overdraw the shared
  // edge instead of leaving an anti-aliasing seam; the affine transform itself still
  // uses the original (un-inflated) points, so positioning is unaffected.
  const [i0, i1, i2] = inflateTri(d0, d1, d2, 0.75);
  ctx.beginPath();
  ctx.moveTo(i0.x, i0.y); ctx.lineTo(i1.x, i1.y); ctx.lineTo(i2.x, i2.y); ctx.closePath();
  ctx.clip();
  const denom = s0.x * (s1.y - s2.y) + s1.x * (s2.y - s0.y) + s2.x * (s0.y - s1.y);
  if (Math.abs(denom) > 1e-8) {
    const a = (d0.x * (s1.y - s2.y) + d1.x * (s2.y - s0.y) + d2.x * (s0.y - s1.y)) / denom;
    const b = (d0.y * (s1.y - s2.y) + d1.y * (s2.y - s0.y) + d2.y * (s0.y - s1.y)) / denom;
    const c = (d0.x * (s2.x - s1.x) + d1.x * (s0.x - s2.x) + d2.x * (s1.x - s0.x)) / denom;
    const dd = (d0.y * (s2.x - s1.x) + d1.y * (s0.x - s2.x) + d2.y * (s1.x - s0.x)) / denom;
    const e = (d0.x * (s1.x * s2.y - s2.x * s1.y) + d1.x * (s2.x * s0.y - s0.x * s2.y) + d2.x * (s0.x * s1.y - s1.x * s0.y)) / denom;
    const f = (d0.y * (s1.x * s2.y - s2.x * s1.y) + d1.y * (s2.x * s0.y - s0.x * s2.y) + d2.y * (s0.x * s1.y - s1.x * s0.y)) / denom;
    ctx.transform(a, b, c, dd, e, f);
    ctx.drawImage(img, 0, 0);
  }
  ctx.restore();
}
function meshWarp(ctx, src, H, grid) {
  const sw = src.width, sh = src.height;
  for (let j = 0; j < grid; j++) {
    const v0 = j / grid, v1 = (j + 1) / grid;
    for (let i = 0; i < grid; i++) {
      const u0 = i / grid, u1 = (i + 1) / grid;
      const d00 = projectH(H, u0, v0), d10 = projectH(H, u1, v0), d11 = projectH(H, u1, v1), d01 = projectH(H, u0, v1);
      const s00 = { x: u0 * sw, y: v0 * sh }, s10 = { x: u1 * sw, y: v0 * sh }, s11 = { x: u1 * sw, y: v1 * sh }, s01 = { x: u0 * sw, y: v1 * sh };
      drawTriAffine(ctx, src, s00, s10, s11, d00, d10, d11);
      drawTriAffine(ctx, src, s00, s11, s01, d00, d11, d01);
    }
  }
}

// ---- IMAGE tab adjustments (Pro Studio) ----
// Composition rule: BOTH (scene) stacks ON TOP of per-scope edits — the wall
// renders with wallAdjust then sceneAdjust, each art piece with piece.adjust
// then sceneAdjust. The same order is used on the live stage (CSS filter
// chain) and in the export canvas, so they match. Objects (cutouts) are never
// adjusted. Warmth is a soft-light tint overlay (same mechanism as ROOM LIGHT).
const ADJ_ZERO = { exposure: 0, contrast: 0, saturation: 0, warmth: 0, hue: 0 };
function adjGet(a) { return { ...ADJ_ZERO, ...(a || {}) }; }
// Phase B: preset "looks" — pure bundles of slider values. No new render path:
// picking one just writes the scope's adjust object, so stage/export parity is
// inherited from the existing adjustment pipeline.
const IMG_PRESETS = [
  { id: 'none', label: 'NONE', adj: { ...ADJ_ZERO } },
  { id: 'vivid', label: 'VIVID', adj: { exposure: 6, contrast: 18, saturation: 22, warmth: 0, hue: 0 } },
  { id: 'vividwarm', label: 'VIVID WARM', adj: { exposure: 6, contrast: 16, saturation: 18, warmth: 26, hue: 0 } },
  { id: 'vividcool', label: 'VIVID COOL', adj: { exposure: 6, contrast: 16, saturation: 18, warmth: -26, hue: 0 } },
  { id: 'mono', label: 'MONO', adj: { exposure: 0, contrast: 12, saturation: -100, warmth: 0, hue: 0 } },
  { id: 'silver', label: 'SILVERTONE', adj: { exposure: 10, contrast: -6, saturation: -100, warmth: -14, hue: 0 } },
  { id: 'fade', label: 'FADE', adj: { exposure: 10, contrast: -24, saturation: -22, warmth: 6, hue: 0 } },
  { id: 'gallery', label: 'GALLERY', adj: { exposure: 2, contrast: 10, saturation: -10, warmth: 0, hue: 0 } },
];
function adjEq(a, b) { a = adjGet(a); b = adjGet(b); return ['exposure', 'contrast', 'saturation', 'warmth', 'hue'].every((k) => a[k] === b[k]); }
function adjFilterActive(a) { a = adjGet(a); return !!(a.exposure || a.contrast || a.saturation || a.hue); }
function adjCss(a) {
  a = adjGet(a);
  const parts = [];
  if (a.exposure) parts.push('brightness(' + (1 + a.exposure / 100 * 0.5).toFixed(3) + ')');
  if (a.contrast) parts.push('contrast(' + Math.max(0, 1 + a.contrast / 100 * 0.6).toFixed(3) + ')');
  if (a.saturation) parts.push('saturate(' + Math.max(0, 1 + a.saturation / 100).toFixed(3) + ')');
  if (a.hue) parts.push('hue-rotate(' + a.hue + 'deg)');
  return parts.join(' ');
}
function adjWarmColor(v) {
  if (!v) return null;
  return v > 0 ? 'rgba(255,138,51,' + (v / 100 * 0.45).toFixed(3) + ')' : 'rgba(64,120,255,' + (-v / 100 * 0.4).toFixed(3) + ')';
}
const CTX_FILTER_OK = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
// 3x4 color matrices matching the CSS filter shorthands (Filter Effects spec).
// Only used as the export fallback when ctx.filter is unavailable.
const ADJ_I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
function adjMatMul(A, B) { // returns matrix that applies B first, then A
  const R = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) R[i * 4 + j] = A[i * 4] * B[j] + A[i * 4 + 1] * B[4 + j] + A[i * 4 + 2] * B[8 + j];
    R[i * 4 + 3] = A[i * 4] * B[3] + A[i * 4 + 1] * B[7] + A[i * 4 + 2] * B[11] + A[i * 4 + 3];
  }
  return R;
}
function adjMatrix(a) {
  a = adjGet(a);
  let M = ADJ_I;
  if (a.exposure) { const b = 1 + a.exposure / 100 * 0.5; M = adjMatMul([b, 0, 0, 0, 0, b, 0, 0, 0, 0, b, 0], M); }
  if (a.contrast) { const c = Math.max(0, 1 + a.contrast / 100 * 0.6), o = 127.5 * (1 - c); M = adjMatMul([c, 0, 0, o, 0, c, 0, o, 0, 0, c, o], M); }
  if (a.saturation) {
    const s2 = Math.max(0, 1 + a.saturation / 100);
    M = adjMatMul([
      0.213 + 0.787 * s2, 0.715 - 0.715 * s2, 0.072 - 0.072 * s2, 0,
      0.213 - 0.213 * s2, 0.715 + 0.285 * s2, 0.072 - 0.072 * s2, 0,
      0.213 - 0.213 * s2, 0.715 - 0.715 * s2, 0.072 + 0.928 * s2, 0], M);
  }
  if (a.hue) {
    const r = a.hue * Math.PI / 180, C = Math.cos(r), S = Math.sin(r);
    M = adjMatMul([
      0.213 + C * 0.787 - S * 0.213, 0.715 - C * 0.715 - S * 0.715, 0.072 - C * 0.072 + S * 0.928, 0,
      0.213 - C * 0.213 + S * 0.143, 0.715 + C * 0.285 + S * 0.140, 0.072 - C * 0.072 - S * 0.283, 0,
      0.213 - C * 0.213 - S * 0.787, 0.715 - C * 0.715 + S * 0.715, 0.072 + C * 0.928 + S * 0.072, 0], M);
  }
  return M;
}
function applyAdjustCanvas(canvas, adjList) {
  const active = (adjList || []).filter((a) => adjFilterActive(a));
  if (!active.length) return;
  const ctx = canvas.getContext('2d');
  try {
    if (CTX_FILTER_OK) {
      const tmp = document.createElement('canvas');
      tmp.width = canvas.width; tmp.height = canvas.height;
      const t = tmp.getContext('2d');
      t.filter = active.map(adjCss).join(' ');
      t.drawImage(canvas, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(tmp, 0, 0);
      ctx.restore();
    } else {
      let M = ADJ_I;
      active.forEach((a) => { M = adjMatMul(adjMatrix(a), M); });
      const im = ctx.getImageData(0, 0, canvas.width, canvas.height), d = im.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        d[i] = Math.max(0, Math.min(255, M[0] * r + M[1] * g + M[2] * b + M[3]));
        d[i + 1] = Math.max(0, Math.min(255, M[4] * r + M[5] * g + M[6] * b + M[7]));
        d[i + 2] = Math.max(0, Math.min(255, M[8] * r + M[9] * g + M[10] * b + M[11]));
      }
      ctx.putImageData(im, 0, 0);
    }
  } catch (err) { /* tainted canvas — skip adjustments rather than break export */ }
}


// ---- Phase 3: pure functions moved out of index.html's Component class ----
function wvClampPos(p, wallW, wallH) {
    // Objects (furniture cutouts) may hang past the frame edges so they can sit on the floor line.
    const mX = p.kind === 'object' ? p.wIn * 0.45 : 0;
    const mY = p.kind === 'object' ? p.hIn * 0.45 : 0;
    return {
      xIn: clamp(p.xIn, Math.min(0, wallW - p.wIn) - mX, Math.max(0, wallW - p.wIn) + mX),
      yIn: clamp(p.yIn, Math.min(0, wallH - p.hIn) - mY, Math.max(0, wallH - p.hIn) + mY),
    };
  }
function wvRafThrottle(fn) {
    let raf = null, pending = null;
    const wrapped = (e) => {
      pending = e;
      if (raf == null) raf = requestAnimationFrame(() => { raf = null; const ev = pending; pending = null; if (ev) fn(ev); });
    };
    wrapped.cancel = () => { if (raf != null) cancelAnimationFrame(raf); raf = null; pending = null; };
    return wrapped;
  }
function wvReadFileAsImage(file, dims, fullDims, cb) {
    if (!file || !file.type || file.type.indexOf('image') !== 0) return;
    const r = new FileReader();
    r.onload = () => {
      const url = r.result;
      const img = new Image();
      img.onload = () => {
        const MAX = 3000, m = Math.max(img.naturalWidth, img.naturalHeight);
        if (m > MAX) {
          const f = MAX / m;
          const c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * f);
          c.height = Math.round(img.naturalHeight * f);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const url2 = c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.86);
          const i2 = new Image();
          // Keep the full-resolution original addressable by the downscaled url's key so
          // export (renderCanvasAtScale/framedBitmap) can pull crisper pixels than the
          // on-screen working copy, without changing anything else that reads the dims map.
          fullDims[url2] = { iw: img.naturalWidth, ih: img.naturalHeight, img };
          i2.onload = () => { dims[url2] = { iw: i2.naturalWidth, ih: i2.naturalHeight, img: i2 }; cb(url2, i2); };
          i2.src = url2;
          return;
        }
        dims[url] = { iw: img.naturalWidth, ih: img.naturalHeight, img };
        cb(url, img);
      };
      img.src = url;
    };
    r.readAsDataURL(file);
  }
function wvGetEdgeStyle(p, bw, bh, k) {
    if (!p.perspOn || !p.persp) return null;
    const side = p.edgeSide ?? 'left';
    // k normalizes screen px to the 1066.7px-wide stage the edge sizing was tuned for
    const kk = k > 0 ? k : 1;
    const thickness = (p.edgeThickness ?? 12) * kk;
    const extension = p.edgeExtension ?? 0;
    
    if (side === 'left') {
      const x1 = p.persp.nw.x * bw - thickness * 0.5;
      const y1 = p.persp.nw.y * bh;
      const x2 = p.persp.sw.x * bw - thickness * 0.5;
      const y2 = p.persp.sw.y * bh;
      // Shorten by 1/15 the thickness to account for stroke width
      const offset = thickness / 15;
      const minY = Math.min(y1, y2) + offset;
      const maxY = Math.max(y1, y2) - offset;
      return { x1, y1: minY, x2, y2: maxY, thickness };
    } else {
      const x1 = p.persp.ne.x * bw + thickness * 0.5;
      const y1 = p.persp.ne.y * bh;
      const x2 = p.persp.se.x * bw + thickness * 0.5;
      const y2 = p.persp.se.y * bh;
      // Shorten by 1/15 the thickness to account for stroke width
      const offset = thickness / 15;
      const minY = Math.min(y1, y2) + offset;
      const maxY = Math.max(y1, y2) - offset;
      return { x1, y1: minY, x2, y2: maxY, thickness };
    }
  }
function wvGetEdgeShadowStyle(p, bw, bh, k) {
    const kk = k > 0 ? k : 1;
    const e = wvGetEdgeStyle(p, bw, bh, kk);
    if (!e || !(e.thickness > 0)) return null;
    const sgn = (p.edgeSide ?? 'left') === 'left' ? -1 : 1;
    const blur = (p.edgeShadowBlur ?? 6) * kk;
    // center the shadow stroke fully on the outer side of the edge (tucked 2px
    // under the edge, which is drawn on top) so it never spreads onto the artwork
    const w = e.thickness + 8 * kk;
    const dx = sgn * (e.thickness / 2 + w / 2 - 2 * kk);
    return {
      x1: e.x1 + dx, y1: e.y1, x2: e.x2 + dx, y2: e.y2,
      width: w,
      stroke: 'rgba(0,0,0,' + ((p.edgeShadowOpacity ?? 60) / 100) + ')',
      style: blur > 0 ? { filter: 'blur(' + blur + 'px)' } : {},
    };
  }
async function wvCanvasToPdfBlob(c) {
  // minimal single-page PDF wrapping the canvas as a DCT (JPEG) image
  const jpegBlob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92));
  const jpeg = new Uint8Array(await jpegBlob.arrayBuffer());
  const W = (c.width * 0.75).toFixed(2), H = (c.height * 0.75).toFixed(2); // px @96dpi -> pt
  const enc = (s) => new TextEncoder().encode(s);
  const content = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /Im0 Do Q';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>',
    '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream',
  ];
  const parts = [enc('%PDF-1.3\n')];
  const offsets = [];
  let pos = parts[0].length;
  objs.forEach((body, i) => {
    offsets.push(pos);
    const chunk = enc((i + 1) + ' 0 obj\n' + body + '\nendobj\n');
    parts.push(chunk);
    pos += chunk.length;
  });
  offsets.push(pos);
  const imgHead = enc('5 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + c.width + ' /Height ' + c.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n');
  const imgTail = enc('\nendstream\nendobj\n');
  parts.push(imgHead, jpeg, imgTail);
  pos += imgHead.length + jpeg.length + imgTail.length;
  let xref = 'xref\n0 6\n0000000000 65535 f \n';
  offsets.forEach((o) => { xref += String(o).padStart(10, '0') + ' 00000 n \n'; });
  xref += 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + pos + '\n%%EOF';
  parts.push(enc(xref));
  return new Blob(parts, { type: 'application/pdf' });
}
function wvFmtFt(inches) {
    if (WV.units === 'cm') return (Math.round(inches * 0.254) / 10).toFixed(1).replace(/\.0$/, '') + ' m';
    let ft = Math.floor(inches / 12), r = Math.round(inches % 12);
    if (r === 12) { ft++; r = 0; }
    return ft + '\u2032' + (r ? r + '\u2033' : '');
  }
function wvFmtWH(wIn, hIn) {
    if (WV.units === 'cm') return Math.round(wIn * 2.54) + ' \u00d7 ' + Math.round(hIn * 2.54) + ' cm';
    return Math.round(wIn) + '\u2033 \u00d7 ' + Math.round(hIn) + '\u2033';
  }
function wvShade(hex, mult, add) {
    const n = (hex || '#888888').replace('#', '');
    const v = n.length === 3 ? n.split('').map((ch) => parseInt(ch + ch, 16)) : [n.slice(0, 2), n.slice(2, 4), n.slice(4, 6)].map((h) => parseInt(h, 16));
    const f = (x) => clamp(Math.round(x * mult + (add || 0)), 0, 255);
    return 'rgb(' + f(v[0]) + ',' + f(v[1]) + ',' + f(v[2]) + ')';
  }
function wvDrawArtInto(ctx, p, d, ax, ay, aw, ah) {
    if (aw <= 0 || ah <= 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ax, ay, aw, ah);
    ctx.clip();
    if (p.fit === 'stretch') {
      ctx.drawImage(d.img, ax, ay, aw, ah);
    } else {
      const sc = Math.max(aw / d.iw, ah / d.ih) * p.zoom;
      const sw = aw / sc, sh = ah / sc;
      const sx = p.panX * (d.iw - sw), sy = p.panY * (d.ih - sh);
      ctx.drawImage(d.img, sx, sy, sw, sh, ax, ay, aw, ah);
    }
    ctx.restore();
  }
function wvDrawFrameFace(ctx, W, H, facePx, f, pxPerIn, lv) {
    const metal = f.profile === 'metal';
    const K = metal ? 0.3 : 0.16;
    const sides = [
      { n: { x: 0, y: -1 }, pts: [[0, 0], [W, 0], [W - facePx, facePx], [facePx, facePx]] },
      { n: { x: 0, y: 1 }, pts: [[0, H], [W, H], [W - facePx, H - facePx], [facePx, H - facePx]] },
      { n: { x: -1, y: 0 }, pts: [[0, 0], [facePx, facePx], [facePx, H - facePx], [0, H]] },
      { n: { x: 1, y: 0 }, pts: [[W, 0], [W, H], [W - facePx, H - facePx], [W - facePx, facePx]] },
    ];
    sides.forEach((sd) => {
      const dot = sd.n.x * lv.x + sd.n.y * lv.y;
      ctx.fillStyle = wvShade(f.color || '#5C4331', 1 + K * dot, metal ? dot * 14 : 0);
      ctx.beginPath();
      sd.pts.forEach((pt, i) => { if (i) ctx.lineTo(pt[0], pt[1]); else ctx.moveTo(pt[0], pt[1]); });
      ctx.closePath();
      ctx.fill();
    });
    if (metal) {
      ctx.save();
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, 'rgba(255,255,255,0.13)');
      g.addColorStop(0.5, 'rgba(255,255,255,0)');
      g.addColorStop(1, 'rgba(255,255,255,0.09)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.rect(facePx, facePx, Math.max(1, W - 2 * facePx), Math.max(1, H - 2 * facePx));
      ctx.fill('evenodd');
      ctx.restore();
    }
    if (f.profile === 'wood') {
      const b1 = facePx * 0.3, b2 = facePx * 0.72;
      ctx.lineWidth = Math.max(1, pxPerIn * 0.02);
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.strokeRect(b1, b1, W - 2 * b1, H - 2 * b1);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.strokeRect(b2, b2, W - 2 * b2, H - 2 * b2);
    }
    const edge = Math.max(1, pxPerIn * 0.02);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = edge;
    ctx.strokeRect(edge / 2, edge / 2, W - edge, H - edge);
    const lip = Math.max(1, pxPerIn * 0.045);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = lip;
    ctx.strokeRect(facePx - lip / 2, facePx - lip / 2, Math.max(1, W - 2 * facePx + lip), Math.max(1, H - 2 * facePx + lip));
  }
function wvDrawInnerLipShadow(ctx, x, y, w, h, sz, lv) {
    const strips = [
      { n: { x: 0, y: -1 }, g: [x, y, x, y + sz], rect: [x, y, w, sz] },
      { n: { x: 0, y: 1 }, g: [x, y + h, x, y + h - sz], rect: [x, y + h - sz, w, sz] },
      { n: { x: -1, y: 0 }, g: [x, y, x + sz, y], rect: [x, y, sz, h] },
      { n: { x: 1, y: 0 }, g: [x + w, y, x + w - sz, y], rect: [x + w - sz, y, sz, h] },
    ];
    strips.forEach((st) => {
      const dot = st.n.x * lv.x + st.n.y * lv.y;
      const a = 0.1 + Math.max(0, dot) * 0.2;
      const g = ctx.createLinearGradient(st.g[0], st.g[1], st.g[2], st.g[3]);
      g.addColorStop(0, 'rgba(20,15,10,' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(20,15,10,0)');
      ctx.fillStyle = g;
      ctx.fillRect(st.rect[0], st.rect[1], st.rect[2], st.rect[3]);
    });
  }
function wvSampleWallLight(img) {
    try {
      const cw = 48, ch = 48;
      const c = document.createElement('canvas'); c.width = cw; c.height = ch;
      const cx = c.getContext('2d'); cx.drawImage(img, 0, 0, cw, ch);
      const d = cx.getImageData(0, 0, cw, ch).data;
      const lum = (x0, x1, y0, y1) => { let sum = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * cw + x) * 4; sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; } return sum / n; };
      const left = lum(0, cw / 2, 0, ch), right = lum(cw / 2, cw, 0, ch);
      const top = lum(0, cw, 0, ch / 2), bot = lum(0, cw, ch / 2, ch);
      const all = lum(0, cw, 0, ch);
      const horiz = right - left, vert = top - bot;
      let angle = Math.atan2(horiz, vert) * 180 / Math.PI;
      if (angle < 0) angle += 360;
      const mag = Math.min(1, (Math.abs(horiz) + Math.abs(vert)) / 60);
      const strength = Math.round(clamp(25 + mag * 45, 20, 70));
      const exposure = Math.round(clamp((all - 128) / 128 * 30, -25, 25));
      return { angle: Math.round(angle), strength, exposure };
    } catch (e) { return null; }
  }
function wvAmbLightStyle(amb, strength, angle, lv) {
    if (amb === 'none' || strength <= 0) return false;
    const a = strength / 100;
    const base = { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 60, mixBlendMode: 'screen' };
    if (amb === 'window') {
      const deg = (angle + 180) % 360;
      base.background = 'linear-gradient(' + deg + 'deg, rgba(255,241,205,' + (a * 0.5).toFixed(3) + ') 0%, rgba(255,241,205,' + (a * 0.18).toFixed(3) + ') 32%, rgba(255,241,205,0) 62%)';
    } else {
      const cx = (50 + lv.x * 32).toFixed(1), cy = (50 + lv.y * 32).toFixed(1);
      base.background = 'radial-gradient(circle farthest-side at ' + cx + '% ' + cy + '%, rgba(255,244,214,' + (a * 0.55).toFixed(3) + ') 0%, rgba(255,244,214,0) 70%)';
    }
    return base;
  }
function wvAmbVigStyle(amb, strength) {
    if (amb === 'none' || strength <= 0) return false;
    const a = strength / 100;
    return { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 61, background: 'radial-gradient(ellipse 75% 75% at 50% 50%, rgba(20,16,12,0) 55%, rgba(20,16,12,' + (a * 0.4).toFixed(3) + ') 100%)' };
  }
function wvDrawShadowPoly(ctx, quad, geo, opacity) {
    const OFF = 12000;
    ctx.save();
    ctx.shadowColor = 'rgba(8,6,4,' + opacity + ')';
    ctx.shadowBlur = geo.std * 2;
    ctx.shadowOffsetX = OFF + geo.dx;
    ctx.shadowOffsetY = geo.dy;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    quad.forEach((q, i) => { if (i) ctx.lineTo(q.x - OFF, q.y); else ctx.moveTo(q.x - OFF, q.y); });
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
function wvApplyAdjWarmQuad(ctx, quad, p) {
    if (p.kind === 'object') return;
    const c = adjWarmColor(adjGet(p.adjust).warmth);
    if (!c) return;
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = c;
    ctx.beginPath();
    quad.forEach((q, i) => { if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
function wvApplyPieceLight(ctx, quad, p, warmColor, expColor, lv) {
    if (p.kind === 'object') return;
    const path = () => { ctx.beginPath(); quad.forEach((q, i) => { if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); };
    if (warmColor) { ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = warmColor; path(); ctx.fill(); ctx.restore(); }
    if (expColor) { ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = expColor; path(); ctx.fill(); ctx.restore(); }
    if (p.glass) {
      const xs = quad.map((q) => q.x), ys = quad.map((q) => q.y);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const R = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2;
      const g = ctx.createLinearGradient(cx + lv.x * R, cy + lv.y * R, cx - lv.x * R, cy - lv.y * R);
      g.addColorStop(0.32, 'rgba(255,255,255,0)');
      g.addColorStop(0.44, 'rgba(255,255,255,0.07)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.18)');
      g.addColorStop(0.56, 'rgba(255,255,255,0.07)');
      g.addColorStop(0.68, 'rgba(255,255,255,0)');
      ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; path(); ctx.fill(); ctx.restore();
    }
  }
function wvDrawAmbience(ctx, W, H, amb, strength, angle, lv) {
    if (amb === 'none' || strength <= 0) return;
    const a = strength / 100;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    if (amb === 'window') {
      const deg = (angle + 180) % 360, rad = deg * Math.PI / 180;
      const dx = Math.sin(rad), dy = -Math.cos(rad);
      const L = Math.abs(W * dx) + Math.abs(H * dy);
      const g = ctx.createLinearGradient(W / 2 - dx * L / 2, H / 2 - dy * L / 2, W / 2 + dx * L / 2, H / 2 + dy * L / 2);
      g.addColorStop(0, 'rgba(255,241,205,' + (a * 0.5).toFixed(3) + ')');
      g.addColorStop(0.32, 'rgba(255,241,205,' + (a * 0.18).toFixed(3) + ')');
      g.addColorStop(0.62, 'rgba(255,241,205,0)');
      ctx.fillStyle = g;
    } else {
      const cx = W * (0.5 + lv.x * 0.32), cy = H * (0.5 + lv.y * 0.32);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H));
      g.addColorStop(0, 'rgba(255,244,214,' + (a * 0.55).toFixed(3) + ')');
      g.addColorStop(0.7, 'rgba(255,244,214,0)');
      g.addColorStop(1, 'rgba(255,244,214,0)');
      ctx.fillStyle = g;
    }
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.55);
    vg.addColorStop(0, 'rgba(20,16,12,0)');
    vg.addColorStop(1, 'rgba(20,16,12,' + (a * 0.4).toFixed(3) + ')');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }
function wvDropZoneStyle(hover) {
    return {
      display: 'block', marginTop: '10px', border: '1.5px dashed ' + (hover ? 'var(--aw-accent, #A34A24)' : 'var(--aw-border-dashed,#B8B0A0)'),
      background: hover ? 'var(--aw-accent-tint,rgba(163,74,36,0.06))' : 'var(--aw-surface,#F5F3EE)', padding: '16px 12px', textAlign: 'center',
      cursor: 'pointer', font: "400 11px 'IBM Plex Mono', monospace", color: 'var(--aw-text-2,#5C564C)', letterSpacing: '0.03em',
    };
  }

// ---- Grounded soft drop shadow for objects (stage + export share this) ----
// Returns a CSS `drop-shadow(...)` string sized relative to the object's
// rendered width (refPx) so stage preview and export look the same. Angle 0 =
// straight down; increases clockwise. '' when the shadow is off.
function wvObjShadowFilter(p, refPx) {
  const on = p.objShadowOn ?? true;
  const op = p.objShadowOpacity ?? 28;
  if (!on || op <= 0 || !(refPx > 0)) return '';
  const angle = p.objShadowAngle ?? 0;
  const dist = p.objShadowDist ?? 30;
  const soft = p.objShadowSoft ?? 40;
  const offset = (dist / 100) * refPx * 0.10;
  const blur = (soft / 100) * refPx * 0.18;
  const rad = angle * Math.PI / 180;
  const dx = offset * Math.sin(rad);
  const dy = offset * Math.cos(rad);
  return 'drop-shadow(' + dx.toFixed(2) + 'px ' + dy.toFixed(2) + 'px ' + blur.toFixed(2) + 'px rgba(0,0,0,' + (op / 100) + '))';
}

// Light-tab grade colors (shared by stage overlays and canvas export).
function wvWarmthColor(w) {
  if (!w) return null;
  return w > 0 ? 'rgba(255,138,51,' + (w / 100 * 0.45).toFixed(3) + ')' : 'rgba(64,120,255,' + (-w / 100 * 0.4).toFixed(3) + ')';
}
function wvExposureColor(v) {
  if (!v) return null;
  return v > 0 ? 'rgba(255,255,255,' + (v / 100 * 0.55).toFixed(3) + ')' : 'rgba(0,0,0,' + (-v / 100 * 0.5).toFixed(3) + ')';
}
// Per-object warmth/exposure as a CSS/canvas filter string so it respects the
// object's alpha (cut-out PNGs) instead of tinting a rectangle. '' when neutral.
function wvObjGradeFilter(warmth, exposure) {
  const w = warmth || 0, e = exposure || 0;
  const parts = [];
  if (e) { parts.push('brightness(' + (1 + e / 100 * 0.38).toFixed(3) + ')'); parts.push('contrast(' + (1 + e / 100 * 0.05).toFixed(3) + ')'); }
  // Keep sepia low so warmth tints rather than desaturating toward B&W;
  // lean on saturate to preserve the object's real colors.
  if (w > 0) { parts.push('sepia(' + (w / 100 * 0.18).toFixed(3) + ')'); parts.push('saturate(' + (1 + w / 100 * 0.45).toFixed(3) + ')'); }
  else if (w < 0) { parts.push('sepia(' + (-w / 100 * 0.18).toFixed(3) + ')'); parts.push('hue-rotate(190deg)'); parts.push('saturate(' + (1 + -w / 100 * 0.35).toFixed(3) + ')'); }
  return parts.join(' ');
}

// ---- Phase 3 (step 3): repeated style-object builders from renderVals ----
const wvSwatch = (hex, active, pick) => ({ pick, style: { width: '34px', height: '34px', flex: '0 0 34px', background: hex, cursor: 'pointer', outline: active ? '2px solid var(--aw-accent, #A34A24)' : '1px solid var(--aw-border,#C9C2B4)', outlineOffset: '2px' } });
const wvTabBtn = (active) => ({ flex: 1, minHeight: '44px', cursor: 'pointer', background: active ? 'var(--aw-fill,#1B1917)' : 'none', color: active ? 'var(--aw-fill-fg,#EDEAE3)' : 'var(--aw-text-2,#5C564C)', border: '1px solid ' + (active ? 'var(--aw-fill,#1B1917)' : 'var(--aw-border,#C9C2B4)'), font: "600 10px 'IBM Plex Mono', monospace", letterSpacing: '.06em', padding: '0 2px' });
const wvToolBtn = (enabled) => ({ minHeight: '34px', height: '34px', padding: '0 11px', cursor: enabled ? 'pointer' : 'default', background: 'none', color: enabled ? 'var(--aw-ink,#1B1917)' : 'var(--aw-disabled-ink,#B8B1A3)', border: '1px solid ' + (enabled ? 'var(--aw-ink,#1B1917)' : 'var(--aw-disabled-border,#D6CFC2)'), font: "600 11px 'IBM Plex Mono',monospace", letterSpacing: '.06em', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px' });
