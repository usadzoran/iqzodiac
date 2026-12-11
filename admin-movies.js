(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const state = { client: null, access: null, rows: [], page: 1 };
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const toast = (message, error = false) => { const node = $('#admin-toast'); if (!node) return; node.textContent = message; node.dataset.error = String(error); node.hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => { node.hidden = true; }, 4200); };
  const invoke = async (action, payload = {}) => { const { data, error } = await state.client.functions.invoke('admin-users', { body: { action, ...payload } }); if (error) throw new Error(data?.error || error.message || 'admin_request_failed'); if (!data?.ok) throw new Error(data?.error || 'admin_request_failed'); return data; };
  const can = (permission) => state.access?.role === 'owner' || Boolean(state.access?.sections?.movies?.[permission]);
  const message = (error) => ({ admin_scope_required: 'لا تملك صلاحية تنفيذ هذا الإجراء.', movie_api_unavailable: 'تعذر جلب API.', movie_api_empty: 'لم يعثر API على أفلام قابلة للإضافة.', movie_import_failed: 'تعذر استيراد الأفلام.', movie_create_failed: 'تعذر حفظ الفيلم.', invalid_movie_api_url: 'استخدم رابط API يبدأ بـ HTTPS.', movie_embed_required: 'أدخل رابط iframe صالحًا.', movie_rights_required: 'أكد امتلاكك حق نشر هذا المحتوى.', invalid_movie_file: 'نوع الملف أو حجمه غير مسموح.' }[error?.message] || error?.message || 'تعذر تنفيذ العملية.');
  const formValues = () => { const form = $('#movie-form'); const data = Object.fromEntries(new FormData(form).entries()); data.genre = String(data.genre || '').split(',').map((x) => x.trim()).filter(Boolean); data.rights_confirmed = $('#movie-rights')?.checked === true; return data; };
  const render = () => {
    const body = $('#movie-table-body'); if (!body) return;
    body.innerHTML = state.rows.map((row) => `<tr><td>${row.image_url ? `<img class="movie-admin-poster" src="${esc(row.image_url)}" alt="" loading="lazy">` : '—'}</td><td><strong>${esc(row.title)}</strong><span class="user-muted">${esc(row.year || '—')} · ${esc(row.source_type)}</span><span class="user-muted">${esc((row.genre || []).join(', '))}</span></td><td><span class="media-status media-status-${esc(row.status)}">${row.status === 'published' ? 'منشور' : row.status === 'hidden' ? 'مخفي' : 'قيد المراجعة'}</span></td><td><div class="admin-actions">${can('moderate') ? `<button class="admin-action" type="button" data-movie-status="${esc(row.id)}" data-status="${row.status === 'published' ? 'hidden' : 'published'}">${row.status === 'published' ? 'إخفاء' : 'نشر'}</button><button class="admin-action admin-action-danger" type="button" data-movie-delete="${esc(row.id)}">حذف</button>` : ''}${row.video_url ? `<a class="admin-action" href="${esc(row.video_url)}" target="_blank" rel="noopener">الفيديو</a>` : ''}${row.embed_url ? `<a class="admin-action" href="${esc(row.embed_url)}" target="_blank" rel="noopener">iframe</a>` : ''}</div></td></tr>`).join('');
    $('#movie-count').textContent = String(state.rows.length); $('#movie-empty').hidden = state.rows.length > 0;
  };
  const load = async () => { $('#movie-status').textContent = 'جارٍ تحميل الأفلام…'; try { const data = await invoke('list_movies', { page: 1, per_page: 50 }); state.rows = data.items || []; render(); $('#movie-status').textContent = `تم تحميل ${state.rows.length} فيلم.`; } catch (error) { $('#movie-status').textContent = message(error); $('#movie-status').classList.add('is-error'); } };
  const submitMovie = async (event) => {
    event.preventDefault(); const button = $('#movie-save'); button.disabled = true; $('#movie-form-status').textContent = 'جارٍ الحفظ…';
    try {
      const values = formValues(); const file = $('#movie-file')?.files?.[0]; let payload = { ...values, source_type: values.source_type || 'iframe' };
      if (payload.source_type === 'upload') {
        if (!file) throw new Error('invalid_movie_file');
        if (!['video/mp4','video/webm','video/quicktime','video/x-matroska'].includes(file.type) || file.size < 1 || file.size > 2147483648) throw new Error('invalid_movie_file');
        const { data: userData } = await state.client.auth.getUser(); const userId = userData?.user?.id; if (!userId) throw new Error('unauthorized');
        const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(-100); const path = `${userId}/movies/${crypto.randomUUID()}-${safeName}`;
        $('#movie-form-status').textContent = 'جارٍ رفع الفيلم إلى التخزين…'; const upload = await state.client.storage.from('iqzodiac-movies').upload(path, file, { contentType: file.type, cacheControl: '3600', upsert: false }); if (upload.error) throw upload.error;
        payload.storage_path = path; payload.media_mime = file.type; payload.media_size_bytes = file.size; payload.rights_confirmed = true;
      }
      await invoke('create_movie', payload); $('#movie-form').reset(); $('#movie-iframe-preview').hidden = true; $('#movie-form-status').textContent = 'تمت إضافة الفيلم.'; toast('تمت إضافة الفيلم بنجاح.'); await load();
    } catch (error) { $('#movie-form-status').textContent = message(error); toast(message(error), true); } finally { button.disabled = false; }
  };
  const importApi = async () => { const input = $('#movie-api-url'); const button = $('#movie-api-import'); button.disabled = true; $('#movie-api-status').textContent = 'جارٍ استيراد القائمة…'; try { const data = await invoke('import_movies_api', { api_url: input.value.trim() }); $('#movie-api-status').textContent = `تم استيراد ${data.imported} فيلمًا.`; toast(`تم استيراد ${data.imported} فيلم.`); await load(); } catch (error) { $('#movie-api-status').textContent = message(error); toast(message(error), true); } finally { button.disabled = false; } };
  const bind = () => {
    $('[data-media-kind="movie"]')?.addEventListener('click', () => { document.querySelectorAll('[data-media-kind]').forEach((el) => { const active = el.dataset.mediaKind === 'movie'; el.classList.toggle('is-active', active); el.setAttribute('aria-pressed', String(active)); }); document.querySelectorAll('[data-media-panel]').forEach((el) => { el.hidden = el.dataset.mediaPanel !== 'movie'; }); void load(); });
    $('#movie-form')?.addEventListener('submit', (event) => void submitMovie(event)); $('#movie-api-import')?.addEventListener('click', () => void importApi()); $('#movie-refresh')?.addEventListener('click', () => void load());
    $('#movie-source')?.addEventListener('change', (event) => { const source = event.target.value; document.querySelectorAll('[data-movie-source]').forEach((el) => { el.hidden = el.dataset.movieSource !== source; }); });
    $('#movie-embed-url')?.addEventListener('input', (event) => { const frame = $('#movie-iframe-preview'); const url = event.target.value.trim(); if (url.startsWith('https://')) { frame.src = url; frame.hidden = false; } else frame.hidden = true; });
    document.addEventListener('click', async (event) => { const status = event.target.closest('[data-movie-status]'); const deletion = event.target.closest('[data-movie-delete]'); try { if (status) { await invoke('set_movie_status', { movie_id: status.dataset.movieStatus, status: status.dataset.status }); toast('تم تحديث حالة الفيلم.'); await load(); } if (deletion && window.confirm('حذف الفيلم نهائيًا؟')) { await invoke('delete_movie', { movie_id: deletion.dataset.movieDelete }); toast('تم حذف الفيلم.'); await load(); } } catch (error) { toast(message(error), true); } });
  };
  const start = async () => { try { state.client = await window.IQZodiacSupabase.ready; const { data, error } = await state.client.rpc('iqzodiac_my_admin_panel_access'); if (error) throw error; state.access = data || {}; const allowed = state.access.role === 'owner' || ['view','create','edit','moderate','reports'].some((key) => state.access.sections?.movies?.[key]); if (!allowed) { $('#movie-media-tab')?.remove(); $('#movie-content')?.remove(); return; } bind(); } catch (error) { toast(message(error), true); } };
  window.addEventListener('load', () => { if (window.IQZodiacSupabase?.ready) void start(); }, { once: true });
})();
