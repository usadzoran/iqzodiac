(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const el = {
    status: $('#moderator-status'), identity: $('#moderator-identity'), logout: $('#moderator-logout'), scopes: $('#moderator-scope-grid'),
    reportsPanel: $('#moderator-reports'), reportSection: $('#moderator-report-section'), reportsList: $('#moderator-reports-list'),
    newsPanel: $('#moderator-news'), newsList: $('#moderator-news-list'), newsCreate: $('#moderator-news-create'), categoryManager: $('#moderator-category-manager'), categoryList: $('#moderator-category-list'),
    newsDialog: $('#moderator-news-dialog'), newsForm: $('#moderator-news-form'), newsId: $('#moderator-news-id'), newsTitle: $('#moderator-news-title-input'),
    newsCategory: $('#moderator-news-category'), newsSummary: $('#moderator-news-summary'), newsBody: $('#moderator-news-body'), newsPublished: $('#moderator-news-published'), newsFormStatus: $('#moderator-news-form-status'),
  };
  const sectionInfo = {
    reels: { name: 'الريلز', desc: 'إدارة ومراجعة محتوى الريلز وفق الصلاحيات الممنوحة.', href: './iqz-control-7f3a91c2.html#media', icon: '◉' },
    videos: { name: 'الفيديوهات', desc: 'إدارة ومراجعة الفيديوهات المنشورة وفق الصلاحيات الممنوحة.', href: './iqz-control-7f3a91c2.html#media', icon: '▶' },
    news: { name: 'الأخبار', desc: 'مراجعة الأخبار والتصنيفات التي يسمح لك المالك بإدارتها.', icon: '▤' },
    'visual-builder': { name: 'محرر الموقع', desc: 'فتح محرر التصميم المرئي وفق التفويض النشط.', href: './iqz-control-7f3a91c2.html#design', icon: '✦' },
  };
  const permissionNames = { view: 'عرض', edit: 'تعديل', create: 'إنشاء', moderate: 'إشراف', reports: 'معالجة الشكاوى' };
  const reportReasons = { spam: 'رسائل مزعجة', harassment: 'تحرش أو إساءة', copyright: 'حقوق نشر', misinformation: 'معلومات مضللة', unsafe: 'محتوى غير آمن', other: 'سبب آخر' };
  const reportStatuses = { open: 'مفتوحة', reviewing: 'قيد المراجعة', resolved: 'تمت المعالجة', dismissed: 'مرفوضة' };
  let client, access = null, categories = [], articles = [];
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const setStatus = (message, state = '') => { el.status.textContent = message; el.status.dataset.state = state; };
  const sectionAllowed = (section, permission) => {
    const grants = access?.sections?.[section];
    if (!grants) return false;
    if (permission === 'view') return Boolean(grants.view || grants.edit || grants.create || grants.moderate || grants.reports);
    return Boolean(grants[permission]);
  };
  const canWorkNews = () => ['view', 'edit', 'create', 'moderate', 'reports'].some((permission) => sectionAllowed('news', permission));
  const invoke = async (name, body) => {
    const { data, error } = await client.functions.invoke(name, { body });
    if (error) {
      const context = error.context;
      if (context && typeof context.json === 'function') {
        try { const payload = await context.json(); throw new Error(payload.error || error.message || 'تعذر إكمال الطلب.'); } catch (readError) { if (readError instanceof Error && readError.message !== 'Unexpected end of JSON input') throw readError; }
      }
      throw new Error(error.message || 'تعذر إكمال الطلب.');
    }
    return data;
  };
  const scopedLink = (section, permission) => {
    const info = sectionInfo[section];
    if (!info?.href) return null;
    const a = document.createElement('a'); a.className = 'moderator-action-button'; a.href = section === 'reels' || section === 'videos' ? `./iqz-control-7f3a91c2.html?moderatorSection=${section}#media` : info.href; a.textContent = section === 'visual-builder' ? 'فتح محرر التصميم' : 'فتح أدوات القسم';
    return a;
  };
  const renderScopes = () => {
    el.scopes.replaceChildren();
    const entries = Object.entries(access?.sections || {}).filter(([section, grants]) => sectionInfo[section] && Object.values(grants || {}).some(Boolean));
    for (const [section, grants] of entries) {
      const card = document.createElement('article'); card.className = 'moderator-scope-card';
      const title = document.createElement('h2'); title.textContent = `${sectionInfo[section].icon} ${sectionInfo[section].name}`;
      const desc = document.createElement('p'); desc.textContent = sectionInfo[section].desc;
      const chips = document.createElement('div'); chips.className = 'moderator-permission-list';
      for (const [key, label] of Object.entries(permissionNames)) if (grants?.[key]) { const chip = document.createElement('span'); chip.className = 'moderator-permission'; chip.textContent = label; chips.append(chip); }
      card.append(title, desc, chips);
      const links = document.createElement('div'); links.className = 'moderator-scope-links';
      if (sectionAllowed(section, 'reports')) { el.reportsPanel.hidden = false; addReportOption(section); }
      if (section === 'news' && canWorkNews()) {
        el.newsPanel.hidden = false;
        if (sectionAllowed(section, 'create')) el.newsCreate.hidden = false;
      }
      const link = scopedLink(section);
      if (link) links.append(link);
      if (section === 'news' && sectionAllowed(section, 'view')) { const newsAnchor = document.createElement('a'); newsAnchor.className = 'moderator-action-button'; newsAnchor.href = './news.html'; newsAnchor.textContent = 'عرض الأخبار المنشورة'; links.append(newsAnchor); }
      if (links.childElementCount) card.append(links);
      el.scopes.append(card);
    }
    if (!entries.length) { setStatus('لا توجد صلاحيات أقسام نشطة لهذا الحساب. اطلب من صاحب الموقع مراجعة تعيينك.', 'error'); return; }
    el.scopes.hidden = false;
    setStatus(`تم التحقق من الصلاحيات النشطة: ${entries.length} ${entries.length === 1 ? 'قسم' : 'أقسام'}.`, 'success');
  };
  function addReportOption(section) {
    const info = sectionInfo[section];
    if (!info || [...el.reportSection.options].some((option) => option.value === section)) return;
    const option = document.createElement('option'); option.value = section; option.textContent = info.name; el.reportSection.append(option);
  }
  const reportCard = (report) => {
    const article = document.createElement('article'); article.className = 'moderator-record';
    const title = document.createElement('h3'); title.textContent = report.content_title || 'محتوى مبلغ عنه';
    const meta = document.createElement('div'); meta.className = 'moderator-record-meta';
    [sectionInfo[report.section_key]?.name || report.section_key, reportReasons[report.reason] || report.reason, report.reporter_name || 'مستخدم', new Date(report.created_at).toLocaleString('ar')].forEach((value) => { const span = document.createElement('span'); span.textContent = value; meta.append(span); });
    const details = document.createElement('p'); details.textContent = report.details || 'لم يضف المبلّغ تفاصيل.';
    const controls = document.createElement('div'); controls.className = 'moderator-report-actions';
    const status = document.createElement('select'); status.setAttribute('aria-label', 'حالة البلاغ');
    Object.entries(reportStatuses).forEach(([value, label]) => { const option = document.createElement('option'); option.value = value; option.textContent = label; status.append(option); }); status.value = report.status;
    const save = document.createElement('button'); save.type = 'button'; save.className = 'moderator-action-button moderator-action-primary'; save.textContent = 'حفظ الحالة';
    save.disabled = !sectionAllowed(report.section_key, 'reports');
    save.addEventListener('click', async () => { save.disabled = true; try { await invoke('moderator-reports', { action: 'update_status', section_key: report.section_key, report_id: report.id, status: status.value }); await loadReports(); } catch (error) { setStatus(error.message, 'error'); save.disabled = false; } });
    const dateHandled = report.handled_at ? new Date(report.handled_at).toLocaleString('ar') : '';
    controls.append(status, save); article.append(title, meta, details); if (dateHandled) { const handled = document.createElement('p'); handled.textContent = `آخر تحديث: ${dateHandled}`; article.append(handled); } article.append(controls); return article;
  };
  async function loadReports() {
    const section = el.reportSection.value;
    if (!section || !sectionAllowed(section, 'reports')) { el.reportsList.innerHTML = '<p class="moderator-empty">لا تملك صلاحية معالجة شكاوى هذا القسم.</p>'; return; }
    el.reportsList.innerHTML = '<p class="moderator-empty">جارٍ تحميل الشكاوى…</p>';
    try {
      const result = await invoke('moderator-reports', { action: 'list', section_key: section });
      el.reportsList.replaceChildren();
      if (!result.reports?.length) { el.reportsList.innerHTML = '<p class="moderator-empty">لا توجد شكاوى لهذا القسم حالياً.</p>'; return; }
      result.reports.forEach((report) => el.reportsList.append(reportCard(report)));
    } catch (error) { el.reportsList.innerHTML = `<p class="moderator-empty">${escapeHTML(error.message)}</p>`; }
  }
  const renderNews = () => {
    el.newsList.replaceChildren();
    if (!articles.length) { el.newsList.innerHTML = '<p class="moderator-empty">لا توجد أخبار بعد.</p>'; return; }
    articles.forEach((item) => {
      const card = document.createElement('article'); card.className = 'moderator-record';
      const title = document.createElement('h3'); title.textContent = item.title;
      const meta = document.createElement('div'); meta.className = 'moderator-record-meta';
      const category = categories.find((candidate) => candidate.id === item.category_id);
      [category?.name_ar || category?.name_en || 'بلا تصنيف', item.is_published ? 'منشور' : 'مسودة', item.published_at ? new Date(item.published_at).toLocaleDateString('ar') : ''].filter(Boolean).forEach((label) => { const span = document.createElement('span'); span.textContent = label; meta.append(span); });
      const summary = document.createElement('p'); summary.textContent = item.summary || '';
      card.append(title, meta, summary);
      const actions = document.createElement('div'); actions.className = 'moderator-report-actions';
      if (sectionAllowed('news', 'edit')) { const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'moderator-action-button'; edit.textContent = 'تعديل'; edit.addEventListener('click', () => openNews(item)); actions.append(edit); }
      if (sectionAllowed('news', 'moderate')) { const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'moderator-action-button'; remove.textContent = 'حذف الخبر'; remove.addEventListener('click', async () => { if (!window.confirm('هل تريد حذف هذا الخبر؟')) return; try { await invoke('admin-news', { action: 'delete_article', id: item.id }); await loadNews(); } catch (error) { setStatus(error.message, 'error'); } }); actions.append(remove); }
      if (actions.childElementCount) card.append(actions);
      el.newsList.append(card);
    });
    el.categoryManager.hidden = !(sectionAllowed('news', 'create') || sectionAllowed('news', 'edit'));
    el.categoryList.replaceChildren();
    categories.forEach((category) => {
      const card = document.createElement('article'); card.className = 'moderator-record';
      const title = document.createElement('h3'); title.textContent = `${category.name_ar || ''} / ${category.name_en || ''}`;
      const meta = document.createElement('p'); meta.textContent = `${category.is_active === false ? 'غير نشط' : 'نشط'} · الترتيب ${category.sort_order ?? 100}`;
      card.append(title, meta);
      if (sectionAllowed('news', 'edit')) { const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'moderator-action-button'; edit.textContent = 'تعديل'; edit.addEventListener('click', () => { $('#moderator-category-id').value = category.id; $('#moderator-category-ar').value = category.name_ar || ''; $('#moderator-category-en').value = category.name_en || ''; $('#moderator-category-order').value = String(category.sort_order ?? 100); $('#moderator-category-active').checked = category.is_active !== false; }); card.append(edit); }
      el.categoryList.append(card);
    });
  };
  async function loadNews() {
    if (!sectionAllowed('news', 'view')) { el.newsPanel.hidden = true; return; }
    el.newsList.innerHTML = '<p class="moderator-empty">جارٍ تحميل الأخبار…</p>';
    try { const result = await invoke('admin-news', { action: 'list' }); articles = result.articles || []; categories = result.categories || []; renderNews(); }
    catch (error) { el.newsList.innerHTML = `<p class="moderator-empty">${escapeHTML(error.message)}</p>`; }
  }
  const openNews = (item = null) => {
    el.newsForm.reset(); el.newsId.value = item?.id || ''; el.newsTitle.value = item?.title || ''; el.newsSummary.value = item?.summary || ''; el.newsBody.value = item?.body || ''; el.newsPublished.checked = item?.is_published === true;
    el.newsCategory.replaceChildren(); const empty = document.createElement('option'); empty.value = ''; empty.textContent = 'بلا تصنيف'; el.newsCategory.append(empty);
    categories.forEach((category) => { const option = document.createElement('option'); option.value = category.id; option.textContent = category.name_ar || category.name_en; el.newsCategory.append(option); });
    el.newsCategory.value = item?.category_id || ''; $('#moderator-news-dialog-title').textContent = item ? 'تعديل الخبر' : 'خبر جديد'; el.newsFormStatus.textContent = ''; el.newsDialog.showModal();
  };
  async function start() {
    try {
      client = await window.IQZodiacSupabase.ready;
      const { data: session, error: sessionError } = await client.auth.getSession();
      if (sessionError || !session?.session) { setStatus('سجّل الدخول إلى IQZodiac أولاً، ثم ارجع إلى الملف الشخصي وافتح لوحة المشرف.', 'error'); return; }
      const { data: result, error } = await client.rpc('iqzodiac_my_admin_panel_access');
      if (error) throw error;
      access = result || { role: 'none', sections: {} };
      if (access.role !== 'moderator' && access.role !== 'owner') { setStatus('هذا الحساب ليس لديه تعيين مشرف نشط.', 'error'); return; }
      el.identity.textContent = session.session.user.email || 'مشرف IQZodiac'; el.logout.hidden = false;
      renderScopes();
      if ([...el.reportSection.options].length) { el.reportSection.value = el.reportSection.options[0].value; void loadReports(); }
      if (sectionAllowed('news', 'view')) void loadNews();
    } catch (error) { setStatus(error.message || 'تعذر التحقق من صلاحيات المشرف.', 'error'); }
  }
  el.logout.addEventListener('click', async () => { await client.auth.signOut(); window.location.href = './profile.html'; });
  el.reportSection.addEventListener('change', () => void loadReports()); $('#moderator-reports-refresh').addEventListener('click', () => void loadReports());
  $('#moderator-news-refresh').addEventListener('click', () => void loadNews()); el.newsCreate.addEventListener('click', () => openNews());
  $('#moderator-news-cancel').addEventListener('click', () => el.newsDialog.close()); $('#moderator-news-cancel-x').addEventListener('click', () => el.newsDialog.close());
  el.newsForm.addEventListener('submit', async (event) => {
    event.preventDefault(); const id = el.newsId.value;
    if (id && !sectionAllowed('news', 'edit')) return setStatus('لا تملك صلاحية تعديل الأخبار.', 'error');
    if (!id && !sectionAllowed('news', 'create')) return setStatus('لا تملك صلاحية إنشاء الأخبار.', 'error');
    const button = $('#moderator-news-save'); button.disabled = true; el.newsFormStatus.textContent = 'جارٍ الحفظ…';
    try {
      await invoke('admin-news', { action: 'save_article', ...(id ? { id } : {}), category_id: el.newsCategory.value || null, title: el.newsTitle.value, summary: el.newsSummary.value, body: el.newsBody.value, source_type: 'text', source_name: 'IQZodiac', is_published: el.newsPublished.checked });
      el.newsDialog.close(); await loadNews();
    } catch (error) { el.newsFormStatus.textContent = error.message || 'تعذر حفظ الخبر.'; }
    finally { button.disabled = false; }
  });
  $('#moderator-category-reset').addEventListener('click', () => { $('#moderator-category-form').reset(); $('#moderator-category-id').value = ''; $('#moderator-category-order').value = '100'; $('#moderator-category-status').textContent = ''; });
  $('#moderator-category-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const id = $('#moderator-category-id').value;
    if (id && !sectionAllowed('news', 'edit')) return $('#moderator-category-status').textContent = 'لا تملك صلاحية تعديل التصنيفات.';
    if (!id && !sectionAllowed('news', 'create')) return $('#moderator-category-status').textContent = 'لا تملك صلاحية إنشاء التصنيفات.';
    const button = $('#moderator-category-save'); button.disabled = true; $('#moderator-category-status').textContent = 'جارٍ الحفظ…';
    try {
      await invoke('admin-news', { action: 'save_category', ...(id ? { id } : {}), name_ar: $('#moderator-category-ar').value, name_en: $('#moderator-category-en').value, sort_order: Number($('#moderator-category-order').value), is_active: $('#moderator-category-active').checked });
      $('#moderator-category-form').reset(); $('#moderator-category-id').value = ''; $('#moderator-category-order').value = '100'; $('#moderator-category-status').textContent = 'تم حفظ التصنيف.'; await loadNews();
    } catch (error) { $('#moderator-category-status').textContent = error.message || 'تعذر حفظ التصنيف.'; }
    finally { button.disabled = false; }
  });
  void start();
})();
