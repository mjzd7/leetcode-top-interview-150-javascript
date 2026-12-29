/* Register the Invariant service worker on HTTPS (or localhost for local testing). */
(function () {
  if (!('serviceWorker' in navigator)) return;
  const isLocalhost =
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1' ||
    location.hostname === '[::1]';
  if (location.protocol !== 'https:' && !isLocalhost) return;

  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function (err) {
      console.warn('[PWA] Service worker registration failed:', err);
    });
  });
})();
