(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const state = { client: null, users: [], filtered: [], page: 1, perPage: 50, hasNext: false, selectedSuggestion: -1, loading: false, access: null };
  const errorMessages = {
    unauthorized: 'انتهت الجلسة أو لم يتم تسجيل الدخول.',
    owner_required: 'هذه الصفحة متاحة لمالك الموقع فقط.',
    user_list_unavailable: 'تعذر تحميل قائمة المستخدمين.',
    profile_list_unavailable: 'تعذر تحميل بيانات الملفات الشخصية.',
    invite_failed: 'تعذر إرسال دعوة المستخدم.',
    invalid_profile_fields: 'تحقق من الاسم واسم المستخدم واللغة والعمر.',
    owner_account_protected: 'لا يمكن تعديل أو حذف حساب المالك.',
    email_confirmation_mismatch: 'يجب كتابة بريد المستخدم نفسه لتأكيد الحذف.',
    account_delete_failed: 'تعذر حذف الحساب.',
    profile_update_failed: 'تعذر تحديث الملف الشخصي.',
    email_update_failed: 'تعذر تحديث البريد الإلكتروني.',
  };

  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const shortId = (value) => value ? `${String(value).slice(0, 8)}…` : '—';
  const date = (value) => value ? new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
  const profile = (user) => user?.profile || {};
  const displayName = (user) => profile(user).display_name || [profile(user).first_name, profile(user).last_name].filter(Boolean).join(' ') || user.email || 'مستخدم بلا اسم';
  const handle = (user) => String(profile(user).handle || '').replace(/^@/, '');
  const explainError = (error) => errorMessages[error?.message] || error?.message || 'حدث خطأ غير متوقع.';

  const toast = (message, isError = false) => {
    const node = $('#admin-toast');
    if (!node) return;
    node.textContent = message;
    node.dataset.error = isError ? 'true' : 'false';
    node.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { node.hidden = true; }, 3600);
  };

  const showError = (message) => {
    $('#admin-loading').hidden = true;
    $('#admin-login-card').hidden = true;
    $('#admin-content').hidden = true;
    $('#admin-section-directory').hidden = true;
    $('#refresh-users').hidden = true;
    $('#admin-logout').hidden = true;
    document.querySelector('.admin-main-tabs')?.classList.add('is-auth-unverified');
    const box = $('#admin-error');
    box.textContent = message;
    box.hidden = false;
  };

  const showLogin = () => {
    $('#admin-loading').hidden = true;
    $('#admin-error').hidden = true;
    $('#admin-section-directory').hidden = true;
    $('#admin-content').hidden = true;
    $('#refresh-users').hidden = true;
    $('#admin-logout').hidden = true;
    document.querySelector('.admin-main-tabs')?.classList.add('is-auth-unverified');
    $('#admin-login-card').hidden = false;
  };

  const invoke = async (action, payload = {}) => {
    const { data, error } = await state.client.functions.invoke('admin-users', { body: { action, ...payload } });
    if (error) {
      let message = error.message;
      try { const body = await error.context?.json?.(); message = body?.error || message; } catch (_) {}
      throw new Error(message || 'admin_request_failed');
    }
    if (!data?.ok) throw new Error(data?.error || 'admin_request_failed');
    return data;
  };

  const renderStats = () => {
    $('#users-count').textContent = String(state.filtered.length);
    $('#confirmed-count').textContent = String(state.filtered.filter((user) => user.email_confirmed_at || user.phone_confirmed_at).length);
    $('#banned-count').textContent = String(state.filtered.filter((user) => user.banned_until && new Date(user.banned_until) > new Date()).length);
  };

  const matches = (user, query) => {
    if (!query) return true;
    const p = profile(user);
    return [user.email, user.auth_phone, p.display_name, p.handle, p.first_name, p.last_name, p.phone, p.city, p.country]
      .some((value) => String(value || '').toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  };

  const renderSuggestions = () => {
    const box = $('#user-suggestions');
    const query = $('#user-search').value.trim();
    if (!query) { box.hidden = true; box.innerHTML = ''; return; }
    const suggestions = state.users.filter((user) => matches(user, query)).slice(0, 8);
    if (!suggestions.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.innerHTML = suggestions.map((user, index) => `<button type="button" class="user-suggestion${index === state.selectedSuggestion ? ' is-selected' : ''}" role="option" data-suggestion-id="${escapeHTML(user.id)}"><span><strong>${escapeHTML(displayName(user))}</strong><small>${escapeHTML(user.email || handle(user) || shortId(user.id))}</small></span><small>${escapeHTML(handle(user) ? `@${handle(user)}` : shortId(user.id))}</small></button>`).join('');
    box.hidden = false;
  };

  const renderTable = () => {
    const body = $('#users-table-body');
    const empty = $('#users-empty');
    const rows = state.filtered;
    body.innerHTML = rows.map((user) => {
      const p = profile(user);
      const banned = user.banned_until && new Date(user.banned_until) > new Date();
      const confirmed = user.email_confirmed_at || user.phone_confirmed_at;
      const location = [p.city, p.country].filter(Boolean).join('، ') || '—';
      return `<tr data-user-id="${escapeHTML(user.id)}">
        <td><div class="user-primary"><strong>${escapeHTML(displayName(user))}</strong><span>${escapeHTML(p.handle || 'اسم مستخدم غير محدد')}</span><span class="user-id">${escapeHTML(shortId(user.id))}</span></div></td>
        <td><div>${escapeHTML(user.email || '—')}</div><div class="user-muted">هاتف: ${escapeHTML(user.auth_phone || p.phone || '—')}</div><div class="user-muted">لغة: ${escapeHTML(p.preferred_language || '—')} · عمر: ${escapeHTML(p.age || '—')}</div></td>
        <td><div>${escapeHTML(location)}</div><div class="user-muted">ميلاد: ${escapeHTML([p.birth_city, p.birth_country].filter(Boolean).join('، ') || '—')}</div><div class="user-muted">إقامة: ${escapeHTML([p.residence_city, p.residence_country].filter(Boolean).join('، ') || '—')}</div></td>
        <td><span class="user-status${banned ? ' is-banned' : ''}">${banned ? 'موقوف' : 'نشط'}</span><div class="user-muted">${confirmed ? 'بيانات مؤكدة' : 'غير مؤكد'}</div><div class="user-muted">آخر دخول: ${escapeHTML(date(user.last_sign_in_at))}</div></td>
        <td>${escapeHTML(date(user.created_at))}<div class="user-muted">تحديث: ${escapeHTML(date(p.updated_at))}</div></td>
        <td><div class="admin-actions"><button class="admin-action" type="button" data-action="edit" data-id="${escapeHTML(user.id)}">تعديل</button><button class="admin-action" type="button" data-action="ban" data-id="${escapeHTML(user.id)}" data-banned="${banned ? 'true' : 'false'}">${banned ? 'إلغاء الإيقاف' : 'إيقاف'}</button><button class="admin-action admin-action-danger" type="button" data-action="delete" data-id="${escapeHTML(user.id)}">حذف</button></div></td>
      </tr>`;
    }).join('');
    empty.hidden = rows.length !== 0;
    $('#users-page-number').textContent = `الصفحة ${state.page}`;
    $('#users-prev').disabled = state.page <= 1 || state.loading;
    $('#users-next').disabled = !state.hasNext || state.loading;
    renderStats();
  };

  const applySearch = () => {
    state.selectedSuggestion = -1;
    const query = $('#user-search').value.trim();
    state.filtered = state.users.filter((user) => matches(user, query));
    $('#users-status').textContent = query ? `${state.filtered.length} نتيجة للبحث عن «${query}»` : `${state.filtered.length} مستخدم في الصفحة الحالية`;
    renderSuggestions();
    renderTable();
  };

  const loadUsers = async (page = 1) => {
    state.loading = true;
    $('#users-status').textContent = 'جارٍ تحميل المستخدمين…';
    renderTable();
    try {
      const result = await invoke('list', { page, per_page: state.perPage });
      state.page = result.page || page;
      state.users = Array.isArray(result.users) ? result.users : [];
      state.hasNext = Boolean(result.has_next);
      applySearch();
    } catch (error) {
      showError(explainError(error));
      toast(explainError(error), true);
    } finally {
      state.loading = false;
      renderTable();
    }
  };

  const openDialog = (id) => { const dialog = document.getElementById(id); if (dialog?.showModal) dialog.showModal(); else dialog?.setAttribute('open', ''); };
  const closeDialog = (id) => { const dialog = document.getElementById(id); dialog?.close?.(); dialog?.removeAttribute('open'); };
  const setValue = (id, value) => { const node = $(`#${id}`); if (node) node.value = value ?? ''; };

  const detailValue = (value) => {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
    if (Array.isArray(value)) return value.length ? value.map(detailValue).join('، ') : '—';
    if (typeof value === 'object') return Object.entries(value).map(([key, item]) => `${key}: ${detailValue(item)}`).join(' · ');
    return String(value);
  };
  const detailCell = (value, className = '') => `<span class="user-detail-value ${className}">${escapeHTML(detailValue(value))}</span>`;
  const detailTable = (rows, columns, empty = 'لا توجد بيانات.') => {
    if (!Array.isArray(rows) || !rows.length) return `<p class="user-detail-empty">${empty}</p>`;
    return `<div class="user-detail-table-wrap"><table class="user-detail-table"><thead><tr>${columns.map(([, label]) => `<th>${escapeHTML(label)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${columns.map(([key]) => `<td>${key.endsWith('_url') && row[key] ? `<a class="user-detail-link" href="${escapeHTML(row[key])}" target="_blank" rel="noopener">فتح الوسيط</a>` : detailCell(row[key])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  };
  const renderDetailSection = (title, content, count = null) => `<section class="user-detail-section"><div class="user-detail-section-heading"><h3>${escapeHTML(title)}</h3>${count === null ? '' : `<span>${escapeHTML(detailValue(count))}</span>`}</div>${content}</section>`;
  const renderUserDetails = (data) => {
    const account = data.account || {}; const p = data.profile || {}; const discovery = data.discovery || {}; const counts = data.counts || {};
    const info = [['email','البريد الإلكتروني'],['phone','الهاتف'],['id','المعرّف'],['created_at','تاريخ الإنشاء'],['last_sign_in_at','آخر دخول'],['email_confirmed_at','تأكيد البريد'],['phone_confirmed_at','تأكيد الهاتف'],['banned_until','الإيقاف حتى']];
    const profileInfo = Object.entries(p).filter(([key]) => key !== 'privacy').map(([key, value]) => [key, detailValue(value)]);
    const discoveryInfo = Object.entries(discovery).map(([key, value]) => [key, detailValue(value)]);
    const countCards = Object.entries(counts).map(([key, value]) => `<div class="user-detail-count"><span>${escapeHTML(key)}</span><strong>${escapeHTML(detailValue(value))}</strong></div>`).join('');
    const mediaColumns = [['media_type','النوع'],['mime_type','الصيغة'],['gallery_section','القسم'],['description','الوصف'],['size_bytes','الحجم'],['created_at','التاريخ'],['media_url','الملف'],['preview_url','المعاينة']];
    const postColumns = [['body','النص'],['media_type','نوع الوسيط'],['created_at','التاريخ'],['media_url','الوسيط']];
    const commentColumns = [['body','التعليق'],['post_id','المنشور'],['is_pinned','مثبت'],['created_at','التاريخ'],['media_url','الوسيط']];
    const reelColumns = [['caption','الوصف'],['duration_seconds','المدة'],['status','الحالة'],['created_at','التاريخ'],['media_url','الفيديو']];
    const reelCommentColumns = [['body','التعليق'],['reel_id','Reel'],['is_pinned','مثبت'],['created_at','التاريخ'],['media_url','الوسيط']];
    const videoColumns = [['title','العنوان'],['description','الوصف'],['status','الحالة'],['media_mime','الصيغة'],['created_at','التاريخ'],['media_url','الفيديو']];
    const formatRows = (rows) => (rows || []).map((row) => ({ ...row, created_at: row.created_at ? date(row.created_at) : row.created_at, updated_at: row.updated_at ? date(row.updated_at) : row.updated_at }));
    $('#user-details-body').innerHTML = [
      renderDetailSection('معلومات الحساب', `<div class="user-detail-kv">${info.map(([key, label]) => `<div><span>${escapeHTML(label)}</span>${detailCell(account[key])}</div>`).join('')}</div>`),
      renderDetailSection('الملف الشخصي', `<div class="user-detail-kv">${profileInfo.map(([key, value]) => `<div><span>${escapeHTML(key)}</span>${detailCell(value)}</div>`).join('') || '<p class="user-detail-empty">لا توجد بيانات ملف شخصي.</p>'}`),
      renderDetailSection('الاكتشاف والبرج والاهتمامات', `<div class="user-detail-kv">${discoveryInfo.map(([key, value]) => `<div><span>${escapeHTML(key)}</span>${detailCell(value)}</div>`).join('') || '<p class="user-detail-empty">لا توجد بيانات اكتشاف.</p>'}`),
      renderDetailSection('الإحصاءات والعلاقات', `<div class="user-detail-counts">${countCards || '<p class="user-detail-empty">لا توجد إحصاءات.</p>'}</div>`),
      renderDetailSection('الصور والوسائط الشخصية', detailTable(formatRows(data.profile_media), mediaColumns, 'لا توجد صور أو وسائط.'), counts.profile_media),
      renderDetailSection('المنشورات', detailTable(formatRows(data.posts), postColumns), counts.posts),
      renderDetailSection('التعليقات', detailTable(formatRows(data.comments), commentColumns), counts.comments),
      renderDetailSection('Reels', detailTable(formatRows(data.reels), reelColumns), counts.reels),
      renderDetailSection('تعليقات Reels', detailTable(formatRows(data.reel_comments), reelCommentColumns), counts.reel_comments),
      renderDetailSection('الفيديوهات', data.videos_available === false ? '<p class="user-detail-empty">بيانات الفيديوهات غير متاحة حاليًا.</p>' : detailTable(formatRows(data.videos), videoColumns), counts.videos),
      `<p class="user-detail-note">تُعرض الوسائط عبر روابط مؤقتة صالحة ${escapeHTML(data.media_link_ttl_seconds || 900)} ثانية. ${data.truncated && Object.values(data.truncated).some(Boolean) ? 'بعض القوائم مختصرة إلى آخر 50 عنصرًا.' : ''}</p>`,
    ].join('');
  };

  const openEdit = async (user) => {
    const p = profile(user);
    setValue('edit-user-id', user.id); setValue('edit-email', user.email); setValue('edit-display-name', p.display_name); setValue('edit-handle', handle(user));
    setValue('edit-first-name', p.first_name); setValue('edit-last-name', p.last_name); setValue('edit-age', p.age); setValue('edit-phone', p.phone || user.auth_phone);
    setValue('edit-language', p.preferred_language || 'ar'); setValue('edit-country', p.country); setValue('edit-city', p.city); setValue('edit-birth-country', p.birth_country); setValue('edit-birth-city', p.birth_city); setValue('edit-residence-country', p.residence_country); setValue('edit-residence-city', p.residence_city);
    $('#edit-status').textContent = 'جارٍ تحميل كل بيانات المستخدم…';
    $('#user-details-body').innerHTML = '<div class="user-detail-loading">جارٍ تحميل المعلومات والمنشورات والوسائط…</div>';
    openDialog('user-edit-dialog');
    try {
      const result = await invoke('user_details', { user_id: user.id });
      renderUserDetails(result);
      $('#edit-status').textContent = `تم تحميل تفاصيل الحساب ${shortId(user.id)} ويمكن تعديل الحقول الأساسية أدناه.`;
    } catch (error) {
      $('#user-details-body').innerHTML = `<div class="user-detail-error">تعذر تحميل تفاصيل المستخدم: ${escapeHTML(explainError(error))}</div>`;
      $('#edit-status').textContent = 'يمكنك تعديل الحقول الأساسية، لكن تفاصيل المحتوى لم تُحمّل.';
    }
  };

  const saveEdit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');
    const payload = Object.fromEntries(new FormData(form).entries());
    button.disabled = true; $('#edit-status').textContent = 'جارٍ حفظ التعديلات…';
    try {
      await invoke('update', { user_id: payload.edit_user_id || $('#edit-user-id').value, email: payload.email, profile: { ...payload, age: payload.age || null } });
      closeDialog('user-edit-dialog'); toast('تم تحديث بيانات المستخدم.'); await loadUsers(state.page);
    } catch (error) { $('#edit-status').textContent = explainError(error); }
    finally { button.disabled = false; }
  };

  const inviteUser = async (event) => {
    event.preventDefault();
    const form = event.currentTarget; const button = form.querySelector('[type="submit"]');
    const values = Object.fromEntries(new FormData(form).entries());
    button.disabled = true; $('#invite-status').textContent = 'جارٍ إرسال الدعوة…';
    try { await invoke('invite', values); closeDialog('user-invite-dialog'); form.reset(); toast('تم إرسال دعوة المستخدم.'); await loadUsers(state.page); }
    catch (error) { $('#invite-status').textContent = explainError(error); }
    finally { button.disabled = false; }
  };

  const deleteUser = async (user) => {
    const email = String(user.email || '').toLowerCase();
    const confirmation = window.prompt(`للحذف النهائي اكتب بريد المستخدم حرفيًا:\n${email}`);
    if (confirmation === null) return;
    if (confirmation.trim().toLowerCase() !== email) { toast('لم يتطابق البريد الإلكتروني؛ لم يتم الحذف.', true); return; }
    try { await invoke('delete', { user_id: user.id, confirm_email: confirmation.trim() }); toast('تم حذف الحساب.'); await loadUsers(state.page); }
    catch (error) { toast(explainError(error), true); }
  };

  const toggleBan = async (user, button) => {
    const banned = button.dataset.banned !== 'true';
    if (!window.confirm(banned ? 'هل تريد إيقاف هذا الحساب؟' : 'هل تريد إعادة تفعيل هذا الحساب؟')) return;
    button.disabled = true;
    try { await invoke('set_ban', { user_id: user.id, banned }); toast(banned ? 'تم إيقاف الحساب.' : 'تمت إعادة تفعيل الحساب.'); await loadUsers(state.page); }
    catch (error) { toast(explainError(error), true); button.disabled = false; }
  };

  const bind = () => {
    $('#admin-logout').addEventListener('click', async () => {
      const button = $('#admin-logout');
      button.disabled = true;
      try {
        const { error } = await state.client.auth.signOut({ scope: 'local' });
        if (error) throw error;
        window.location.reload();
      } catch (_) {
        toast('تعذر تسجيل الخروج. حاول مرة أخرى.', true);
        button.disabled = false;
      }
    });
    $('#refresh-users').addEventListener('click', () => void loadUsers(state.page));
    $('#users-prev').addEventListener('click', () => void loadUsers(state.page - 1));
    $('#users-next').addEventListener('click', () => void loadUsers(state.page + 1));
    $('#invite-open').addEventListener('click', () => openDialog('user-invite-dialog'));
    $('#user-search').addEventListener('input', applySearch);
    $('#user-search').addEventListener('keydown', (event) => {
      const suggestions = [...document.querySelectorAll('.user-suggestion')];
      if (event.key === 'ArrowDown' && suggestions.length) { event.preventDefault(); state.selectedSuggestion = Math.min(state.selectedSuggestion + 1, suggestions.length - 1); renderSuggestions(); }
      if (event.key === 'ArrowUp' && suggestions.length) { event.preventDefault(); state.selectedSuggestion = Math.max(state.selectedSuggestion - 1, 0); renderSuggestions(); }
      if (event.key === 'Enter' && state.selectedSuggestion >= 0 && suggestions[state.selectedSuggestion]) { event.preventDefault(); suggestions[state.selectedSuggestion].click(); }
      if (event.key === 'Escape') { $('#user-suggestions').hidden = true; }
    });
    $('#user-search-clear').addEventListener('click', () => { $('#user-search').value = ''; applySearch(); $('#user-search').focus(); });
    $('#user-edit-form').addEventListener('submit', (event) => void saveEdit(event));
    $('#user-invite-form').addEventListener('submit', (event) => void inviteUser(event));
    document.addEventListener('click', (event) => {
      const suggestion = event.target.closest('[data-suggestion-id]');
      if (suggestion) { const user = state.users.find((item) => item.id === suggestion.dataset.suggestionId); if (user) { $('#user-search').value = displayName(user); applySearch(); } return; }
      const close = event.target.closest('[data-close-dialog]'); if (close) { closeDialog(close.dataset.closeDialog); return; }
      const action = event.target.closest('[data-action]'); if (!action) return;
      const user = state.users.find((item) => item.id === action.dataset.id); if (!user) return;
      if (action.dataset.action === 'edit') void openEdit(user);
      if (action.dataset.action === 'delete') void deleteUser(user);
      if (action.dataset.action === 'ban') void toggleBan(user, action);
    });
    document.addEventListener('click', (event) => { if (!event.target.closest('.admin-search-wrap')) $('#user-suggestions').hidden = true; });
  };

  const start = async () => {
    try {
      state.client = await window.IQZodiacSupabase.ready;
      const { data: sessionData, error: sessionError } = await state.client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData?.session) { showLogin(); return; }
      const { data: access, error: accessError } = await state.client.rpc('iqzodiac_my_admin_panel_access');
      if (accessError) throw accessError;
      state.access = access || { role: 'none', sections: {} };
      if (!['owner', 'moderator'].includes(state.access.role)) {
        showLogin();
        $('#admin-login-status').textContent = 'هذا الحساب غير مخول للوصول إلى لوحة الإدارة.';
        $('#admin-login-status').dataset.state = 'error';
        return;
      }
      $('#admin-logout').hidden = false;
      $('#admin-login-card').hidden = true;
      document.querySelector('.admin-main-tabs')?.classList.remove('is-auth-unverified');
      $('#admin-loading').hidden = true; $('#admin-content').hidden = false; bind();
      if (state.access.role !== 'owner') {
        document.querySelector('[data-admin-view="users"]')?.remove();
        const requestedMedia = new URLSearchParams(window.location.search).get('moderatorSection');
        const requestedScope = requestedMedia === 'reels' ? 'reels' : requestedMedia === 'videos' ? 'videos' : '';
        const mediaPermission = requestedScope && ['view', 'edit', 'create', 'moderate', 'reports'].some((permission) => state.access.sections?.[requestedScope]?.[permission]);
        if (mediaPermission) {
          document.querySelector('[data-admin-view="media"]')?.click();
          window.setTimeout(() => document.querySelector(`[data-media-kind="${requestedScope === 'reels' ? 'reel' : 'video'}"]`)?.click(), 0);
          return;
        }
        const design = document.querySelector('[data-admin-view="design"]');
        const canDesign = Boolean(state.access.sections?.['visual-builder']?.view || state.access.sections?.['visual-builder']?.edit || state.access.sections?.['visual-builder']?.create);
        if (canDesign && design) { design.click(); }
        else { showError('لا توجد أقسام مسموحة لهذا الحساب في لوحة الإدارة.'); }
        return;
      }
      $('#refresh-users').hidden = false;
      $('#admin-section-directory').hidden = false;
      document.dispatchEvent(new Event('iqz:admin-owner-ready'));
      await loadUsers(1);
    } catch (error) { showError(explainError(error)); }
  };

  if (window.IQZodiacSupabase?.ready) void start();
  else window.addEventListener('load', () => void start(), { once: true });
})();
