(() => {
  'use strict';

  const STORAGE_KEY = 'iqzodiac-theme';
  const themes = [
    { id: 'original', label: 'Original' },
    { id: 'pink', label: 'Pink' },
    { id: 'glass', label: 'White glass' },
  ];
  const valid = new Set(themes.map((theme) => theme.id));

  const getTheme = () => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return valid.has(saved) ? saved : 'original';
    } catch (_) { return 'original'; }
  };

  const saveTheme = (theme) => {
    try { window.localStorage.setItem(STORAGE_KEY, theme); } catch (_) { /* private browsing */ }
  };

  const applyTheme = (theme) => {
    const next = valid.has(theme) ? theme : 'original';
    document.documentElement.dataset.iqzTheme = next;
    document.documentElement.dispatchEvent(new CustomEvent('iqzodiac:themechange', { detail: { theme: next } }));
    return next;
  };

  const render = () => {
    if (document.getElementById('iqz-theme-switcher')) return;
    const current = getTheme();
    const wrapper = document.createElement('div');
    wrapper.id = 'iqz-theme-switcher';

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'theme-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', 'iqz-theme-panel');
    toggle.innerHTML = '<span class="theme-toggle-swatch" aria-hidden="true"></span><span class="theme-toggle-label">Theme</span>';

    const panel = document.createElement('div');
    panel.id = 'iqz-theme-panel';
    panel.className = 'theme-panel';
    panel.hidden = true;
    panel.setAttribute('role', 'radiogroup');
    panel.setAttribute('aria-label', 'Choose theme');

    const updateOptions = (active) => {
      panel.querySelectorAll('.theme-option').forEach((option) => option.setAttribute('aria-checked', String(option.dataset.themeOption === active)));
      const activeTheme = themes.find((theme) => theme.id === active) || themes[0];
      toggle.querySelector('.theme-toggle-label').textContent = activeTheme.label;
      toggle.querySelector('.theme-toggle-swatch').className = `theme-toggle-swatch ${active}`;
    };

    themes.forEach((theme) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'theme-option';
      option.dataset.themeOption = theme.id;
      option.setAttribute('role', 'radio');
      option.innerHTML = `<span class="theme-option-swatch ${theme.id}" aria-hidden="true"></span><span>${theme.label}</span>`;
      option.addEventListener('click', () => {
        const next = applyTheme(theme.id);
        saveTheme(next);
        updateOptions(next);
        panel.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
      });
      panel.append(option);
    });

    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
    document.addEventListener('click', (event) => {
      if (!wrapper.contains(event.target)) {
        panel.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
    document.documentElement.addEventListener('iqzodiac:themechange', (event) => updateOptions(event.detail.theme));

    wrapper.append(toggle, panel);
    document.body.append(wrapper);
    updateOptions(current);
  };

  applyTheme(getTheme());
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render, { once: true });
  else render();
})();
