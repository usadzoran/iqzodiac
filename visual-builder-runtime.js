(() => {
  'use strict';
  if (window.top !== window.self && window.location.search.includes('vb_preview=1') === false) return;
  const root = document.documentElement;
  const body = document.body;
  const pageKey = body?.dataset.vbPageKey || location.pathname.split('/').pop().replace(/\.html$/, '') || 'home';
  const styleId = 'iqzodiac-visual-builder-style';
  const selectorMap = {
    header: 'header, .site-header, .app-header',
    navigation: 'nav, .bottom-nav, .site-nav, .main-nav',
    main: 'main, .page-shell, .page-content',
    hero: '[data-hero], .hero, .home-hero, .profile-hero',
    footer: 'footer, .site-footer',
    content: '[data-content], .content, .feed, .discover-grid, .marketplace-grid',
    button: 'button, a.button, .button, [role="button"]',
    image: 'img',
    heading: 'h1, h2, h3, h4'
  };
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const safeKey = (value) => String(value || '').replace(/[^a-z0-9_-]/gi, '-').slice(0, 80);
  const setStyle = (css) => {
    let style = document.getElementById(styleId);
    if (!style) { style = document.createElement('style'); style.id = styleId; document.head.appendChild(style); }
    style.textContent = typeof css === 'string' ? css.slice(0, 120000) : '';
  };
  const markElements = () => {
    for (const [type, selector] of Object.entries(selectorMap)) {
      document.querySelectorAll(selector).forEach((node, index) => {
        if (!node.dataset.vbKey) node.dataset.vbKey = `${type}-${index + 1}`;
        node.dataset.vbType = type;
      });
    }
  };
  const applyOverride = (key, override) => {
    const node = document.querySelector(`[data-vb-key="${CSS.escape(key)}"]`);
    if (!node || !override || typeof override !== 'object') return;
    const protectedNode = node.closest('[data-dynamic-component], .live-room, .audio-room, .audio-room-card, .room-card, .site-nav, footer, .livekit-live-button, .room-join-button, .room-manage-button');
    if (protectedNode) return;
    if (typeof override.text === 'string' && !node.matches('input, textarea, select, video, audio')) node.textContent = override.text.slice(0, 2000);
    if (typeof override.href === 'string' && node instanceof HTMLAnchorElement) {
      try { const url = new URL(override.href, location.href); if (['http:', 'https:'].includes(url.protocol)) node.href = url.href; } catch { /* Keep the original link. */ }
    }
    if (typeof override.image === 'string' && node instanceof HTMLImageElement) {
      try { const url = new URL(override.image, location.href); if (['http:', 'https:', 'data:'].includes(url.protocol)) node.src = url.href; } catch { /* Keep the original image. */ }
    }
    const styles = override.styles && typeof override.styles === 'object' ? override.styles : {};
    for (const [property, value] of Object.entries(styles)) {
      if (/^(color|backgroundColor|fontSize|fontWeight|lineHeight|textAlign|borderRadius|padding|margin|display|width|maxWidth|minHeight|opacity)$/.test(property)) node.style[property] = String(value).slice(0, 120);
    }
    if (override.hidden === true) node.hidden = true;
  };
  const safeUrl = (value) => {
    try {
      const url = new URL(String(value || ''), location.href);
      const allowed = ['http:', 'https:'];
      return allowed.includes(url.protocol) ? url.href : '';
    } catch { return ''; }
  };
  const renderElements = (elements) => {
    document.querySelectorAll('[data-vb-inserted]').forEach((node) => node.remove());
    if (!Array.isArray(elements)) return;
    const mount = document.querySelector('main') || document.querySelector('[role="main"]') || body;
    if (!mount) return;
    elements.forEach((item) => {
      if (!item || typeof item !== 'object' || !item.id || !item.type) return;
      const block = document.createElement('section');
      block.dataset.vbInserted = 'true';
      block.dataset.vbKey = safeKey(item.id);
      block.className = `vb-inserted vb-inserted-${safeKey(item.type)}`;
      const title = document.createElement('strong');
      title.textContent = String(item.title || item.type).slice(0, 160);
      const text = document.createElement('p');
      text.textContent = String(item.text || '').slice(0, 2000);
      if (item.type === 'image') {
        const imageUrl = safeUrl(item.image);
        if (!imageUrl) return;
        const image = document.createElement('img');
        image.src = imageUrl; image.alt = title.textContent; image.loading = 'lazy';
        block.append(image, text);
      } else if (item.type === 'button') {
        const href = safeUrl(item.href);
        if (!href) return;
        const link = document.createElement('a');
        link.className = 'button'; link.href = href; link.textContent = title.textContent;
        block.append(link, text);
      } else {
        block.append(title);
        if (text.textContent) block.append(text);
      }
      mount.prepend(block);
    });
  };
  const apply = (payload, preview = false) => {
    if (!payload || typeof payload !== 'object') return;
    markElements();
    const config = payload.config && typeof payload.config === 'object' ? payload.config : {};
    const overrides = config.overrides && typeof config.overrides === 'object' ? config.overrides : {};
    Object.entries(overrides).forEach(([key, value]) => applyOverride(key, value));
    renderElements(config.elements);
    setStyle(payload.css || '');
    root.dataset.vbApplied = preview ? 'preview' : 'published';
  };
  const sendSelection = (event) => {
    if (!window.parent || window.parent === window) return;
    const node = event.target.closest?.('[data-vb-key]');
    if (!node) return;
    event.preventDefault();
    event.stopPropagation();
    window.parent.postMessage({
      type: 'iqzodiac-vb-select',
      key: node.dataset.vbKey,
      elementType: node.dataset.vbType || node.tagName.toLowerCase(),
      tag: node.tagName.toLowerCase(),
      text: node.matches('img') ? '' : node.textContent.trim().slice(0, 2000),
      href: node instanceof HTMLAnchorElement ? node.getAttribute('href') || '' : '',
      image: node instanceof HTMLImageElement ? node.currentSrc || node.src : '',
      protected: Boolean(node.closest('[data-dynamic-component], .live-room, .audio-room, .audio-room-card, .room-card, .site-nav, footer, .livekit-live-button, .room-join-button, .room-manage-button'))
    }, '*');
  };
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || !event.data || event.data.type !== 'iqzodiac-vb-preview') return;
    apply({ config: event.data.config, css: event.data.css }, true);
  });
  if (window.top !== window.self) document.addEventListener('click', sendSelection, true);
  const loadPublished = async () => {
    try {
      const client = window.IQZodiacSupabase ? await window.IQZodiacSupabase.ready : null;
      if (!client) return;
      const { data } = await client.rpc('iqzodiac_get_published_visual_builder', { p_page_key: pageKey });
      if (data) apply(data, false);
    } catch { /* Original site remains the fallback when the builder is unavailable. */ }
  };
  markElements();
  loadPublished();
  window.IQZodiacVisualBuilderRuntime = Object.freeze({ apply });
})();
