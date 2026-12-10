(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const state = { client: null, access: null, kind: 'reel', rows: [], page: 1, loading: false };
  const labels = { reel: 'Reels', video: 'Videos' };
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const date = (value) => value ? new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
  const toast = (message, error = false) => { const node = $('#admin-toast'); if (!node) return; node.textContent = message; node.dataset.error = error ? 'true' : 'false'; node.hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => { node.hidden = true; }, 4200); };
  const setStatus = (message, error = false) => { const node = $(`#${state.kind}-status`); if (node) { node.textContent = message; node.classList.toggle('is-error', error); } };
  const can = (permission) => state.access?.role === 'owner' || Boolean(state.access?.sections?.[state.kind === 'reel' ? 'reels' : 'videos']?.[permission]);
  const invoke = async (action, payload = {}) => { const { data, error } = await state.client.functions.invoke('admin-users', { body: { action, media_type: state.kind, ...payload } }); if (error) throw error; if (!data?.ok) throw new Error(data?.error || 'admin_request_failed'); return data; };
  const explain = (error) => ({ admin_scope_required: 'لا تملك صلاحية تنفيذ هذا الإجراء.', media_list_unavailable: 'تعذر تحميل المحتوى.', media_status_update_failed: 'تعذر تغيير حالة المحتوى.', media_delete_failed: 'تعذر حذف المحتوى.', warning_message_required: 'اكتب سبب المخالفة أولًا.' }[error?.message] || error?.message || 'تعذر تنفيذ العملية.');

  const render = () => {
    const body = $(`#${state.kind}-table-body`); if (!body) return;
    body.innerHTML = state.rows.map((row) => `<tr><td><div class="media-preview-cell">${row.preview_url ? `<button class="media-preview-trigger" type="button" data-media-preview="${escapeHTML(row.id)}" aria-label="تكبير ${labels[state.kind]}"><video src="${escapeHTML(row.preview_url)}" preload="metadata" muted playsinline></video><span>تكبير</span></button>` : '<span class="media-preview-empty">لا توجد معاينة</span>'}</div></td><td><strong>${escapeHTML(row.title || (state.kind === 'reel' ? 'Reel بدون وصف' : 'فيديو بدون عنوان'))}</strong><span class="user-muted">${escapeHTML(row.publisher_name || 'عضو في المجتمع')}</span>${row.publisher_handle ? `<span class="user-muted">@${escapeHTML(row.publisher_handle.replace(/^@/, ''))}</span>` : ''}</td><td><span class="media-status media-status-${escapeHTML(row.status)}">${row.status === 'pending' ? 'قيد المراجعة' : 'منشور'}</span><div class="user-muted">${escapeHTML(date(row.created_at))}</div></td><td><div class="admin-actions">${can('moderate') ? `<button class="admin-action" type="button" data-media-status="${escapeHTML(row.id)}" data-status="${row.status === 'pending' ? 'published' : 'pending'}">${row.status === 'pending' ? 'نشر' : 'جعل Pending'}</button><button class="admin-action admin-action-danger" type="button" data-media-delete="${escapeHTML(row.id)}">حذف</button>` : ''}${can('reports') ? `<button class="admin-action" type="button" data-media-warn="${escapeHTML(row.id)}">إرسال تنبيه</button>` : ''}</div></td></tr>`).join('');
    $(`#${state.kind}-empty`).hidden = state.rows.length !== 0;
    $(`#${state.kind}-count`).textContent = String(state.rows.length);
  };

  const load = async (page = 1) => {
    state.loading = true; setStatus(`جارٍ تحميل ${labels[state.kind]}…`);
    try { const data = await invoke('list_media', { page, per_page: 30 }); state.rows = data.items || []; state.page = data.page || page; render(); setStatus(`تم تحميل ${state.rows.length} من ${labels[state.kind]}.`); }
    catch (error) { setStatus(explain(error), true); toast(explain(error), true); }
    finally { state.loading = false; }
  };
  const changeStatus = async (id, status) => { try { await invoke('set_media_status', { media_id: id, status }); toast(status === 'pending' ? 'تم تحويل المحتوى إلى قيد المراجعة.' : 'تم نشر المحتوى.'); await load(state.page); } catch (error) { toast(explain(error), true); } };
  const remove = async (id) => { if (!window.confirm('هل تريد حذف هذا المحتوى نهائيًا؟')) return; try { await invoke('delete_media', { media_id: id }); toast('تم حذف المحتوى وطلب حذف ملفه من التخزين.'); await load(state.page); } catch (error) { toast(explain(error), true); } };
  const warn = async (id) => { const message = window.prompt('اكتب سبب عدم توافق المحتوى مع سياسات الموقع:'); if (!message?.trim()) return; try { await invoke('warn_media', { media_id: id, message: message.trim() }); toast('تم إرسال إشعار إلى صاحب المحتوى.'); } catch (error) { toast(explain(error), true); } };
  const openPreview = (id) => { const row = state.rows.find((item) => item.id === id); const dialog = $('#media-preview-dialog'); const video = $('#media-preview-video'); if (!row?.preview_url || !dialog || !video) return; $('#media-preview-title').textContent = row.title || labels[state.kind]; $('#media-preview-meta').textContent = `${row.publisher_name || 'عضو في المجتمع'} · ${date(row.created_at)}`; video.src = row.preview_url; if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', ''); void video.play().catch(() => {}); };

  const bind = () => {
    document.querySelectorAll('[data-media-kind]').forEach((button) => button.addEventListener('click', () => { state.kind = button.dataset.mediaKind; document.querySelectorAll('[data-media-kind]').forEach((item) => item.classList.toggle('is-active', item === button)); void load(1); }));
    document.querySelectorAll('[data-media-refresh]').forEach((button) => button.addEventListener('click', () => void load(state.page)));
    document.addEventListener('click', (event) => {
      const preview = event.target.closest('[data-media-preview]'); if (preview) { openPreview(preview.dataset.mediaPreview); return; }
      const status = event.target.closest('[data-media-status]'); if (status) { void changeStatus(status.dataset.mediaStatus, status.dataset.status); return; }
      const deletion = event.target.closest('[data-media-delete]'); if (deletion) { void remove(deletion.dataset.mediaDelete); return; }
      const warning = event.target.closest('[data-media-warn]'); if (warning) void warn(warning.dataset.mediaWarn);
    });
    $('#media-preview-dialog')?.addEventListener('close', () => { const video = $('#media-preview-video'); if (video) { video.pause(); video.removeAttribute('src'); video.load(); } });
    $('[data-media-preview-close]')?.addEventListener('click', () => { const dialog = $('#media-preview-dialog'); dialog?.close?.(); dialog?.removeAttribute('open'); });
  };
  const start = async () => {
    try { state.client = await window.IQZodiacSupabase.ready; const { data, error } = await state.client.rpc('iqzodiac_my_admin_panel_access'); if (error) throw error; state.access = data || {}; ['reel', 'video'].forEach((kind) => { const section = kind === 'reel' ? 'reels' : 'videos'; const allowed = state.access.role === 'owner' || state.access.sections?.[section]?.view || state.access.sections?.[section]?.edit || state.access.sections?.[section]?.create || state.access.sections?.[section]?.moderate || state.access.sections?.[section]?.reports; if (!allowed) { $(`#${kind}-tab`)?.remove(); $(`#${kind}-content`)?.remove(); } }); bind(); document.querySelector('[data-media-kind].is-active') ? void load(1) : null; }
    catch (error) { toast(explain(error), true); }
  };
  window.addEventListener('load', () => { if (window.IQZodiacSupabase?.ready) void start(); }, { once: true });
})();
