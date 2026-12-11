(() => {
  'use strict';

  const notify = (message) => {
    const toast = document.querySelector('#admin-toast');
    if (!toast) return;
    toast.textContent = message;
    toast.dataset.error = 'true';
    toast.hidden = false;
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => { toast.hidden = true; }, 3600);
  };

  document.addEventListener('click', (event) => {
    const shortcut = event.target.closest('[data-admin-open-view]');
    if (!shortcut) return;

    const view = shortcut.dataset.adminOpenView;
    const tab = [...document.querySelectorAll('[data-admin-view]')].find((candidate) => candidate.dataset.adminView === view);
    if (!tab || tab.hidden || tab.disabled) {
      notify('لا تتوفر لك صلاحية هذا القسم، أو أن أداة إدارته غير موجودة حاليًا.');
      return;
    }

    tab.click();
    const mediaKind = shortcut.dataset.adminOpenMediaKind;
    if (mediaKind) {
      window.requestAnimationFrame(() => {
        [...document.querySelectorAll('[data-media-kind]')].find((candidate) => candidate.dataset.mediaKind === mediaKind)?.click();
      });
    }
    document.querySelector('.admin-main-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
})();
