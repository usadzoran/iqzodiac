(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const state = {
    client: null,
    access: null,
    kind: 'reel',
    rows: [],
    categories: { reel: [], video: [] },
    categoryId: { reel: '', video: '' },
    page: 1,
    loading: false,
  };
  const labels = { reel: 'Reels', video: 'Videos' };
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const date = (value) => value ? new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
  const toast = (message, error = false) => {
    const node = $('#admin-toast');
    if (!node) return;
    node.textContent = message;
    node.dataset.error = error ? 'true' : 'false';
    node.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { node.hidden = true; }, 4200);
  };
  const setStatus = (message, error = false) => {
    const node = $(`#${state.kind}-status`);
    if (node) { node.textContent = message; node.classList.toggle('is-error', error); }
  };
  const can = (permission) => state.access?.role === 'owner' || Boolean(state.access?.sections?.[state.kind === 'reel' ? 'reels' : 'videos']?.[permission]);
  const invoke = async (action, payload = {}) => {
    const { data, error } = await state.client.functions.invoke('admin-users', { body: { action, media_type: state.kind, ...payload } });
    if (error) {
      let message = error.message;
      try { message = (await error.context?.json?.())?.error || message; } catch (_) {}
      throw new Error(message || 'admin_request_failed');
    }
    if (!data?.ok) throw new Error(data?.error || 'admin_request_failed');
    return data;
  };
  const explain = (error) => ({
    admin_scope_required: 'لا تملك صلاحية تنفيذ هذا الإجراء.',
    media_list_unavailable: 'تعذر تحميل المحتوى.',
    category_list_unavailable: 'تعذر تحميل التصنيفات.',
    category_create_failed: 'تعذر إنشاء التصنيف.',
    media_category_update_failed: 'تعذر إسناد المحتوى إلى هذا التصنيف.',
    category_lookup_failed: 'تعذر التحقق من التصنيف.',
    category_not_found: 'التصنيف المحدد غير موجود.',
    invalid_category: 'أدخل اسم التصنيف بالعربية والإنجليزية.',
    media_status_update_failed: 'تعذر تغيير حالة المحتوى.',
    media_delete_failed: 'تعذر حذف المحتوى.',
    warning_message_required: 'اكتب سبب المخالفة أولًا.',
  }[error?.message] || error?.message || 'تعذر تنفيذ العملية.');

  const categoryName = (category) => category.name_ar || category.name_en || 'تصنيف';
  const renderCategories = () => {
    const container = $(`#${state.kind}-categories`);
    if (!container) return;
    const selected = state.categoryId[state.kind] || '';
    const allLabel = state.kind === 'reel' ? 'كل Reels' : 'كل Videos';
    const buttons = [`<button type="button" class="media-category-chip${selected ? '' : ' is-active'}" data-media-category="">${allLabel}</button>`];
    for (const category of state.categories[state.kind] || []) {
      const id = String(category.id || '');
      if (!id) continue;
      const inactive = category.is_active === false;
      buttons.push(`<button type="button" class="media-category-chip${selected === id ? ' is-active' : ''}${inactive ? ' is-inactive' : ''}" data-media-category="${escapeHTML(id)}" aria-pressed="${selected === id ? 'true' : 'false'}">${escapeHTML(categoryName(category))}${inactive ? '<small>غير نشط</small>' : ''}</button>`);
    }
    container.innerHTML = buttons.join('');
    const createButton = document.querySelector(`#${state.kind}-content [data-media-category-create]`);
    if (createButton) createButton.hidden = !can('create');
  };

  const render = () => {
    const body = $(`#${state.kind}-table-body`);
    if (!body) return;
    body.innerHTML = state.rows.map((row) => {
      const category = row.category_name_ar || row.category_name_en;
      const categoryControls = can('edit') ? `<div class="media-row-category-control"><select class="media-row-category-select" data-media-category-select="${escapeHTML(row.id)}" aria-label="تصنيف ${escapeHTML(row.title || labels[state.kind])}"><option value=""${row.category_id ? '' : ' selected'}>بدون تصنيف</option>${(state.categories[state.kind] || []).map((item) => `<option value="${escapeHTML(item.id)}"${String(item.id) === String(row.category_id || '') ? ' selected' : ''}>${escapeHTML(categoryName(item))}${item.is_active === false ? ' (غير نشط)' : ''}</option>`).join('')}</select><button class="admin-action" type="button" data-media-category-save="${escapeHTML(row.id)}">حفظ التصنيف</button></div>` : '';
      return `<tr>
        <td><div class="media-preview-cell">${row.preview_url ? `<button class="media-preview-trigger" type="button" data-media-preview="${escapeHTML(row.id)}" aria-label="تكبير ${labels[state.kind]}"><video src="${escapeHTML(row.preview_url)}" preload="metadata" muted playsinline></video><span>تكبير</span></button>` : '<span class="media-preview-empty">لا توجد معاينة</span>'}</div></td>
        <td><strong>${escapeHTML(row.title || (state.kind === 'reel' ? 'Reel بدون وصف' : 'فيديو بدون عنوان'))}</strong>${category ? `<span class="media-category-label">${escapeHTML(category)}</span>` : ''}<span class="user-muted">${escapeHTML(row.publisher_name || 'عضو في المجتمع')}</span>${row.publisher_handle ? `<span class="user-muted">@${escapeHTML(row.publisher_handle.replace(/^@/, ''))}</span>` : ''}${categoryControls}</td>
        <td><span class="media-status media-status-${escapeHTML(row.status)}">${row.status === 'pending' ? 'قيد المراجعة' : 'منشور'}</span><div class="user-muted">${escapeHTML(date(row.created_at))}</div></td>
        <td><div class="admin-actions">${can('moderate') ? `<button class="admin-action" type="button" data-media-status="${escapeHTML(row.id)}" data-status="${row.status === 'pending' ? 'published' : 'pending'}">${row.status === 'pending' ? 'نشر' : 'جعل Pending'}</button><button class="admin-action admin-action-danger" type="button" data-media-delete="${escapeHTML(row.id)}">حذف</button>` : ''}${can('reports') ? `<button class="admin-action" type="button" data-media-warn="${escapeHTML(row.id)}">إرسال تنبيه</button>` : ''}</div></td>
      </tr>`;
    }).join('');
    const empty = $(`#${state.kind}-empty`);
    empty.hidden = state.rows.length !== 0;
    if (!state.rows.length) empty.textContent = state.categoryId[state.kind] ? 'لا يوجد محتوى في هذا التصنيف.' : `لا توجد ${labels[state.kind]}.`;
    $(`#${state.kind}-count`).textContent = String(state.rows.length);
  };

  const loadCategories = async () => {
    const data = await invoke('list_categories');
    state.categories[state.kind] = Array.isArray(data.categories) ? data.categories : [];
    const selected = state.categoryId[state.kind];
    if (selected && !state.categories[state.kind].some((category) => String(category.id) === selected)) state.categoryId[state.kind] = '';
    renderCategories();
  };

  const load = async (page = 1) => {
    state.loading = true;
    setStatus(`جارٍ تحميل تصنيفات ومحتوى ${labels[state.kind]}…`);
    try {
      await loadCategories();
      const categoryId = state.categoryId[state.kind];
      const data = await invoke('list_media', { page, per_page: 30, ...(categoryId ? { category_id: categoryId } : {}) });
      state.rows = Array.isArray(data.items) ? data.items : [];
      state.page = data.page || page;
      render();
      setStatus(categoryId ? `تم تحميل ${state.rows.length} من ${labels[state.kind]} في «${categoryName(state.categories[state.kind].find((item) => String(item.id) === categoryId) || {})}».` : `تم تحميل ${state.rows.length} من ${labels[state.kind]}.`);
    } catch (error) {
      setStatus(explain(error), true);
      toast(explain(error), true);
    } finally {
      state.loading = false;
    }
  };

  const selectKind = (kind, shouldLoad = true) => {
    if (!['reel', 'video'].includes(kind)) return;
    state.kind = kind;
    document.querySelectorAll('[data-media-kind]').forEach((item) => {
      const active = item.dataset.mediaKind === kind;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('[data-media-panel]').forEach((panel) => { panel.hidden = panel.dataset.mediaPanel !== kind; });
    if (shouldLoad) void load(1);
  };

  const changeStatus = async (id, status) => {
    try { await invoke('set_media_status', { media_id: id, status }); toast(status === 'pending' ? 'تم تحويل المحتوى إلى قيد المراجعة.' : 'تم نشر المحتوى.'); await load(state.page); }
    catch (error) { toast(explain(error), true); }
  };
  const setCategory = async (id, button) => {
    const select = document.querySelector(`[data-media-category-select="${id}"]`);
    if (!select) return;
    button.disabled = true;
    try {
      await invoke('set_category', { media_id: id, category_id: select.value || null });
      toast('تم تحديث تصنيف المحتوى.');
      await load(state.page);
    } catch (error) { toast(explain(error), true); }
    finally { button.disabled = false; }
  };
  const remove = async (id) => {
    if (!window.confirm('هل تريد حذف هذا المحتوى نهائيًا؟')) return;
    try { await invoke('delete_media', { media_id: id }); toast('تم حذف المحتوى وطلب حذف ملفه من التخزين.'); await load(state.page); }
    catch (error) { toast(explain(error), true); }
  };
  const warn = async (id) => {
    const message = window.prompt('اكتب سبب عدم توافق المحتوى مع سياسات الموقع:');
    if (!message?.trim()) return;
    try { await invoke('warn_media', { media_id: id, message: message.trim() }); toast('تم إرسال إشعار إلى صاحب المحتوى.'); }
    catch (error) { toast(explain(error), true); }
  };
  const openPreview = (id) => {
    const row = state.rows.find((item) => item.id === id);
    const dialog = $('#media-preview-dialog');
    const video = $('#media-preview-video');
    if (!row?.preview_url || !dialog || !video) return;
    $('#media-preview-title').textContent = row.title || labels[state.kind];
    $('#media-preview-meta').textContent = `${row.publisher_name || 'عضو في المجتمع'} · ${date(row.created_at)}`;
    video.src = row.preview_url;
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
    void video.play().catch(() => {});
  };
  const openCategoryDialog = () => {
    const dialog = $('#media-category-dialog');
    const form = $('#media-category-form');
    $('#media-category-title').textContent = `إنشاء تصنيف لـ ${labels[state.kind]}`;
    $('#media-category-status').textContent = '';
    form.reset();
    if (dialog?.showModal) dialog.showModal(); else dialog?.setAttribute('open', '');
    form.querySelector('[name="name_ar"]')?.focus();
  };
  const closeCategoryDialog = () => { const dialog = $('#media-category-dialog'); dialog?.close?.(); dialog?.removeAttribute('open'); };
  const createCategory = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $('#media-category-save');
    const values = Object.fromEntries(new FormData(form).entries());
    button.disabled = true;
    $('#media-category-status').textContent = 'جارٍ إنشاء التصنيف…';
    try {
      const result = await invoke('create_category', {
        name_en: String(values.name_en || '').trim(),
        name_ar: String(values.name_ar || '').trim(),
        sort_order: (state.categories[state.kind] || []).length,
      });
      const createdId = String(result.category?.id || '');
      if (createdId) state.categoryId[state.kind] = createdId;
      closeCategoryDialog();
      toast(`تم إنشاء التصنيف في ${labels[state.kind]}.`);
      await load(1);
    } catch (error) {
      $('#media-category-status').textContent = explain(error);
    } finally {
      button.disabled = false;
    }
  };

  const bind = () => {
    document.querySelectorAll('[data-media-kind]').forEach((button) => button.addEventListener('click', () => selectKind(button.dataset.mediaKind)));
    document.querySelectorAll('[data-media-refresh]').forEach((button) => button.addEventListener('click', () => void load(state.page)));
    document.querySelectorAll('[data-media-category-create]').forEach((button) => button.addEventListener('click', () => { if (can('create')) openCategoryDialog(); }));
    $('#media-category-form')?.addEventListener('submit', (event) => void createCategory(event));
    document.querySelectorAll('[data-media-category-close]').forEach((button) => button.addEventListener('click', closeCategoryDialog));
    document.addEventListener('click', (event) => {
      const category = event.target.closest('[data-media-category]');
      if (category) { state.categoryId[state.kind] = category.dataset.mediaCategory || ''; renderCategories(); void load(1); return; }
      const categorySave = event.target.closest('[data-media-category-save]'); if (categorySave) { void setCategory(categorySave.dataset.mediaCategorySave, categorySave); return; }
      const preview = event.target.closest('[data-media-preview]'); if (preview) { openPreview(preview.dataset.mediaPreview); return; }
      const status = event.target.closest('[data-media-status]'); if (status) { void changeStatus(status.dataset.mediaStatus, status.dataset.status); return; }
      const deletion = event.target.closest('[data-media-delete]'); if (deletion) { void remove(deletion.dataset.mediaDelete); return; }
      const warning = event.target.closest('[data-media-warn]'); if (warning) void warn(warning.dataset.mediaWarn);
    });
    $('#media-preview-dialog')?.addEventListener('close', () => { const video = $('#media-preview-video'); if (video) { video.pause(); video.removeAttribute('src'); video.load(); } });
    $('[data-media-preview-close]')?.addEventListener('click', () => { const dialog = $('#media-preview-dialog'); dialog?.close?.(); dialog?.removeAttribute('open'); });
  };

  const start = async () => {
    try {
      state.client = await window.IQZodiacSupabase.ready;
      const { data, error } = await state.client.rpc('iqzodiac_my_admin_panel_access');
      if (error) throw error;
      state.access = data || {};
      const availableKinds = [];
      ['reel', 'video'].forEach((kind) => {
        const section = kind === 'reel' ? 'reels' : 'videos';
        const allowed = state.access.role === 'owner' || ['view', 'edit', 'create', 'moderate', 'reports'].some((permission) => state.access.sections?.[section]?.[permission]);
        if (!allowed) { $(`#${kind}-media-tab`)?.remove(); $(`#${kind}-content`)?.remove(); }
        else availableKinds.push(kind);
      });
      if (!availableKinds.length) {
        const moviesAllowed = state.access.role === 'owner' || ['view', 'edit', 'create', 'moderate', 'reports'].some((permission) => state.access.sections?.movies?.[permission]);
        if (!moviesAllowed) { $('#media-tab')?.remove(); $('#media-content')?.remove(); }
        return;
      }
      bind();
      selectKind(availableKinds.includes('reel') ? 'reel' : availableKinds[0]);
    } catch (error) { toast(explain(error), true); }
  };
  window.addEventListener('load', () => { if (window.IQZodiacSupabase?.ready) void start(); }, { once: true });
})();
