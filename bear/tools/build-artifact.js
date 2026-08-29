// Rebuild bear/index.html as an Artifact page.
//
// The Artifact host supplies its own <!doctype>/<html>/<head>/<body>, so the
// page we hand it must be the contents only. The manifest, the icons and the
// service worker have nowhere to resolve to there either, so they come out.
// Everything else — the style block, the markup, the whole script — is shipped
// untouched: the artifact and the hosted site must be the same game.
//
//   node bear/tools/build-artifact.js [outfile]
//
// Then publish the result to the artifact URL in HANDOFF.md, passing that URL
// so the link the user plays on stays the same.
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const out = process.argv[2] || path.join(__dirname, '..', '..', 'bear-artifact.html');

const cut = (from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error('could not find ' + JSON.stringify(from) + ' … ' + JSON.stringify(to));
  return src.slice(a, b);
};

// <title> and the meta tags come along — the host's own head has neither the
// description nor the iPhone standalone hints. The <link> tags do not.
const head = cut('<title>', '</head>')
  .replace(/^<link [^>]*>\n/gm, '')
  .replace(/<title>[^<]*<\/title>/, '<title>Bear of the Deepwood</title>');

const body = cut('<body>', '</body>')
  .slice('<body>'.length)
  // nothing to register against, and no second copy of the game to cache
  .replace(/\n *\/\/ offline support[^\n]*\n *if \('serviceWorker'[^\n]*\n[^\n]*\n *\}\n/, '\n')
  // Add to Home Screen from an artifact gives you a bookmark, not the offline
  // standalone app — there is no manifest or service worker here. Say what is
  // actually true of this copy, and point at the one that does run offline.
  .replace(
    '<b>Play it like an app:</b> in Safari tap <b>Share</b> \u2192 <b>Add to Home Screen</b>. It then runs full screen, even with no signal.',
    '<b>Testing build \u2014 two levels.</b> Best on a phone, with the sound on. In Safari you can tap <b>Share</b> \u2192 <b>Add to Home Screen</b> to keep it one tap away; the full-screen offline version is the copy in the repo.'
  );

const page = head + body.trimStart();

for (const gone of ['<!DOCTYPE', '<html', '</html>', '<head>', '</head>', '<body>', '</body>', 'rel="manifest"', 'serviceWorker']) {
  if (page.includes(gone)) throw new Error('still present after the strip: ' + gone);
}
for (const kept of ['<title>', '<style>', 'id="bubbles"', 'const Voice', 'const Chat', 'Testing build', '</script>']) {
  if (!page.includes(kept)) throw new Error('lost in the strip: ' + kept);
}

fs.writeFileSync(out, page);
console.log('wrote ' + out + '  (' + (page.length / 1024).toFixed(1) + ' KB, from ' + (src.length / 1024).toFixed(1) + ' KB)');
