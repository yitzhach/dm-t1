# Relight Engine — Project Brief & Build Kickoff

**Purpose of this document.** This is a complete context handoff. Paste the Kickoff Prompt below into a
new chat, and attach or point at this whole file. Everything the new session needs to know — the product
goal, the existing codebase, the technical thesis, the competitive read, and the open decisions — is
captured here so nothing has to be re-derived.

**Start at §0** — it covers what to decide and what to gather before the first line of code.

**Status:** pre-build. No relight code exists yet. Research and architecture only.
**Repo:** `yitzhach/dm-t1` · **Branch:** `claude/photo-relighting-app-ge73k7`
**Live deploy of the existing app:** https://crimson-art-4838.bobdylan2000.workers.dev

---

## 0. Before you start

Read this first. It is short, and it closes the only real gaps in the rest of the document.

### 0.1 Two product questions to answer up front

The rest of this brief is purely technical — it never establishes what the thing *is* commercially. These
two answers change the foundation, so settle them before any code is written.

**Q1. Is this a personal tool or a product you sell?**
A tool for the owner's own art photography needs no accounts, no billing, no onboarding, no multi-user
anything. A product needs all of it, plus an export/licensing story. This decides how much scaffolding
Phase 5 onward has to carry.

**Q2. Is the relight engine a feature inside "See It On Your Wall," or a standalone app?**
§8 #2 asks where the *code* lives, but this is the question underneath it. "Make art look better on a wall
preview" and "a general-purpose relighting tool" are different products that happen to share a shader.
Answering this answers #2 for free.

> If these are still unanswered when the build session starts, the session should ask them before proposing
> a phase plan — a plan built on the wrong answer to Q2 will need restructuring later.

### 0.2 Gather before Phase 1 — the one genuine blocker

**A flat-lit photograph of a painting with real physical relief.** Heavy impasto, visible brushwork, or at
minimum a pronounced canvas weave. Shot straight-on, evenly lit, no glare, as high-resolution as available.

This matters more than it sounds. Phase 1 extracts surface relief from high-frequency luminance variation.
**If the test image has no physical relief in it, there is nothing to find, and correct code will look like
broken code.** The existing `images/art-*.png` assets were made for wall previews, not surface tests, and
may well be smooth digital work — do not assume they will exercise this.

Get one good textured reference before judging Phase 1. Everything downstream is calibrated against it.

**Also worth gathering:**
- The `dc-runtime` source tree, if it exists anywhere. `support.js` is generated from it and cannot be
  hand-edited (see §3), which constrains how a WebGL canvas mounts into the existing app. Knowing this on
  day one is much cheaper than discovering it at Phase 5.
- Optional: a second photo of the *same* painting with the light moved, as an early sanity check for the
  photometric-stereo path in Phase 7.

### 0.3 Do not try to resolve all of §8 before building

Several open decisions are unanswerable in the abstract, because they depend on one empirical result:

> **Does high-pass relief extraction look convincing on a real painting?**

That is a Phase 0–1 question, cheap to answer, and it reorders everything after it. If brushstrokes come
alive under a raking light, Tiers 0–2 are the whole product and Tier 3 is optional polish. If the effect is
weak, Tier 3 moves to the front.

| Decision | When |
|---|---|
| §8 #1, #2, #3, #4, #7 | **Settle up front** — they shape the repo, the stack, and the definition of done |
| §8 #5, #6, #8 | **Defer until after Phase 1** — guessing at these now is wasted effort |

Start building. Let the code answer what only code can answer.

---

## 1. Kickoff Prompt (paste this into the new chat)

> I'm building a photorealistic relighting engine for photographs — primarily photographs of artwork,
> secondarily faces and objects. The goal is lighting that responds to the actual three-dimensional
> surface of the subject, not a flat gradient overlay: multiple positionable light sources with
> adjustable intensity, distance, cone angle (spot vs. flood), and color temperature, where brushstrokes,
> impasto, canvas weave and real form all shade and shadow correctly.
>
> The hard constraint is that I want to lean on generative AI as little as possible — ideally not at all.
> I've already done the research and architecture work; it's in `RELIGHT-BRIEF.md` in this repo. Read that
> file first, in full, before responding — **including §0, which lists two product questions to ask me if I
> haven't already answered them, and flags which open decisions to defer rather than guess at.**
>
> There's an existing shipping app in this repo ("See It On Your Wall") that has the UI skeleton and a
> naive 2D lighting model. The brief explains exactly where the new engine plugs into it.
>
> What I want from this session:
> 1. Pressure-test the architecture in the brief. Tell me where it's wrong or where I'm underestimating
>    difficulty. Don't just agree with it.
> 2. Resolve the open decisions listed in §8.
> 3. Then produce a phased build plan — concrete phases with deliverables, acceptance criteria I can
>    actually eyeball, and an explicit definition of what "good enough" looks like for each phase.
>
> Don't start writing implementation code until we've settled 1–3.

---

## 2. Product goal

A relighting tool that runs in the browser, on phone, and on desktop from one codebase.

- **Primary use case:** photographs of artwork (paintings, works on paper) — making a flat repro shot look
  properly, dramatically, *physically* lit. Brushstroke relief must catch a raking light.
- **Secondary:** furniture / objects, and faces.
- **Multiple light sources**, each with position, intensity, distance, cone angle (spot↔flood),
  and color temperature.
- **Real-time.** Slider drag → immediate visual response. No generation wait, no server round-trip.
- **Deterministic.** Same inputs → same pixels, every time. Fully art-directable.
- **Non-negotiable design constraint:** minimize reliance on generative AI. See §5 for how this is
  decomposed — it turns out "AI or not" is the wrong axis, and the right one is sharper.

---

## 3. What already exists in this repo

The repo currently holds a shipping app called **"See It On Your Wall"** — an art visualizer that composites
artwork onto a photo of a wall, with frames, sizing, and room objects. It is *not* a relighting tool, but it
is the intended host for the relight engine, and its UI is already the right shape.

### Stack

| Piece | Detail |
|---|---|
| Build system | Claude Design canvas export — `.dc.html` / `dc-runtime`, `class Component extends DCLogic` in `index.html`, `{{ }}` templating, React underneath |
| App shell | `index.html` (~250KB, desktop) and `mobile.html` (mobile), routed by device |
| Generated runtime | `support.js` — **generated, do not hand-edit** (rebuilt from `dc-runtime/src/*.ts`) |
| Hand-written modules | `js/wv-*.js` — plain global-scope JS, load-order sensitive |
| Hosting | Cloudflare Pages advanced mode via `_worker.js`; Netlify edge function kept in parallel (`netlify/edge-functions/device.js`) — the two routing files must be kept in step |
| PWA | `manifest.json`, standalone display |

### Relevant modules

- `js/wv-render-helpers.js` — perspective math and all current "lighting"
- `js/wv-scene.js`, `js/wv-stage.js` — scene state and canvas staging
- `js/wv-export.js` — offscreen render + PDF/PNG export path
- `js/wv-config.js` — config and undo-history keys
- `js/wv-mobile-ui.js` — mobile UI (large)
- `js/wv-blobstore.js` — user image storage

### The current lighting model (this is the thing being replaced)

Everything today is **2D compositing over a quad**. State is a single global light:
`lightAngle`, `lightElev`, `lightSoft`, `lightStrength`, plus `amb`, `sceneWarmth`, `sceneExposure`
(see `WV_HIST_KEYS` in `js/wv-config.js`).

| Function | What it actually does |
|---|---|
| `wvApplyPieceLight()` | Fills the whole piece quad with a flat warm color and a flat exposure color in `soft-light` blend — **uniform across the entire artwork** |
| `wvDrawAmbience()` / `wvAmbLightStyle()` | Full-frame linear or radial gradient in `screen` blend, plus a vignette |
| `wvDrawShadowPoly()` | One blurred, offset copy of the piece quad — a drop shadow of the *rectangle* on the wall |
| `wvApplyPieceLight()` glass branch | A linear-gradient specular streak in `screen` blend |
| `wvSampleWallLight()` | Infers light angle + strength from the wall photo's luminance quadrants. **Genuinely good idea — keep it**, promoted to drive the ambient term |

**The precise gap:** nothing in that pipeline reads the image's own content. Every operation is either uniform
across the quad or a gradient whose shape depends only on the light angle. So dragging the light warms or
brightens the *whole piece together*. Brushstrokes never catch light. Impasto never casts a micro-shadow.
That is the difference between **grading** a picture and **lighting** an object.

### The insertion point

`wvDrawArtInto()` (in `js/wv-render-helpers.js`, called from `js/wv-export.js:66,78`) blits the raw source
image into the piece rect. *Everything else* — the Heckbert homography (`heckbertH`), the mesh warp
(`meshWarp`), frame rendering, wall shadow, PDF export, mobile UI, undo history — runs downstream of it.

So: **relight the artwork in its own flat texture space, before the warp.** A WebGL offscreen pass takes the
source image, derives its surface data, shades it with N lights, and returns a canvas that `wvDrawArtInto`
draws instead of `d.img`. Image in, image out, behind one call site. Nothing downstream changes.

---

## 4. The core technical thesis: relief vs. form

This is the single most important idea in the brief. The problem people call "relighting" is really two
different problems, and they have very different costs.

### Relief — fine surface texture
Brushstrokes, impasto, canvas weave, paper tooth, wood grain, fabric knit, skin pores.

**Recoverable from a single image with pure signal processing.** High-frequency luminance variation in a
photograph largely *is* the shading of that relief. High-pass the luminance → treat as a height field →
take gradients → normals. ~50 lines, runs in a shader, no model of any kind. This works well.

### Form — large-scale 3D shape
A nose protrudes. A chin overhangs and shadows the throat. A cheek turns away. A sofa arm is a cylinder.

**Not recoverable classically from a single photo.** This is the shape-from-shading ambiguity: a dark patch
might be a surface turned away from the light, or it might just be dark paint. The pixels do not distinguish
them. Classical SFS needs known albedo, known illumination, and smoothness assumptions that real photographs
violate immediately.

> The canonical example — "darker under the chin, lighter on the nose" — is **form**, not relief.
> High-passing a face photo yields stubble and pores, not a nose.

**Relief is free. Form costs something.** The entire architecture question is what you're willing to pay for form.

---

## 5. Three ways to buy form

### Route A — Measure it (zero AI)
**Photometric stereo / RTI.** Shoot the subject 3–8 times from a fixed camera with the light moved between
shots. Per pixel, solve the over-determined system `I = albedo · (N · L)` by least squares → **measured**
normals and true albedo. ~30 lines of math.

This is the museum standard (Reflectance Transformation Imaging, used by Cultural Heritage Imaging and major
institutions) specifically for reading brushstroke relief. Measured data beats any estimate. Optional
cross-polarization (polarizer on lights + lens) separates diffuse from specular for varnish handling.

- **Best possible accuracy. Zero AI. The real differentiator.**
- Requires user capture control — fine for art on an easel, impossible for an existing photo.

### Route B — Fit a parametric model for a known object class (effectively zero AI)
For faces: a **3D Morphable Model** (Basel Face Model lineage, 1999) — a PCA basis built from a few hundred
laser-scanned heads. Detect facial landmarks, least-squares fit the basis coefficients. Out comes real 3D
geometry, because the model *knows* noses protrude.

The landmark detector (e.g. MediaPipe Face Mesh, a few MB, on-device) is technically learned, but it's a
small deterministic regressor from the pre-deep-learning tradition — not generative. **For faces this is both
less AI and more accurate than a depth network.**

### Route C — Monocular depth estimation (this is AI — but read what kind)
Depth Anything / MiDaS class, ~25–100MB, running locally in-browser via ONNX Runtime Web or WebGPU. Works on
anything: faces, furniture, rooms.

**Reframe the constraint.** What's worth avoiding is *generative* AI: it invents pixels, costs money per
image, needs a server, can't be art-directed, and returns something different every time. A monocular depth
model has **none** of those properties. It emits one grayscale image — a geometry estimate. It is a **sensor,
not an author.** Your shader still produces every output pixel from your light parameters: deterministic,
60fps draggable, offline, zero marginal cost.

---

## 6. Competitive read — Clipdrop / Jasper Relight

Clipdrop was Stability AI's; **Jasper acquired it in 2024**. "Jasper Relight" and "Clipdrop Relight" are one
product lineage, not two independent competitors.

**Their published architecture is Route C.** Their own technical write-up states the tool "makes use of depth
maps and surface normals." It is **not** an end-to-end diffusion relighter. It's a depth model feeding a
classical shader. The AI does exactly one job — estimate depth/normals — and conventional code lights it.

That is a validation of this brief's architecture, and it lowers the bar considerably.

### Their UI (worth copying the grammar)

Reference screenshots are committed in `docs/reference/` — read them directly, they are the source for
this section:

| File | Shows |
|---|---|
| `clipdrop-01-preset-and-light-tabs.png` | Full tab bar with Preset selected; preset filmstrip; three light handles on canvas |
| `clipdrop-02-light1-panel-selected.png` | Light 1 selected — per-light panel (Color / Power / Distance / delete / eye); selected handle shows a halo ring |
| `clipdrop-03-light3-panel.png` | Light 3 selected — same panel, different slider values |
| `clipdrop-04-light2-moved-onto-head.png` | Light 2 dragged onto the subject's head — **compare the face shading to the other three frames; it barely changes** |

- Bottom tab bar: **Preset | Ambient | Light 1 | Light 2 | Light 3 | + Light**
- Per-light panel: **Color** (swatch → picker), **Power** slider, **Distance** slider, delete (trash), show/hide (eye)
- Light handles dragged directly on the canvas as colored dots; selected light gets a halo ring
- Preset filmstrip of thumbnails across the bottom
- Top bar: back, before/after eye toggle, overflow menu, download

**The clever bit worth stealing outright:** *canvas position gives X/Y, and a "Distance" slider gives Z.*
That's the cleanest way to place a 3D light with a thumb.

### The honest read of their output quality
Across the reference screenshots, the **background gradient** changes dramatically between light setups,
while the **subject's own shading** — nose highlight, cheek falloff, jaw shadow — stays very nearly identical.
Moving a light onto the head brightens the skull somewhat, but the facial modeling barely moves.

Much of the impressiveness is **a colored gradient behind a cut-out subject plus a global grade.** The
depth-driven shading on the face itself is subtle. (Caveat: read from compressed screenshots of the same base
render — careful, not forensic.) The preset thumbnails are selling *color styling*, not geometry.

### What they don't do — all of which are open to you
- **No cast shadows.** A camera-space depth map is 2.5D; it can't robustly cast the nose's shadow onto the
  cheek. No such shadow appears in their output.
- **No color temperature.** They expose a raw RGB picker. For a photographic tool a Kelvin slider on the
  Planckian locus is more useful and more physically correct.
- **No cone angle.** No spot-vs-flood control at all.
- **No surface relief.** A general-purpose depth model looks at a photo of a painting and sees *a flat
  rectangle.* It will never read impasto. **This is the opening.**

---

## 7. Target architecture

### 7.1 The tier plan

The insight that makes this tractable: **the primary use case needs none of the expensive routes.**

Art on a wall is **planar**. Its form doesn't need estimating — it's already known. The app *already computes
the artwork plane's orientation in 3D* in `heckbertH()`. The form term is sitting in code that's already written.

| Tier | Covers | Form source | AI |
|---|---|---|---|
| **0** | Art on a wall | Known plane normal from the existing homography + relief from high-pass | **None** |
| **1** | Built-in object library (`obj-bench.png`, `obj-*.svg`) | Normal maps authored/baked once at build time | **None** |
| **2** | Art, high fidelity | Photometric stereo capture mode (Route A) | **None** |
| **3** | Arbitrary user photos, faces, furniture | Monocular depth (Route C) or 3DMM for faces (Route B) | One small local model, optional |

Tiers 0–2 require no model at all and cover the stated priorities. Tier 3 is a switch that can be flipped
later — and it's a one-time download, not a subscription.

### 7.2 The relight module

Standalone, image-in / image-out, no knowledge of the host app.

**G-buffer** (textures, computed once per source image, cached):
- `albedo` — base color with existing shading suppressed
- `normal` — from relief (high-pass) composited with form (plane / baked / measured / estimated)
- `height` — the relief field, retained for shadow ray-marching and AO
- `roughness` — from a local-variance heuristic, or a global material slider

**Shading pass** (per frame, per light):
- Cook-Torrance / GGX BRDF, N lights in one pass, computed in **linear space**
- Spot cone: inner/outer angle → smooth falloff. This *is* the spot↔flood slider.
- Intensity with inverse-square distance falloff
- Color: **Kelvin → blackbody → Planckian locus → CIE XYZ → sRGB**
- Cast shadows: ray-march the height field per light, so raised paint shadows the paint beside it
- Ambient occlusion baked from the height field for contact darkening
- ACES or filmic tonemap → sRGB out

**Also needed:** an intrinsic-decomposition step to pull existing baked lighting out of the albedo before
relighting — otherwise you double-light highlights that are already there. Classical options: Retinex, or a
guided/bilateral filter base-detail split.

**Performance note:** art scans can be 100MP. Tile the render; preview at screen resolution, export at full.

### 7.3 Platform

WebGL2 (WebGPU where available) + TypeScript, one codebase. PWA covers most distribution; wrap in **Capacitor**
for iOS/Android and **Tauri** for macOS/Windows if native shells are wanted. Everything runs on the GPU
locally — no inference cost per image, no upload, works offline, instant slider feedback. Against a competitor
that pays per generation and makes users wait, that's a real commercial position, not just a technical preference.

---

## 8. Open decisions — resolve these in the new chat

*See §0.3 for which of these to settle up front and which to defer until after Phase 1.*

1. **Standalone bench first, or straight into the app?** Recommendation: build the relight module as an
   isolated test page loading `images/art-*.png` first, so surface response can be judged before touching
   shipping code. Confirm or override.
2. **Does the relight engine live in this repo or a new one?** It's a genuinely separate product from
   "See It On Your Wall." Shared module? Monorepo? Fork?
3. **Does the existing Claude Design / `dc-runtime` build system stay?** `support.js` is generated and can't be
   hand-edited, which constrains how the WebGL canvas gets mounted. Is `dc-runtime` source available to rebuild?
4. **TypeScript + a bundler, or stay with plain global-scope JS** to match the existing `js/wv-*.js` convention?
5. **Tier 3 in or out of v1?** Ship AI-free-only first, or include the local depth model from the start?
6. **Photometric stereo capture UX** — is a guided multi-shot flow acceptable to the target user, or is that
   too much friction for anyone but the owner?
7. **What's the v1 acceptance test?** Suggestion: a raking light across a heavy-impasto painting must produce
   visible directional shadowing on individual brushstrokes that inverts correctly when the light crosses to
   the other side. If it doesn't do that, nothing else matters.
8. **Kelvin vs. RGB picker** — Kelvin is more correct for photography, but a picker allows the stylized
   gel-light looks Clipdrop's presets sell. Both? Kelvin with a "creative" override?

---

## 9. Proposed phase skeleton (react to this, don't just accept it)

Deliberately rough — the new session should sharpen, reorder, or reject it.

- **Phase 0 — Bench.** Isolated WebGL page. Load an image, GGX shade it with one hard-coded light. Proves the pipeline.
- **Phase 1 — Relief.** High-pass → height → normals. First real test: does a painting's texture come alive?
- **Phase 2 — Light rig.** N lights, draggable handles, per-light Power / Distance / Cone / Kelvin, the tab-bar UI grammar from §6.
- **Phase 3 — Shadows & AO.** Height-field ray-march per light, baked AO. This is what separates it from a gradient.
- **Phase 4 — Albedo recovery.** Intrinsic decomposition so existing baked lighting stops double-counting.
- **Phase 5 — Integration.** Wire into `wvDrawArtInto()`; plane normal from `heckbertH()`; ambient driven by `wvSampleWallLight()`.
- **Phase 6 — Export & resolution.** Tiled full-res render through the existing `wv-export.js` path.
- **Phase 7 — Photometric stereo capture.** The differentiator. Multi-shot flow, light-direction solve, measured normals.
- **Phase 8 (optional) — Tier 3.** Local depth model for arbitrary photos; 3DMM path for faces.

---

## 10. Reference

**Terms:** albedo · surface normal · normal map · height field · G-buffer · BRDF · Cook-Torrance / GGX ·
photometric stereo · RTI (Reflectance Transformation Imaging) · PTM / HSH fitting · shape-from-shading ·
intrinsic image decomposition · Retinex · 3D Morphable Model (3DMM) · monocular depth estimation ·
Planckian locus · ACES tonemapping · horizon mapping / relief mapping · ambient occlusion · cross-polarization

**Sources on the competitor:**
- Clipdrop — Relight technicalities: https://clipdrop.co/blog/relight-technicalities
- Clipdrop — Introducing Image Relight: https://clipdrop.co/blog/image-relight-launch
- 80.lv coverage: https://80.lv/articles/clipdrop-s-ai-allows-relighting-photos-easily

**Test assets already in the repo:** `images/art-abstract.png`, `images/art-horizon.jpg`,
`images/art-sample.png`, `images/obj-bench.png`

**Competitor UI screenshots:** `docs/reference/clipdrop-0*.png` (see §6)

---

## 11. One-line summary

*Relighting was never the AI problem — the missing geometry was. For photographs of art the geometry is either
already known (a plane, already computed) or cheaply measurable (photometric stereo), so the whole primary use
case can be built with classical shading and no model at all — and it will read surface relief that the
depth-map competitors structurally cannot see.*
