// wv-blobstore.js — image blobs in IndexedDB, keys in the session (MOBILE_PLAN §6.3 / risk 1).
//
// aw_session used to carry uploaded photos inline as base64 data URLs. A 3000px camera
// JPEG is 2–4MB and the localStorage quota is ~5MB, so the second upload silently threw
// QuotaExceededError and the user lost their session. Blobs now live in IndexedDB keyed by
// content hash; the session carries only "idb:<hash>".
//
// Runtime srcs stay ordinary object URLs, so nothing downstream (Core, <img>, canvas export)
// has to know this file exists — the mobile shell swaps keys<->urls at (de)serialize time.
// Desktop can adopt it by loading this script and doing the same swap (stage 6).

var wvBlobs = (function () {
  var DB = 'aw_blobs', STORE = 'blobs', dbp = null;
  var urlByKey = {}; // key -> object URL (per page session)

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      if (typeof indexedDB === 'undefined') { rej(new Error('no indexedDB')); return; }
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(STORE, mode), st = t.objectStore(STORE), req = fn(st);
        t.oncomplete = function () { res(req && req.result); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }

  function isKey(v) { return typeof v === 'string' && v.indexOf('idb:') === 0; }
  function isDataUrl(v) { return typeof v === 'string' && v.indexOf('data:') === 0; }

  function hash(buf) {
    if (!(window.crypto && crypto.subtle && crypto.subtle.digest)) {
      // Non-secure context: content hashing is unavailable, so fall back to a random key.
      // Dedupe is lost; correctness is not.
      return Promise.resolve('r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
    }
    return crypto.subtle.digest('SHA-256', buf).then(function (d) {
      var b = new Uint8Array(d), out = '';
      for (var i = 0; i < 16; i++) out += b[i].toString(16).padStart(2, '0');
      return out;
    });
  }
  function dataUrlToBlob(u) {
    var i = u.indexOf(','), head = u.slice(0, i), body = u.slice(i + 1);
    var mime = (head.match(/data:([^;]+)/) || [, 'image/png'])[1];
    if (head.indexOf(';base64') === -1) return new Blob([decodeURIComponent(body)], { type: mime });
    var bin = atob(body), arr = new Uint8Array(bin.length);
    for (var j = 0; j < bin.length; j++) arr[j] = bin.charCodeAt(j);
    return new Blob([arr], { type: mime });
  }
  function blobToDataUrl(b) {
    return new Promise(function (res) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.readAsDataURL(b);
    });
  }

  // dataUrl -> { key:'idb:<hash>', url:'blob:…' }. Rejects if IDB is unavailable so the
  // caller can keep the data URL (old behaviour) rather than lose the upload.
  function putDataUrl(dataUrl) {
    var blob = dataUrlToBlob(dataUrl);
    return blob.arrayBuffer().then(function (buf) {
      return hash(buf).then(function (h) {
        var key = 'idb:' + h;
        // Stored as {buf,type}, not as a Blob: WebKit can hand back a Blob whose backing
        // file is gone after a reload (reads fail with "Load failed"). Bytes always survive.
        return tx('readwrite', function (st) { return st.put({ buf: buf, type: blob.type }, h); }).then(function () {
          var url = urlByKey[key] || (urlByKey[key] = URL.createObjectURL(blob));
          return { key: key, url: url };
        });
      });
    });
  }
  function recToBlob(rec) {
    if (!rec) return null;
    if (rec instanceof Blob) return rec;               // records written before the {buf,type} change
    if (rec.buf) return new Blob([rec.buf], { type: rec.type || 'image/png' });
    return null;
  }
  // 'idb:<hash>' -> object URL, or null when the blob is gone (cleared storage, other device).
  function url(key) {
    if (!isKey(key)) return Promise.resolve(key);
    if (urlByKey[key]) return Promise.resolve(urlByKey[key]);
    return tx('readonly', function (st) { return st.get(key.slice(4)); }).then(function (rec) {
      var b = recToBlob(rec);
      if (!b) return null;
      return (urlByKey[key] = URL.createObjectURL(b));
    }).catch(function () { return null; });
  }
  // For .json backups and share links, which have to be self-contained.
  function toDataUrl(key) {
    if (!isKey(key)) return Promise.resolve(key);
    return tx('readonly', function (st) { return st.get(key.slice(4)); })
      .then(function (rec) { var b = recToBlob(rec); return b ? blobToDataUrl(b) : null; })
      .catch(function () { return null; });
  }

  return { isKey: isKey, isDataUrl: isDataUrl, putDataUrl: putDataUrl, url: url, toDataUrl: toDataUrl };
})();
if (typeof window !== 'undefined') window.wvBlobs = wvBlobs;
