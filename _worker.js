// _worker.js — Cloudflare port of netlify/edge-functions/device.js (Pages "advanced mode").
//
// Why this and not functions/_middleware.js: the dashboard's drag-and-drop upload refuses to
// compile a functions/ folder ("Pages functions are not supported"), but it does deploy a
// _worker.js sitting in the output root. Wrangler and Git deploys accept it too, so this one
// file covers every Cloudflare path. Note that when _worker.js exists, functions/ is ignored
// entirely — don't keep both.
//
// Same routing contract as the Netlify edge function: aw_view cookie > User-Agent > desktop,
// iframes always get the desktop widget, iPadOS 13+ is left to js/wv-view.js. Keep the two
// files in step — if the rules change, change both.
//
// Advanced mode takes full control of every request, so anything not routed has to be handed
// back to the static asset server explicitly via env.ASSETS.fetch.

const PHONE = /Android.*Mobile|iPhone|iPod|IEMobile|Opera Mini|BlackBerry|BB10|webOS|Windows Phone/i;
const TABLET = /iPad|Android(?!.*Mobile)|Tablet|Silk|Kindle|PlayBook/i;
const ROUTED = ['/', '/index.html'];

function cookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  const m = raw.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Everything that isn't the app entry point is a plain asset. X-Frame-Options is set here
    // rather than relying on _headers, which advanced mode does not reliably apply.
    if (!ROUTED.includes(url.pathname)) {
      const asset = await env.ASSETS.fetch(request);
      const passthru = new Response(asset.body, asset);
      passthru.headers.set('X-Frame-Options', 'SAMEORIGIN');
      return passthru;
    }

    const dest = request.headers.get('sec-fetch-dest');
    const embedded = dest === 'iframe' || dest === 'embed' || dest === 'object';

    let view = cookie(request, 'aw_view');
    if (view !== 'mobile' && view !== 'desktop') {
      const ua = request.headers.get('user-agent') || '';
      view = (PHONE.test(ua) || TABLET.test(ua)) ? 'mobile' : 'desktop';
    }

    // A rewrite, not a redirect: the address bar and therefore the "#s=" hash are untouched.
    const target = (view === 'mobile' && !embedded)
      ? new URL('/mobile.html', url)
      : new URL('/index.html', url);

    const res = await env.ASSETS.fetch(new Request(target, request));
    const out = new Response(res.body, res);
    out.headers.set('Vary', 'User-Agent, Cookie');
    out.headers.set('X-Frame-Options', 'SAMEORIGIN');
    return out;
  }
};
