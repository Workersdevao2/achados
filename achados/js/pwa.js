/* Register Achados AO service worker once. Safe to include on every page. */
(function () {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then(function (reg) {
        // When a new SW is waiting, tell it to activate so the next load is fresh
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              // New version available — next navigation/reload picks it up (skipWaiting already in SW)
            }
          });
        });
      })
      .catch(function () {
        /* silent: PWA is progressive enhancement */
      });
  });
})();
