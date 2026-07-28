// wv-config.js — white-label config + built-in catalog/wall/object data.
// Extracted verbatim from index.html's data-dc-script block. Must load BEFORE support.js.
// Host pages setting window.WV_CONFIG must do so before this script runs
// (the #wvcfg URL-hash mechanism is unaffected).
// ---------------------------------------------------------------------------
// WHITE-LABEL CONFIG
// Everything brand-, catalog-, and feature-specific flows through ONE config
// object. Defaults reproduce the Isaac Anderson site exactly (no config = no
// change). A host page overrides it by embedding this page with
//   #wvcfg=<base64url(JSON)>   in the URL (see configurator.html), or by
// setting window.WV_CONFIG before this script runs.
// Lengths: catalog widthIn/heightIn are inches; widthCm/heightCm accepted too;
// walls take widthFt or widthM. units:'in'|'cm' changes DISPLAY only.
// tier:'free' forces watermark on, caps catalog at 3, disables Pro Studio.
// embed:true hides site chrome and bridges keep/inquire/export via postMessage
// ({source:'wall-visualizer', type:'keep'|'inquire'|'export', ...}).
const WV_DEFAULTS = {
  brand: {
    name: 'Isaac Anderson', badge: 'ART', logoUrl: '', font: '',
    accentColor: '', // '' -> the accent tweak/prop keeps working
    email: 'isaac@isaacandersonart.com', phone: '949-813-5258',
    instagram: 'https://www.instagram.com/isaacandersonart/',
    footerNote: 'Somerset, KY \u00b7 Laguna Beach, CA',
  },
  catalog: null,   // null -> built-in DEFAULT_CATALOG
  catalogUrl: '',  // optional JSON feed (array or {catalog:[...]}) appended to catalog
  walls: null,     // null -> built-in DEFAULT_WALLS; or [{src, widthFt|widthM, label}]
  objects: null,
  units: 'in',
  tier: 'pro',
  features: { proMode: true, prices: true, watermark: false, contactForm: true, keepThisCta: true, customWalls: true },
  watermarkText: '\u00A9 Isaac Anderson Art', // year is appended
  inquireUrl: '',
  embed: false,
};
function wvMerge(base, over) {
  if (!over || typeof over !== 'object') return base;
  const out = { ...base };
  Object.keys(over).forEach((k) => {
    const b = base[k], o = over[k];
    out[k] = (b && o && typeof b === 'object' && typeof o === 'object' && !Array.isArray(b) && !Array.isArray(o)) ? wvMerge(b, o) : (o === undefined ? b : o);
  });
  return out;
}
function wvReadRaw() {
  try {
    const m = (location.hash + '&' + location.search).match(/wvcfg=([A-Za-z0-9\-_%=]+)/);
    if (m) {
      const b64 = decodeURIComponent(m[1]).replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(b64))));
    }
  } catch (err) { console.warn('wall-visualizer: bad wvcfg param', err); }
  try { if (window.WV_CONFIG) return window.WV_CONFIG; } catch (err) {}
  return null;
}
const WV_RAW = wvReadRaw();
const WV_HAS_CUSTOM = !!WV_RAW;
const WV = wvMerge(WV_DEFAULTS, WV_RAW || {});
if (WV_HAS_CUSTOM) {
  // Custom brands must not inherit Isaac-specific chrome they didn't ask for.
  const rb = (WV_RAW && WV_RAW.brand) || {};
  ['badge', 'email', 'phone', 'instagram', 'footerNote'].forEach((k) => { if (rb[k] === undefined) WV.brand[k] = ''; });
  if (!(WV_RAW && WV_RAW.watermarkText)) WV.watermarkText = '\u00A9 ' + WV.brand.name;
}
if (WV.tier === 'free') WV.features = { ...WV.features, proMode: false, watermark: true };
const CONTACT_EMAIL = WV.brand.email;
const CONTACT_PHONE = WV.brand.phone;
const INSTAGRAM_URL = WV.brand.instagram;
const INQUIRE_URL = WV.inquireUrl;
const DEFAULT_CATALOG = [
  { id: 'sample', title: 'Sample — Horizon Study', src: 'images/art-sample.png', widthIn: 44, heightIn: 61, price: '$4,800' },
  { id: 'horizon', title: 'Horizon Abstract', src: 'images/art-horizon.jpg', widthIn: 48, heightIn: 48, price: '$3,600' },
  { id: 'texture', title: 'Layered Texture', src: 'images/art-abstract.png', widthIn: 40, heightIn: 50, price: '$3,200' },
  { id: 'ph1', title: 'Placeholder I', src: 'images/ph-1.svg', widthIn: 36, heightIn: 48, price: '$2,400' },
  { id: 'ph2', title: 'Placeholder II', src: 'images/ph-2.svg', widthIn: 48, heightIn: 36, price: '$2,400' },
  { id: 'ph3', title: 'Placeholder III', src: 'images/ph-3.svg', widthIn: 30, heightIn: 40, price: '$1,800' },
];
const DEFAULT_WALLS = [
  { id: 'gallery', label: 'Gallery', src: 'images/wall-blank.png', wallWidthFt: 12, iw: 1131, ih: 944 },
  { id: 'warm', label: 'Warm', src: 'images/wall-warm.png', wallWidthFt: 12, iw: 1131, ih: 944 },
  { id: 'dusk', label: 'Dusk', src: 'images/wall-dusk.png', wallWidthFt: 12, iw: 1131, ih: 944 },
  { id: 'canopy-concrete', label: 'Canopy — Concrete', src: 'images/wall-canopy-concrete.png', wallWidthFt: 10, iw: 1024, ih: 1024 },
  { id: 'canopy-grass', label: 'Canopy — Grass', src: 'images/wall-canopy-grass.png', wallWidthFt: 10, iw: 1024, ih: 1024 },
];
const DEFAULT_OBJECTS = [
  { id: 'ob-bench', title: 'Bench', src: 'images/obj-bench.png', widthIn: 72 },
  { id: 'ob-couch', title: 'Couch', src: 'images/obj-couch.svg', widthIn: 84 },
  { id: 'ob-console', title: 'Console', src: 'images/obj-console.svg', widthIn: 60 },
  { id: 'ob-plant', title: 'Plant', src: 'images/obj-plant.svg', widthIn: 30 },
  { id: 'ob-lamp', title: 'Floor lamp', src: 'images/obj-lamp.svg', widthIn: 24 },
];
function wvNormCatalog(list) {
  return (list || []).filter((c) => c && c.src).map((c, i) => ({
    id: c.id || 'c' + i,
    title: c.title || 'Untitled',
    src: c.src,
    widthIn: c.widthCm ? Number(c.widthCm) / 2.54 : (Number(c.widthIn) || 24),
    heightIn: c.heightCm ? Number(c.heightCm) / 2.54 : (Number(c.heightIn) || 30),
    price: c.price || '',
    url: c.url || '',
  }));
}
const CATALOG = (WV.catalog ? wvNormCatalog(WV.catalog) : DEFAULT_CATALOG).slice(0, WV.tier === 'free' ? 3 : undefined);
const WALLS = WV.walls
  ? WV.walls.filter((w) => w && w.src).map((w, i) => ({ id: w.id || 'wl' + i, label: w.label || 'Wall ' + (i + 1), src: w.src, wallWidthFt: w.widthM ? Number(w.widthM) * 3.28084 : (Number(w.widthFt) || 12), iw: 0, ih: 0 }))
  : DEFAULT_WALLS;
const OBJECTS = WV.objects
  ? WV.objects.filter((o) => o && o.src).map((o, i) => ({ id: o.id || 'ob' + i, title: o.title || 'Object', src: o.src, widthIn: o.widthCm ? Number(o.widthCm) / 2.54 : (Number(o.widthIn) || 36) }))
  : DEFAULT_OBJECTS;
const HANDLE_DIRS = [
  ['nw', 0, 0], ['ne', 1, 0], ['sw', 0, 1], ['se', 1, 1],
  ['n', 0.5, 0], ['s', 0.5, 1], ['w', 0, 0.5], ['e', 1, 0.5],
];
const CURSORS = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PERSP_KEYS = ['nw', 'ne', 'se', 'sw'];
const IDENTITY_PERSP = { nw: { x: 0, y: 0 }, ne: { x: 1, y: 0 }, se: { x: 1, y: 1 }, sw: { x: 0, y: 1 } };
const FRAME_PROFILES = {
  float: { face: 0.75, faceMin: 0.375, faceMax: 1.5, finishes: [['Oak', '#C9A876'], ['Black', '#26221E'], ['White', '#F1EDE4']] },
  metal: { face: 0.375, faceMin: 0.25, faceMax: 1, finishes: [['Silver', '#C6C6C9'], ['Black', '#26221E'], ['Brass', '#B9975B']] },
  wood: { face: 1.75, faceMin: 0.75, faceMax: 3, finishes: [['Walnut', '#5C4331'], ['Black', '#26221E'], ['Natural', '#C9A876']] },
};
const MAT_COLORS = [['Off-white', '#F6F2E8'], ['Bright white', '#FBFAF7'], ['Ivory', '#EFE6D4']];

// ---- Phase 3: static tables moved out of index.html's Component class ----
const WV_HIST_KEYS = ['wall', 'widthFt', 'pieces', 'hiddenArt', 'edgeSide', 'edgeThickness', 'edgeExtension', 'edgeShadow', 'lightAngle', 'lightElev', 'lightSoft', 'lightStrength', 'amb', 'sceneWarmth', 'sceneExposure', 'bgWarmth', 'bgExposure', 'allWarmth', 'allExposure', 'wallAdjust', 'sceneAdjust', 'wallPreset', 'scenePreset', 'artLib', 'wallLib', 'objLib'];
const WV_PANEL_IDS = ['gallery', 'adjustments', 'image', 'layers', 'export'];
const WV_PANEL_TITLES = { gallery: 'ARTWORK', adjustments: 'ADJUSTMENTS', image: 'IMAGE', layers: 'LAYERS', export: 'EXPORT' };
const WV_PANEL_SHORT = { gallery: 'Art', adjustments: 'Adj', image: 'Img', layers: 'Lay', export: 'Exp' };
const WV_DOCK_CHAIN = ['dock', ...WV_PANEL_IDS];
