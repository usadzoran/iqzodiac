(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  let ownerReady = false;
  let initialized = false;

  const sections = {
    users: { view: 'users', subtabs: [{ key: 'users', label: 'إدارة المستخدمين' }, { key: 'moderators', label: 'الصلاحيات والمشرفون' }] },
    media: { view: 'media', mediaKind: 'reel' },
    store: {
      subtabs: [
        { key: 'marketplace', label: 'إعلانات Market' },
        { key: 'vip', label: 'إدارة VIP' },
        { key: 'premium-zone-admin', label: 'Premium / Adult' },
        { key: 'cash-transactions', label: 'المعاملات النقدية' },
      ],
    },
    dating: {
      notice: {
        title: 'المواعدة',
        body: 'ميزة Match متاحة للمستخدمين، لكن لا توجد حاليًا أداة إدارية مخصصة لإدارة المطابقات أو ملفات المواعدة.',
      },
    },
    adult: {
      notice: {
        title: 'Adult Zone — قيد التجهيز',
        body: 'هذا القسم مستقل عن Media. لا تظهر هنا Reels العادية أو أدواتها. حالة Adult Reels وPremium Live وبوابات التحقق والدفع تُدار من تبويب Premium / Adult ضمن المتجر وVIP، وستبقى الميزات مغلقة حتى اكتمال التجهيز.',
        actions: [{ label: 'معاينة صفحة قريباً', href: './adult-zone.html' }],
      },
    },
    reports: {
      notice: {
        title: 'الشكاوى والبلاغات',
        body: 'توجد مصادر لبلاغات السوق والبث VIP في قاعدة البيانات، لكن لا توجد شاشة مركزية لعرض البلاغات أو معالجتها بعد.',
      },
    },
    security: {
      view: 'users',
      subtabs: [{ key: 'users', label: 'الحسابات وإيقافها' }, { key: 'moderators', label: 'صلاحيات لوحة الإدارة' }],
      notice: {
        title: 'الأمن',
        body: 'يمكن إيقاف الحسابات وإدارة صلاحيات مشرفي لوحة الإدارة عبر الأدوات الحالية. لا يوجد مركز أمني مستقل لمراجعة الأحداث أو التنبيهات.',
      },
    },
    referrals: { view: 'referrals' },
    'ai-management': { subtabs: [{ key: 'ai-management', label: 'AI Management' }] },
    design: { view: 'design' },
    live: {
      notice: {
        title: 'البث المباشر',
        body: 'هذه روابط معاينة البث العادي وVIP. لا توجد حاليًا لوحة مركزية لمراقبة البث التسويقي أو بث البالغين؛ استوديو الإعلانات لا يدير البث الحي.',
        actions: [
          { label: 'معاينة البث العادي', href: './live.html' },
          { label: 'معاينة VIP Live', href: './vip-live.html' },
          { label: 'استوديو الإعلانات', href: './orbit-ads-studio-7f3a91c2.html' },
        ],
      },
    },
  };

  const hideLegacyPanels = () => {
    $$('[data-admin-view-panel]').forEach((panel) => { panel.hidden = true; });
    $$('[data-admin-section-panel]').forEach((panel) => { panel.hidden = true; });
    $$('[data-admin-view]').forEach((button) => button.classList.remove('is-active'));
  };

  const showLegacyView = (view) => {
    const button = $(`[data-admin-view="${view}"]`);
    if (!button || button.disabled) {
      hideLegacyPanels();
      return false;
    }
    button.click();
    $$('[data-admin-view]').forEach((item) => item.classList.toggle('is-active', item === button));
    $$('[data-admin-view-panel]').forEach((panel) => { panel.hidden = panel.dataset.adminViewPanel !== view; });
    return true;
  };

  const renderNotice = (notice) => {
    const panel = $('#admin-section-notice');
    const title = $('#admin-section-notice-title');
    const body = $('#admin-section-notice-body');
    const actions = $('#admin-section-notice-actions');
    if (!panel || !title || !body || !actions) return;
    actions.replaceChildren();
    if (!notice) { panel.hidden = true; return; }
    title.textContent = notice.title;
    body.textContent = notice.body;
    (notice.actions || []).forEach((item) => {
      const link = document.createElement('a');
      link.className = 'admin-button';
      link.href = item.href;
      link.textContent = item.label;
      link.target = '_blank';
      link.rel = 'noopener';
      actions.append(link);
    });
    panel.hidden = false;
  };

  const selectMediaKind = (kind) => {
    if (!kind) return;
    window.requestAnimationFrame(() => {
      $(`[data-media-kind="${kind}"]`)?.click();
    });
  };

  const showTool = (view, mediaKind) => {
    $$('[data-admin-section-panel]').forEach((panel) => { panel.hidden = true; });
    if (!view) { hideLegacyPanels(); return; }
    if (!showLegacyView(view)) return;
    selectMediaKind(mediaKind);
  };

  const renderSubtabs = (config) => {
    const nav = $('#admin-section-subtabs');
    if (!nav) return;
    nav.replaceChildren();
    if (!config.subtabs?.length) { nav.hidden = true; return; }
    config.subtabs.forEach((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `admin-section-subtab${index === 0 ? ' is-active' : ''}`;
      button.dataset.adminSectionSubtab = item.key;
      button.textContent = item.label;
      if (index === 0) button.setAttribute('aria-current', 'page');
      nav.append(button);
    });
    nav.hidden = false;
  };

  const selectSubtab = (sectionKey, subtabKey) => {
    const config = sections[sectionKey];
    const subtab = config?.subtabs?.find((item) => item.key === subtabKey);
    if (!subtab) return;
    $$('.admin-section-subtab').forEach((button) => {
      const active = button.dataset.adminSectionSubtab === subtabKey;
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    const customPanel = $(`[data-admin-section-panel="${subtabKey}"]`);
    if (customPanel) {
      hideLegacyPanels();
      customPanel.hidden = false;
      document.dispatchEvent(new CustomEvent('iqz:admin-section-panel-open', { detail: { key: subtabKey } }));
      return;
    }
    showTool(subtab.key, null);
  };

  const selectSection = (sectionKey) => {
    const config = sections[sectionKey];
    if (!config) return;
    $$('[data-admin-section-tab]').forEach((button) => {
      const active = button.dataset.adminSectionTab === sectionKey;
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    renderSubtabs(config);
    renderNotice(config.notice);
    if (config.subtabs?.length) {
      selectSubtab(sectionKey, config.subtabs[0].key);
      return;
    }
    showTool(config.view, config.mediaKind);
  };

  const initialize = () => {
    const directory = $('#admin-section-directory');
    if (!ownerReady || initialized || !directory || directory.hidden) return;
    initialized = true;
    $('.admin-main-tabs')?.classList.add('is-replaced-by-sections');
    selectSection('users');
  };

  document.addEventListener('click', (event) => {
    const sectionTab = event.target.closest('[data-admin-section-tab]');
    if (sectionTab) { selectSection(sectionTab.dataset.adminSectionTab); return; }
    const subtab = event.target.closest('[data-admin-section-subtab]');
    if (subtab) {
      const activeSection = $('[data-admin-section-tab][aria-current="page"]')?.dataset.adminSectionTab;
      if (activeSection) selectSubtab(activeSection, subtab.dataset.adminSectionSubtab);
    }
  });

  document.addEventListener('iqz:admin-owner-ready', () => { ownerReady = true; initialize(); });
  window.addEventListener('load', initialize, { once: true });
  if ($('#admin-section-directory') && !$('#admin-section-directory').hidden) ownerReady = true;
  initialize();
})();
