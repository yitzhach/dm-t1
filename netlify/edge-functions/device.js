// device.js — stage 6 routing (MOBILE_PLAN §3, §4).
//
// Phones and tablets get the mobile shell at the same URL the desktop app lives at, so a
// shared "#s=" link opens the same composition on either device. This is a REWRITE, not a
// redirect: the address bar (and therefore the hash) is untouched.
//
// Precedence:  aw_view cookie  >  User-Agent  >  desktop.
// The cookie is what the "Desktop site" / "Mobile site" links set, so an explicit choice
// always beats detection. Vary tells Netlify's CDN not to serve one device's HTML to the
// other.
//
// Deliberately NOT handled here:
//   - iPadOS 13+, which reports a desktop Macintosh UA with no hint the edge can see. The
//     browser can see it (maxTouchPoints), so that case is caught client-side in
//     js/wv-view.js instead.
//   - iframes. index.html is also the embeddable widget; an embed must stay the desktop
//     widget whatever the host device is.

const PHONE = /Android.*Mobile|iPhone|iPod|IEMobile|Opera Mini|BlackBerry|BB10|webOS|Windows Phone/i;
const TABLET = /iPad|Android(?!.*Mobile)|Tablet|Silk|Kindle|PlayBook/i;

export default async (request, context) => {
  const dest = request.headers.get('sec-fetch-dest');
  const embedded = dest === 'iframe' || dest === 'embed' || dest === 'object';

  let view = context.cookies.get('aw_view');
  if (view !== 'mobile' && view !== 'desktop') {
    const ua = request.headers.get('user-agent') || '';
    view = (PHONE.test(ua) || TABLET.test(ua)) ? 'mobile' : 'desktop';
  }

  const res = (view === 'mobile' && !embedded)
    ? await context.rewrite(new URL('/mobile.html', request.url))
    : await context.next();

  const out = new Response(res.body, res);
  out.headers.set('Vary', 'User-Agent, Cookie');
  return out;
};

export const config = { path: ['/', '/index.html'] };
