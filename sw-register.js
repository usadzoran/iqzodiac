(() => {
  'use strict';
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js?v=20261214-reels-refresh', { scope: './' }).catch((error) => {
      console.warn('IQZodiac offline cache is unavailable.', error);
    });
  }, { once: true });
})();
