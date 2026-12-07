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
        if (window.top !== window.self) node.setAttribute('draggable', 'true');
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
  const responsiveProperties = /^(color|background-color|font-size|font-weight|line-height|text-align|border-radius|padding|margin|display|width|max-width|min-height|opacity|height|gap|grid-template-columns|flex-direction)$/i;
  const safeDeclarations = (value) => String(value || '').split(';').map((part) => part.trim()).filter(Boolean).map((part) => { const index=part.indexOf(':'); if(index<1)return ''; const property=part.slice(0,index).trim().toLowerCase(); const val=part.slice(index+1).trim(); if(!responsiveProperties.test(property) || !val || /[{}<>]|url\s*\(|expression|javascript:|!important/i.test(val)) return ''; return `${property}:${val.slice(0,120)}`; }).filter(Boolean).join(';');
  const applyResponsiveRules = (elements) => {
    let rules='';
    (Array.isArray(elements) ? elements : []).forEach((item) => { const id=safeKey(item?.id); const responsive=item?.responsive && typeof item.responsive==='object' ? item.responsive : {}; const tablet=safeDeclarations(responsive.tablet); const mobile=safeDeclarations(responsive.mobile); if(!id)return; if(tablet)rules+=`@media (min-width:601px) and (max-width:1024px){[data-vb-key=\"${id}\"]{${tablet}}}`; if(mobile)rules+=`@media (max-width:600px){[data-vb-key=\"${id}\"]{${mobile}}}`; });
    let style=document.getElementById('iqzodiac-visual-builder-responsive'); if(!style){style=document.createElement('style');style.id='iqzodiac-visual-builder-responsive';document.head.appendChild(style);} style.textContent=rules.slice(0,120000);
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
    const valid = elements.filter((item) => item && typeof item === 'object' && item.id && item.type);
    const byParent = new Map();
    valid.forEach((item) => { if (item.hidden === true) return; const key = item.parentId || ''; if (!byParent.has(key)) byParent.set(key, []); byParent.get(key).push(item); });
    const make = (item) => {
      if (item.hidden === true) return null;
      const block = document.createElement(['heading','text'].includes(item.type) ? (item.type === 'heading' ? 'h2' : 'p') : item.type === 'button' ? 'div' : 'section');
      block.dataset.vbInserted = 'true'; block.dataset.vbKey = safeKey(item.id); block.className = `vb-inserted vb-inserted-${safeKey(item.type)}`;
      const styles = item.styles && typeof item.styles === 'object' ? item.styles : {};
      for (const [property, value] of Object.entries(styles)) { if (/^(color|backgroundColor|fontSize|fontWeight|lineHeight|textAlign|borderRadius|padding|margin|display|width|maxWidth|minHeight|opacity|height|gap|flexDirection|boxShadow|border|objectFit)$/ .test(property)) block.style[property] = String(value).slice(0, 160); }
      const title = String(item.title || item.type).slice(0, 160); const text = String(item.text || '').slice(0, 2000);
      if (item.type === 'image') { const imageUrl = safeUrl(item.image); if (imageUrl) { const image = document.createElement('img'); image.src=imageUrl; image.alt=title; image.loading='lazy'; image.style.maxWidth='100%'; block.append(image); } if(text) { const caption=document.createElement('p'); caption.textContent=text; block.append(caption); } }
      else if (item.type === 'video') { const video=document.createElement('video'); video.controls=true; video.preload='metadata'; const source=safeUrl(item.image||item.href); if(source){video.src=source;video.style.maxWidth='100%';block.append(video);} if(text){const caption=document.createElement('p');caption.textContent=text;block.append(caption);} }
      else if (item.type === 'button') { const href=safeUrl(item.href); const link=href?document.createElement('a'):document.createElement('button'); link.className='button vb-builder-button'; link.textContent=title||'زر'; if(href){link.href=href;link.target=item.target==='_blank'?'_blank':'_self';if(link.target==='_blank')link.rel='noopener noreferrer';}else{link.type='button';link.title='أضف رابطًا من Inspector لتفعيل هذا الزر';link.addEventListener('click',()=>link.classList.add('vb-builder-button-needs-link'));} block.append(link); if(text){const caption=document.createElement('p');caption.textContent=text;block.append(caption);} }
      else if (item.type === 'divider') block.innerHTML='<hr aria-hidden="true">';
      else if (item.type === 'spacer') block.style.minHeight=styles.minHeight||'32px';
      else { const heading=document.createElement('strong'); heading.textContent=title; block.append(heading); if(text){const paragraph=document.createElement('p');paragraph.textContent=text;block.append(paragraph);} }
      return block;
    };
    const appendTree = (item, parentNode) => { const block=make(item); if (!block) return; parentNode.append(block); (byParent.get(item.id) || []).forEach((child) => appendTree(child, block)); };
    (byParent.get('') || []).forEach((item) => { let target=mount; if(item.mountKey){ try { const escapeKey=window.CSS?.escape ? window.CSS.escape(String(item.mountKey)) : String(item.mountKey).replace(/[^a-zA-Z0-9_-]/g,'-'); const candidate=document.querySelector(`[data-vb-key=\"${escapeKey}\"]`); if(candidate) target=candidate; } catch { /* fall back to the page main mount */ } } appendTree(item,target); });
  };
  const apply = (payload, preview = false) => {
    if (!payload || typeof payload !== 'object') return;
    markElements();
    const config = payload.config && typeof payload.config === 'object' ? payload.config : {};
    const overrides = config.overrides && typeof config.overrides === 'object' ? config.overrides : {};
    Object.entries(overrides).forEach(([key, value]) => applyOverride(key, value));
    renderElements(config.elements);
    applyResponsiveRules(config.elements);
    setStyle(payload.css || '');
    root.dataset.vbApplied = preview ? 'preview' : 'published';
  };
  const protectedSelector = '[data-dynamic-component], .live-room, .audio-room, .audio-room-card, .room-card, .site-nav, footer, .livekit-live-button, .room-join-button, .room-manage-button';
  const postSelection = (node) => {
    if (!window.parent || window.parent === window || !node) return;
    document.querySelectorAll('[data-vb-selected="true"]').forEach((selected) => { selected.dataset.vbSelected='false'; selected.style.outline=''; });
    node.dataset.vbSelected='true'; node.style.outline='2px solid #38bdf8'; node.style.outlineOffset='2px';
    const protectedNode = node.closest(protectedSelector);
    window.parent.postMessage({
      type: 'iqzodiac-vb-select',
      key: node.dataset.vbKey,
      elementType: node.dataset.vbType || node.tagName.toLowerCase(),
      tag: node.tagName.toLowerCase(),
      text: node.matches('img') ? '' : node.textContent.trim().slice(0, 2000),
      href: node instanceof HTMLAnchorElement ? node.getAttribute('href') || '' : '',
      image: node instanceof HTMLImageElement ? node.currentSrc || node.src : '',
      protected: Boolean(protectedNode)
    }, '*');
  };
  const beginInlineEdit = (event) => {
    if (!window.parent || window.parent === window) return;
    const node = event.target.closest?.('[data-vb-key]');
    if (!node || node.closest(protectedSelector) || node.matches('img, input, textarea, select, video, audio')) return;
    const editable = node.matches('strong,h1,h2,h3,h4,h5,h6,p,a,button') ? node : node.querySelector('strong,h1,h2,h3,h4,h5,h6,p,a,button') || node;
    if (editable.dataset.vbEditing === 'true') return;
    event.preventDefault(); event.stopPropagation();
    editable.dataset.vbEditing = 'true'; editable.contentEditable = 'true'; editable.style.outline = '2px solid #38bdf8'; editable.focus();
    const finish = () => {
      editable.contentEditable = 'false'; delete editable.dataset.vbEditing; editable.style.outline = '';
      const field = editable.matches('strong,h1,h2,h3,h4,h5,h6,button') ? 'title' : 'text';
      window.parent.postMessage({type:'iqzodiac-vb-inline-edit',key:node.dataset.vbKey,field,value:editable.textContent.trim().slice(0,2000)}, '*');
      editable.removeEventListener('blur', finish);
    };
    editable.addEventListener('blur', finish);
  };
  const sendSelection = (event) => {
    const node = event.target.closest?.('[data-vb-key]');
    if (!node) return;
    event.preventDefault(); event.stopPropagation(); postSelection(node);
  };
  const beginDrag = (event) => {
    const node = event.target.closest?.('[data-vb-key]');
    if (!node || node.closest(protectedSelector)) { event.preventDefault(); return; }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', node.dataset.vbKey || '');
    node.dataset.vbDragging = 'true';
  };
  const endDrag = (event) => { const node = event.target.closest?.('[data-vb-key]'); if (node) delete node.dataset.vbDragging; };
  const dragOver = (event) => {
    const target = event.target.closest?.('[data-vb-key]');
    if (!target || target.closest(protectedSelector)) return;
    event.preventDefault(); event.dataTransfer.dropEffect = 'move';
    document.querySelectorAll('[data-vb-drop-target="true"]').forEach((node) => { if (node !== target) delete node.dataset.vbDropTarget; });
    target.dataset.vbDropTarget = 'true';
  };
  const drop = (event) => {
    const target = event.target.closest?.('[data-vb-key]');
    const sourceKey = event.dataTransfer?.getData('text/plain');
    if (!target || !sourceKey || target.closest(protectedSelector) || sourceKey === target.dataset.vbKey) return;
    event.preventDefault(); event.stopPropagation();
    document.querySelectorAll('[data-vb-drop-target="true"], [data-vb-dragging="true"]').forEach((node) => { delete node.dataset.vbDropTarget; delete node.dataset.vbDragging; });
    if (window.parent && window.parent !== window) window.parent.postMessage({ type:'iqzodiac-vb-drop', sourceKey, targetKey:target.dataset.vbKey, targetType:target.dataset.vbType || target.tagName.toLowerCase() }, '*');
  };
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || !event.data || event.data.type !== 'iqzodiac-vb-preview') return;
    apply({ config: event.data.config, css: event.data.css }, true);
  });
  if (window.top !== window.self) {
    document.addEventListener('click', sendSelection, true);
    document.addEventListener('dblclick', beginInlineEdit, true);
    document.addEventListener('dragstart', beginDrag, true);
    document.addEventListener('dragend', endDrag, true);
    document.addEventListener('dragover', dragOver, true);
    document.addEventListener('drop', drop, true);
  }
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
