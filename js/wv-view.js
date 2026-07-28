// wv-view.js — which shell the visitor gets (MOBILE_PLAN §3, stage 6).
//
// netlify/edge-functions/device.js (and _worker.js on Cloudflare) does the routing on the
// server where it can. This file is the half the server cannot do, plus a fallback for hosts
// where the server half never runs at all:
//   1. iPadOS 13+ sends a desktop Macintosh User-Agent. Only the browser can tell the
//      difference (a Mac has no touch points), so the tablet case is caught here.
//   2. Phones and tablets, when no edge function ran. Cloudflare's Workers-assets upload
//      serves _worker.js as a static file instead of executing it, so a phone would land on
//      the desktop shell. Detecting the same UA classes here makes routing host-independent;
//      when the edge DID route, this never runs (mobile.html does not call autoRoute).
//   3. The "Desktop site" / "Mobile site" links, which write the aw_view cookie the edge
//      function reads on the next request.
//
// Both shells load this. It must stay dependency-free and run before first paint.

var wvView = (function () {
  var COOKIE = 'aw_view', YEAR = 31536000;

  // Kept in step with the same two regexes in the edge function and _worker.js.
  var PHONE = /Android.*Mobile|iPhone|iPod|IEMobile|Opera Mini|BlackBerry|BB10|webOS|Windows Phone/i;
  var TABLET = /iPad|Android(?!.*Mobile)|Tablet|Silk|Kindle|PlayBook/i;

  function pref() {
    var m = document.cookie.match(/(?:^|;\s*)aw_view=(mobile|desktop)/);
    return m ? m[1] : null;
  }
  function remember(v) {
    document.cookie = COOKIE + '=' + v + ';path=/;max-age=' + YEAR + ';samesite=lax';
  }
  function embedded() {
    try { return window.top !== window.self; } catch (e) { return true; }
  }
  // iPadOS 13+ only. A real Mac reports maxTouchPoints 0.
  function isTouchMac() {
    return /Macintosh/.test(navigator.userAgent) && (navigator.maxTouchPoints || 0) > 1;
  }
  function isHandheld() {
    var ua = navigator.userAgent || '';
    return PHONE.test(ua) || TABLET.test(ua) || isTouchMac();
  }
  function page(v) { return (v === 'mobile' ? './mobile.html' : './index.html') + location.search + location.hash; }

  // An explicit choice: remember it, then land on the other shell. replace() so the back
  // button doesn't bounce the visitor straight back through the same switch.
  function switchTo(v) {
    remember(v);
    location.replace(page(v));
  }
  // Called before render on the desktop shell. No cookie + a handheld = either an iPad the
  // edge could not spot, or a host where no edge function ran at all. Not remembered as a
  // preference, so "Desktop site" still works.
  function autoRoute() {
    if (embedded() || pref()) return;
    if (isHandheld()) location.replace(page('mobile'));
  }

  return { pref: pref, remember: remember, embedded: embedded, switchTo: switchTo, autoRoute: autoRoute };
})();
if (typeof window !== 'undefined') window.wvView = wvView;
