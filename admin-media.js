(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const MAX_BYTES = 50 * 1024 * 1024;
  const PAGE_SIZE = 20;
  const kinds = {
    reel: {
      plural: 'reels', bucket: 'iqzodiac-media', table: '#reels-table', status: '#reels-status', page: '#reels-page-number',
      search: '#reel-search', categoryFilter: '#reel-filter-category', categoryList: '#reel-category-list', categoryForm: '#reel-category-form',
      categorySelect: '#admin-reel-category', prev: '#reels-prev', next: '#reels-next',
    },
    video: {
      plural: 'videos', bucket: 'iqzodiac-video-library', table: '#videos-admin-table', status: '#videos-admin-status', page: '#videos-admin-page-number',
      search: '#video-search-admin', categoryFilter: '#video-filter-category-admin', categoryList: '#video-category-list', categoryForm: '#video-category-form',
      categorySelect: '#admin-video-category', prev: '#videos-admin-prev', next: '#videos-admin-next',
    },
  };
  const state = {
    client: null,
    categories: { reel: [], video: [] },
    items: { reel: [], video: [] },
    pages: { reel: 1, video: 1 },
    hasNext: { reel: false, video: false },
    filters: { reel: '', video: '' },
    busy: new Set(),
  };
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const categoryName = (category) => category?.name_ar || category?.name_en || 'دون تصنيف';
  const formatDate = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  };
  const formatSize = (bytes) => `${(Number(bytes || 0) / (1024 * 1024)).toFixed(1)} ميغابايت`;
  const mediaName = (kind, item) => item.title || (kind === 'reel' ? 'Reel دون وصف' : 'فيديو دون عنوان');
  const setStatus = (kind, message) => { $(kinds[kind].status).textContent = message || ''; };
  const api = async (payload) => {
    const result = await window.IQZodiacAdmin.api(payload);
    return result;
  };
  const setBusy = (key, busy) => {
    if (busy) state.busy.add(key); else state.busy.delete(key);
    document.querySelectorAll(`[data-busy-key="${CSS.escape(key)}"]`).forEach((button) => { button.disabled = busy; });
  };
  const activeCategories = (kind) => state.categories[kind].filter((category) => category.is_active);

  const renderCategoryControls = (kind) => {
    const config = kinds[kind];
    const filter = $(config.categoryFilter);
    const select = $(config.categorySelect);
    const active = activeCategories(kind);
    const selectedFilter = state.filters[kind];
    filter.innerHTML = `<option value="">كل التصنيفات</option>${active.map((item) => `<option value="${escapeHTML(item.id)}">${escapeHTML(categoryName(item))}</option>`).join('')}`;
    filter.value = selectedFilter;
    if (select) {
      const previous = select.value;
      select.innerHTML = `<option value="">دون تصنيف</option>${active.map((item) => `<option value="${escapeHTML(item.id)}">${escapeHTML(categoryName(item))}</option>`).join('')}`;
      if (active.some((item) => item.id === previous)) select.value = previous;
    }
  };

  const renderCategoryManager = (kind) => {
    const config = kinds[kind];
    const list = $(config.categoryList);
    if (!state.categories[kind].length) {
      list.innerHTML = '<p class="admin-empty">لا توجد تصنيفات بعد.</p>';
      return;
    }
    list.innerHTML = `<div class="admin-category-list">${state.categories[kind].map((category) => `<div class="admin-category-row" data-category-row="${escapeHTML(category.id)}">
      <label>العربية<input data-category-name="ar" value="${escapeHTML(category.name_ar)}" maxlength="80" /></label>
      <label>English<input data-category-name="en" value="${escapeHTML(category.name_en)}" maxlength="80" /></label>
      <label>الترتيب<input data-category-sort type="number" min="0" max="10000" value="${escapeHTML(category.sort_order)}" /></label>
      <span class="admin-category-state ${category.is_active ? 'is-active' : 'is-hidden'}">${category.is_active ? 'مفعّل' : 'مخفي'}</span>
      <div class="admin-actions"><button class="admin-action" type="button" data-category-action="save" data-kind="${kind}" data-id="${escapeHTML(category.id)}">حفظ</button><button class="admin-action" type="button" data-category-action="toggle" data-kind="${kind}" data-id="${escapeHTML(category.id)}">${category.is_active ? 'إخفاء' : 'تفعيل'}</button></div>
    </div>`).join('')}</div>`;
  };

  const filterItems = (kind) => {
    const config = kinds[kind];
    const query = $(config.search).value.trim().toLocaleLowerCase();
    const categoryId = state.filters[kind];
    return state.items[kind].filter((item) => {
      const categoryMatches = !categoryId || item.category_id === categoryId;
      const textMatches = !query || [item.title, item.description, item.publisher_name, item.publisher_handle, item.status]
        .some((value) => String(value || '').toLocaleLowerCase().includes(query));
      return categoryMatches && textMatches;
    });
  };

  const renderMedia = (kind) => {
    const config = kinds[kind];
    const container = $(config.table);
    const items = filterItems(kind);
    const categories = state.categories[kind];
    $(config.page).textContent = `الصفحة ${state.pages[kind]}`;
    $(config.prev).disabled = state.pages[kind] <= 1 || state.busy.has(`page-${kind}`);
    $(config.next).disabled = !state.hasNext[kind] || state.busy.has(`page-${kind}`);
    if (!items.length) {
      container.innerHTML = '<p class="admin-empty">لا يوجد محتوى مطابق في هذه الصفحة.</p>';
      return;
    }
    const body = items.map((item) => {
      const name = mediaName(kind, item);
      const categorySelect = `<select data-media-category="${escapeHTML(item.id)}" data-kind="${kind}" aria-label="تصنيف ${escapeHTML(name)}"><option value="">دون تصنيف</option>${categories.map((category) => `<option value="${escapeHTML(category.id)}" ${category.id === item.category_id ? 'selected' : ''}>${escapeHTML(categoryName(category))}${category.is_active ? '' : ' · مخفي'}</option>`).join('')}</select>`;
      const preview = item.preview_url
        ? `<video class="admin-media-preview" src="${escapeHTML(item.preview_url)}" controls playsinline preload="metadata" aria-label="معاينة ${escapeHTML(name)}" referrerpolicy="no-referrer"></video>`
        : '<span class="admin-media-preview-unavailable">المعاينة غير متاحة</span>';
      const handle = item.publisher_handle ? `<small dir="ltr">${escapeHTML(item.publisher_handle)}</small>` : '';
      return `<tr data-media-row="${escapeHTML(item.id)}"><td>${preview}</td><td class="admin-media-name"><strong>${escapeHTML(name)}</strong><span class="muted">${escapeHTML(formatSize(item.media_size_bytes))}${item.duration_seconds ? ` · ${Math.round(item.duration_seconds)} ث` : ''}</span><span class="muted">${escapeHTML(item.status || 'منشور')}</span></td><td class="admin-media-publisher"><strong>${escapeHTML(item.publisher_name || 'عضو في المجتمع')}</strong>${handle}</td><td>${escapeHTML(formatDate(item.created_at))}</td><td>${categorySelect}</td><td><div class="admin-actions"><button class="admin-action" type="button" data-media-action="warn" data-kind="${kind}" data-id="${escapeHTML(item.id)}">إنذار</button><button class="admin-action admin-button-danger" type="button" data-media-action="delete" data-kind="${kind}" data-id="${escapeHTML(item.id)}">حذف</button></div></td></tr>`;
    }).join('');
    container.innerHTML = `<div class="admin-table-wrap admin-media-table"><table class="admin-table"><thead><tr><th>المعاينة</th><th>المحتوى</th><th>الناشر</th><th>التاريخ</th><th>التصنيف</th><th>الإجراءات</th></tr></thead><tbody>${body}</tbody></table></div>`;
  };

  const loadCategories = async (kind) => {
    const data = await api({ action: 'list_categories', media_type: kind });
    state.categories[kind] = data.categories || [];
    renderCategoryControls(kind);
    renderCategoryManager(kind);
    renderMedia(kind);
  };

  const loadMedia = async (kind, { reset = false } = {}) => {
    const config = kinds[kind];
    if (reset) state.pages[kind] = 1;
    setStatus(kind, 'جارٍ تحميل المحتوى…');
    setBusy(`page-${kind}`, true);
    try {
      const data = await api({ action: 'list_media', media_type: kind, page: state.pages[kind], per_page: PAGE_SIZE, category_id: state.filters[kind] || null });
      state.items[kind] = data.items || [];
      state.hasNext[kind] = Boolean(data.has_next);
      setStatus(kind, `عدد العناصر في الصفحة: ${state.items[kind].length}`);
      renderMedia(kind);
    } catch (error) {
      setStatus(kind, error.message || 'تعذر تحميل المحتوى.');
      $(config.table).innerHTML = '';
    } finally {
      setBusy(`page-${kind}`, false);
      renderMedia(kind);
    }
  };

  const reloadKind = async (kind) => {
    await Promise.all([loadCategories(kind), loadMedia(kind, { reset: true })]);
  };

  const showWarningDialog = (kind, item) => {
    $('#warning-media-type').value = kind;
    $('#warning-media-id').value = item.id;
    $('#warning-target-label').textContent = `الناشر: ${item.publisher_name || 'عضو في المجتمع'} — ${mediaName(kind, item)}`;
    $('#warning-message').value = '';
    $('#warning-status').textContent = '';
    $('#media-warning-dialog').showModal();
  };

  const handleMediaAction = async (event) => {
    const button = event.target.closest('[data-media-action]');
    if (!button) return;
    const kind = button.dataset.kind;
    const item = state.items[kind]?.find((row) => row.id === button.dataset.id);
    if (!item) return;
    const name = mediaName(kind, item);
    if (button.dataset.mediaAction === 'warn') {
      showWarningDialog(kind, item);
      return;
    }
    if (button.dataset.mediaAction !== 'delete') return;
    const confirmed = window.confirm(`حذف ${kind === 'reel' ? 'الـ Reel' : 'الفيديو'} «${name}» نهائيًا؟ سيُحذف سجل المحتوى والملف من المخزن الخاص.`);
    if (!confirmed) return;
    button.disabled = true;
    try {
      const result = await api({ action: 'delete_media', media_type: kind, media_id: item.id });
      window.IQZodiacAdmin.notify(result.storage_cleanup_pending ? 'حُذف سجل المحتوى، وتعذّر حذف ملف التخزين تلقائيًا.' : 'تم حذف المحتوى والملف.');
      await loadMedia(kind);
    } catch (error) {
      window.IQZodiacAdmin.notify(error.message || 'تعذر حذف المحتوى.');
    } finally { button.disabled = false; }
  };

  const updateCategory = async (kind, row, activeOverride = null) => {
    const category = state.categories[kind].find((item) => item.id === row.dataset.categoryRow);
    if (!category) return;
    const nameAr = row.querySelector('[data-category-name="ar"]').value.trim();
    const nameEn = row.querySelector('[data-category-name="en"]').value.trim();
    const orderValue = Number(row.querySelector('[data-category-sort]').value);
    const isActive = activeOverride === null ? category.is_active : activeOverride;
    const data = await api({
      action: 'update_category', media_type: kind, category_id: category.id,
      name_ar: nameAr, name_en: nameEn, sort_order: Number.isFinite(orderValue) ? orderValue : 500, is_active: isActive,
    });
    void data;
    await loadCategories(kind);
    await loadMedia(kind);
    window.IQZodiacAdmin.notify('تم حفظ التصنيف.');
  };

  const handleCategoryAction = async (event) => {
    const button = event.target.closest('[data-category-action]');
    if (!button) return;
    const kind = button.dataset.kind;
    const row = button.closest('[data-category-row]');
    if (!row) return;
    button.disabled = true;
    try {
      const category = state.categories[kind].find((item) => item.id === row.dataset.categoryRow);
      if (button.dataset.categoryAction === 'toggle') await updateCategory(kind, row, !category?.is_active);
      else await updateCategory(kind, row);
    } catch (error) { window.IQZodiacAdmin.notify(error.message || 'تعذر حفظ التصنيف.'); }
    finally { button.disabled = false; }
  };

  const loadVideoDuration = (file) => new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const cleanup = () => { URL.revokeObjectURL(url); video.removeAttribute('src'); video.load(); };
    const timer = window.setTimeout(() => { cleanup(); reject(new Error('تعذر قراءة مدة الفيديو.')); }, 15000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => { window.clearTimeout(timer); const duration = video.duration; cleanup(); if (!Number.isFinite(duration) || duration <= 0) reject(new Error('تعذر قراءة مدة الفيديو.')); else resolve(duration); };
    video.onerror = () => { window.clearTimeout(timer); cleanup(); reject(new Error('تعذر قراءة مدة الفيديو.')); };
    video.src = url;
  });

  const validateFile = (file, kind) => {
    if (!file) throw new Error('اختر ملف فيديو أولًا.');
    const accepted = kind === 'reel' ? ['video/mp4', 'video/webm', 'video/quicktime'] : ['video/mp4', 'video/webm'];
    if (!accepted.includes(file.type)) throw new Error(kind === 'reel' ? 'اختر MP4 أو WebM أو MOV.' : 'اختر ملف MP4 أو WebM.');
    if (file.size < 1 || file.size > MAX_BYTES) throw new Error('يجب ألا يتجاوز حجم الملف 50 ميغابايت.');
  };

  const uploadAdminMedia = async (kind, event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type="submit"]');
    const statusSelector = kind === 'reel' ? '#reel-add-status' : '#video-add-status';
    const fileInput = kind === 'reel' ? $('#admin-reel-file') : $('#admin-video-file');
    const file = fileInput.files?.[0];
    let storagePath = '';
    submit.disabled = true;
    try {
      validateFile(file, kind);
      let duration = null;
      if (kind === 'reel') {
        duration = await loadVideoDuration(file);
        if (duration > 360) throw new Error('مدة Reel يجب ألا تتجاوز 6 دقائق.');
      }
      const { data: authData, error: authError } = await state.client.auth.getUser();
      if (authError || !authData.user?.id) throw new Error('انتهت جلسة الإدارة. سجّل الدخول مجددًا.');
      const userId = authData.user.id;
      const extension = file.type === 'video/webm' ? 'webm' : file.type === 'video/quicktime' ? 'mov' : 'mp4';
      const folder = kind === 'reel' ? 'reels' : 'uploads';
      storagePath = `${userId}/${folder}/${crypto.randomUUID()}.${extension}`;
      $(statusSelector).textContent = 'جارٍ رفع الملف إلى المخزن الخاص…';
      const { error: uploadError } = await state.client.storage.from(kinds[kind].bucket).upload(storagePath, file, {
        contentType: file.type, cacheControl: '3600', upsert: false,
      });
      if (uploadError) throw new Error('تعذر رفع الملف؛ تحقق من حجمه والاتصال.');
      const payload = {
        action: 'add_media', media_type: kind, storage_path: storagePath,
        media_mime: file.type, media_size_bytes: file.size,
        category_id: $(kinds[kind].categorySelect).value || null,
      };
      if (kind === 'reel') {
        payload.caption = $('#admin-reel-caption').value.trim();
        payload.duration_seconds = duration;
      } else {
        payload.title = $('#admin-video-title').value.trim();
        payload.description = $('#admin-video-description').value.trim();
        payload.rights_confirmed = $('#admin-video-rights').checked;
      }
      $(statusSelector).textContent = 'جارٍ حفظ بيانات المحتوى…';
      await api(payload);
      storagePath = '';
      form.reset();
      $(statusSelector).textContent = '';
      document.getElementById(kind === 'reel' ? 'reel-add-dialog' : 'video-add-dialog').close();
      window.IQZodiacAdmin.notify(kind === 'reel' ? 'تمت إضافة Reel.' : 'تمت إضافة الفيديو.');
      state.pages[kind] = 1;
      await loadMedia(kind, { reset: true });
    } catch (error) {
      if (storagePath) {
        try { await state.client.storage.from(kinds[kind].bucket).remove([storagePath]); }
        catch (cleanupError) { console.warn('Admin media upload cleanup failed.', cleanupError?.message || cleanupError); }
      }
      $(statusSelector).textContent = error.message || 'تعذرت إضافة المحتوى.';
    } finally { submit.disabled = false; }
  };

  const bindCategoryForm = (kind) => {
    const form = $(kinds[kind].categoryForm);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const submit = form.querySelector('[type="submit"]');
      const values = Object.fromEntries(new FormData(form).entries());
      submit.disabled = true;
      try {
        await api({ action: 'create_category', media_type: kind, name_ar: values.name_ar, name_en: values.name_en, sort_order: Number(values.sort_order) });
        form.reset();
        form.elements.namedItem('sort_order').value = '500';
        await loadCategories(kind);
        window.IQZodiacAdmin.notify('تمت إضافة التصنيف.');
      } catch (error) { window.IQZodiacAdmin.notify(error.message || 'تعذر إضافة التصنيف.'); }
      finally { submit.disabled = false; }
    });
    $(kinds[kind].categoryList).addEventListener('click', (event) => { void handleCategoryAction(event); });
  };

  const bind = () => {
    $('#refresh-reels').addEventListener('click', () => { void reloadKind('reel'); });
    $('#refresh-videos-admin').addEventListener('click', () => { void reloadKind('video'); });
    $('#add-reel-open').addEventListener('click', () => { $('#reel-add-form').reset(); $('#reel-add-status').textContent = ''; $('#reel-add-dialog').showModal(); });
    $('#add-video-open').addEventListener('click', () => { $('#video-add-form').reset(); $('#video-add-status').textContent = ''; $('#video-add-dialog').showModal(); });
    $('#reels-table').addEventListener('click', (event) => { void handleMediaAction(event); });
    $('#videos-admin-table').addEventListener('click', (event) => { void handleMediaAction(event); });
    document.querySelectorAll('#reel-add-dialog [data-close-dialog], #video-add-dialog [data-close-dialog], #media-warning-dialog [data-close-dialog]').forEach((button) => button.addEventListener('click', () => document.getElementById(button.dataset.closeDialog)?.close()));
    $('#reel-add-form').addEventListener('submit', (event) => { void uploadAdminMedia('reel', event); });
    $('#video-add-form').addEventListener('submit', (event) => { void uploadAdminMedia('video', event); });
    $('#media-warning-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector('[type="submit"]');
      const kind = $('#warning-media-type').value;
      submit.disabled = true;
      $('#warning-status').textContent = 'جارٍ حفظ وإرسال الإنذار…';
      try {
        await api({ action: 'warn_media', media_type: kind, media_id: $('#warning-media-id').value, message: $('#warning-message').value.trim() });
        $('#media-warning-dialog').close();
        window.IQZodiacAdmin.notify('تم إرسال الإنذار إلى صندوق إشعارات الناشر.');
      } catch (error) { $('#warning-status').textContent = error.message || 'تعذر إرسال الإنذار.'; }
      finally { submit.disabled = false; }
    });
    for (const kind of ['reel', 'video']) {
      const config = kinds[kind];
      bindCategoryForm(kind);
      $(config.search).addEventListener('input', () => renderMedia(kind));
      $(config.categoryFilter).addEventListener('change', async (event) => {
        state.filters[kind] = event.currentTarget.value;
        state.pages[kind] = 1;
        await loadMedia(kind, { reset: true });
      });
      $(config.table).addEventListener('change', async (event) => {
        const select = event.target.closest('[data-media-category]');
        if (!select) return;
        select.disabled = true;
        try {
          await api({ action: 'set_category', media_type: kind, media_id: select.dataset.mediaCategory, category_id: select.value || null });
          window.IQZodiacAdmin.notify('تم تحديث تصنيف المحتوى.');
          await loadMedia(kind);
        } catch (error) { window.IQZodiacAdmin.notify(error.message || 'تعذر تحديث التصنيف.'); }
        finally { select.disabled = false; }
      });
      $(config.prev).addEventListener('click', async () => {
        if (state.pages[kind] <= 1) return;
        state.pages[kind] -= 1;
        await loadMedia(kind);
      });
      $(config.next).addEventListener('click', async () => {
        if (!state.hasNext[kind]) return;
        state.pages[kind] += 1;
        await loadMedia(kind);
      });
    }
  };

  const init = async () => {
    const admin = window.IQZodiacAdmin;
    if (!admin || !(await admin.ready)) return;
    try {
      state.client = admin.client;
      bind();
      await Promise.all([reloadKind('reel'), reloadKind('video')]);
    } catch (error) {
      setStatus('reel', error.message || 'تعذر تهيئة إدارة Reels.');
      setStatus('video', error.message || 'تعذر تهيئة إدارة Videos.');
    }
  };

  void init();
})();
