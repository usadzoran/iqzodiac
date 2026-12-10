(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const state = { client: null, rows: [], candidates: [], selectedCandidate: null, selectedSuggestion: -1, loading: false, access: null };
  const sections = [
    ['reels', 'Reels'],
    ['videos', 'الفيديوهات'],
    ['news', 'الأخبار'],
    ['visual-builder', 'تصميم الموقع'],
  ];
  const permissions = [
    ['view', 'عرض'],
    ['edit', 'تعديل'],
    ['create', 'إضافة'],
    ['moderate', 'مراقبة وإزالة'],
    ['reports', 'معالجة البلاغات'],
  ];

  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const date = (value) => value ? new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
  const displayName = (row) => row.display_name || (row.handle ? `@${row.handle}` : row.email || 'مستخدم');
  const candidateProfile = (user) => user?.profile || {};
  const candidateName = (user) => candidateProfile(user).display_name || [candidateProfile(user).first_name, candidateProfile(user).last_name].filter(Boolean).join(' ') || user?.email || 'مستخدم بلا اسم';
  const candidateHandle = (user) => String(candidateProfile(user).handle || '').replace(/^@/, '');
  const scopesObject = (scopes = {}) => sections.reduce((result, [key]) => {
    const source = scopes?.[key] || {};
    result[key] = permissions.reduce((item, [permission]) => { item[permission] = source[permission] === true; return item; }, {});
    return result;
  }, {});
  const explainError = (error) => ({
    admin_required: 'هذه الصفحة متاحة لمالك الموقع فقط.',
    confirmed_user_not_found: 'لم يتم العثور على مستخدم مؤكد بهذا البريد الإلكتروني. أضف المستخدم وأكّد بريده أولًا.',
    invalid_email: 'أدخل بريدًا إلكترونيًا صحيحًا.',
    owner_account_protected: 'لا يمكن منح أو تعديل صلاحيات حساب مالك الموقع.',
    admin_panel_scopes_required: 'اختر صلاحية واحدة على الأقل.',
    invalid_admin_panel_section: 'القسم المحدد غير صالح.',
  }[error?.message] || error?.message || 'تعذر تنفيذ العملية.');
  const toast = (message, error = false) => {
    const node = $('#admin-toast');
    if (!node) return;
    node.textContent = message; node.dataset.error = error ? 'true' : 'false'; node.hidden = false;
    clearTimeout(toast.timer); toast.timer = setTimeout(() => { node.hidden = true; }, 4200);
  };
  const setStatus = (message, error = false) => { const node = $('#moderators-status'); if (node) { node.textContent = message; node.classList.toggle('is-error', error); } };
  const rpc = async (name, args = {}) => { const { data, error } = await state.client.rpc(name, args); if (error) throw error; return data; };

  const renderPermissionGrid = (scopes = {}) => {
    const normalized = scopesObject(scopes);
    return `<div class="moderator-permission-grid"><div class="moderator-permission-head"><span>القسم</span>${permissions.map(([, label]) => `<span>${label}</span>`).join('')}</div>${sections.map(([section, label]) => `<div class="moderator-permission-row"><strong>${label}</strong>${permissions.map(([permission]) => `<label class="moderator-check"><input type="checkbox" data-scope-section="${section}" data-scope-permission="${permission}"${normalized[section][permission] ? ' checked' : ''}><span aria-hidden="true"></span><em>${permission}</em></label>`).join('')}</div>`).join('')}</div>`;
  };

  const candidateMatches = (user, query) => {
    if (!user?.email_confirmed_at) return false;
    const p = candidateProfile(user);
    return [user.email, p.display_name, p.handle, p.first_name, p.last_name]
      .some((value) => String(value || '').toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  };

  const renderCandidateSuggestions = () => {
    const input = $('#moderator-email');
    const box = $('#moderator-suggestions');
    if (!input || !box) return;
    const query = input.value.trim();
    if (!query || state.selectedCandidate) { box.hidden = true; box.innerHTML = ''; return; }
    const suggestions = state.candidates.filter((user) => candidateMatches(user, query)).slice(0, 8);
    if (!suggestions.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.innerHTML = suggestions.map((user, index) => `<button type="button" class="user-suggestion${index === state.selectedSuggestion ? ' is-selected' : ''}" role="option" data-moderator-suggestion="${escapeHTML(user.id)}"><span><strong>${escapeHTML(candidateName(user))}</strong><small>${escapeHTML(user.email || candidateHandle(user))}</small></span><small>${escapeHTML(candidateHandle(user) ? `@${candidateHandle(user)}` : 'حساب مؤكد')}</small></button>`).join('');
    box.hidden = false;
  };

  const selectCandidate = (user) => {
    state.selectedCandidate = user;
    state.selectedSuggestion = -1;
    $('#moderator-email').value = user.email || '';
    $('#moderator-suggestions').hidden = true;
    $('#moderator-suggestions').innerHTML = '';
    const selected = $('#moderator-selected');
    if (selected) { selected.textContent = `تم اختيار ${candidateName(user)} كمشرف. اختر الآن الأقسام والصلاحيات ثم اضغط توظيف.`; selected.hidden = false; }
    toast(`تم اختيار ${candidateName(user)} كمشرف. اختر صلاحياته الآن.`);
  };

  const renderForm = (row = null) => {
    const form = $('#moderator-form');
    if (!form) return;
    form.dataset.editing = row?.email || '';
    state.selectedCandidate = row ? { email: row.email } : null;
    state.selectedSuggestion = -1;
    $('#moderator-email').value = row?.email || '';
    $('#moderator-email').readOnly = Boolean(row);
    $('#moderator-active').checked = row ? row.is_active !== false : true;
    $('#moderator-form-title').textContent = row ? 'تعديل صلاحيات المشرف' : 'توظيف مشرف جديد';
    $('#moderator-form-help').textContent = row ? `تعديل صلاحيات ${displayName(row)} ثم اضغط حفظ.` : 'أدخل بريد مستخدم موجود ومؤكد، ثم اختر القسم والصلاحيات التي سيصل إليها.';
    const selected = $('#moderator-selected');
    if (selected) { selected.textContent = row ? `تعديل صلاحيات ${displayName(row)}.` : ''; selected.hidden = !row; }
    $('#moderator-suggestions').hidden = true;
    $('#moderator-permissions').innerHTML = renderPermissionGrid(row?.scopes || {});
    $('#moderator-cancel').hidden = !row;
    $('#moderator-save').textContent = row ? 'حفظ الصلاحيات' : 'توظيف ومنح الصلاحيات';
  };

  const loadCandidates = async () => {
    try {
      const users = [];
      for (let page = 1; page <= 10; page += 1) {
        const { data, error } = await state.client.functions.invoke('admin-users', { body: { action: 'list', page, per_page: 100 } });
        if (error) throw error;
        if (!data?.ok) throw new Error(data?.error || 'user_list_unavailable');
        users.push(...(Array.isArray(data.users) ? data.users : []));
        if (!data.has_next) break;
      }
      state.candidates = users;
    } catch (_) {
      state.candidates = [];
      setStatus('تعذر تحميل اقتراحات المستخدمين. حدّث الصفحة وحاول مجددًا.', true);
    }
  };

  const renderRows = () => {
    const body = $('#moderators-table-body');
    if (!body) return;
    body.innerHTML = state.rows.map((row) => {
      const scopes = row.scopes || {};
      const labels = sections.filter(([key]) => Object.values(scopes[key] || {}).some(Boolean)).map(([, label]) => label);
      return `<tr><td><strong>${escapeHTML(displayName(row))}</strong><span class="user-muted">${escapeHTML(row.email || '—')}</span><span class="user-id">${escapeHTML(row.user_id)}</span></td><td><span class="user-status${row.is_active ? '' : ' is-banned'}">${row.is_active ? 'نشط' : 'موقوف'}</span><div class="user-muted">منح: ${escapeHTML(date(row.granted_at))}</div>${row.revoked_at ? `<div class="user-muted">إيقاف: ${escapeHTML(date(row.revoked_at))}</div>` : ''}</td><td><div class="moderator-scope-pills">${(labels.length ? labels : ['لا توجد صلاحيات']).map((label) => `<span>${escapeHTML(label)}</span>`).join('')}</div></td><td><button class="admin-action" type="button" data-moderator-edit="${escapeHTML(row.user_id)}">تعديل الصلاحيات</button><button class="admin-action${row.is_active ? ' admin-action-danger' : ''}" type="button" data-moderator-toggle="${escapeHTML(row.user_id)}" data-active="${row.is_active ? 'true' : 'false'}">${row.is_active ? 'إيقاف' : 'تفعيل'}</button></td></tr>`;
    }).join('');
    $('#moderators-empty').hidden = state.rows.length !== 0;
    $('#moderators-count').textContent = String(state.rows.length);
    $('#moderators-active-count').textContent = String(state.rows.filter((row) => row.is_active).length);
  };

  const load = async () => {
    state.loading = true; setStatus('جارٍ تحميل المشرفين…');
    try { state.rows = (await rpc('iqzodiac_admin_list_panel_moderators')) || []; renderRows(); setStatus('يمكنك تعديل صلاحيات كل مشرف دون تغيير حسابه.'); }
    catch (error) { setStatus(explainError(error), true); toast(explainError(error), true); }
    finally { state.loading = false; }
  };

  const collectScopes = () => {
    const result = {};
    document.querySelectorAll('[data-scope-section][data-scope-permission]:checked').forEach((input) => {
      const section = input.dataset.scopeSection; const permission = input.dataset.scopePermission;
      result[section] ||= {}; result[section][permission] = true;
    });
    return result;
  };

  const save = async (event) => {
    event.preventDefault();
    const button = $('#moderator-save'); const email = $('#moderator-email').value.trim(); const active = $('#moderator-active').checked; const scopes = collectScopes();
    if (!email) { setStatus('أدخل بريد المستخدم.', true); return; }
    if (!event.currentTarget.dataset.editing && !state.selectedCandidate) { setStatus('اختر مستخدمًا من قائمة الاقتراحات أولًا.', true); toast('اختر مستخدمًا مؤكدًا من الاقتراحات أولًا.', true); return; }
    if (active && !Object.keys(scopes).length) { setStatus('اختر قسمًا وصلاحية واحدة على الأقل.', true); return; }
    button.disabled = true; setStatus('جارٍ حفظ صلاحيات المشرف…');
    try { await rpc('iqzodiac_admin_set_panel_moderator', { p_email: email, p_is_active: active, p_scopes: scopes }); toast(active ? 'تم منح صلاحيات المشرف بنجاح.' : 'تم إيقاف المشرف.'); renderForm(); await load(); }
    catch (error) { setStatus(explainError(error), true); toast(explainError(error), true); }
    finally { button.disabled = false; }
  };

  const toggle = async (row) => {
    const active = row.is_active !== true;
    if (!window.confirm(active ? `هل تريد تفعيل المشرف ${displayName(row)}؟` : `هل تريد إيقاف المشرف ${displayName(row)}؟`)) return;
    try { await rpc('iqzodiac_admin_set_panel_moderator', { p_email: row.email, p_is_active: active, p_scopes: active ? (row.scopes || {}) : {} }); toast(active ? 'تم تفعيل المشرف.' : 'تم إيقاف المشرف.'); await load(); }
    catch (error) { toast(explainError(error), true); }
  };

  const bind = () => {
    $('#moderator-form').addEventListener('submit', (event) => void save(event));
    $('#moderator-cancel').addEventListener('click', () => renderForm());
    $('#moderator-new').addEventListener('click', () => { renderForm(); $('#moderator-email').focus(); });
    $('#moderator-email').addEventListener('input', () => { state.selectedCandidate = null; state.selectedSuggestion = -1; $('#moderator-selected').hidden = true; renderCandidateSuggestions(); });
    $('#moderator-email').addEventListener('keydown', (event) => {
      const suggestions = [...document.querySelectorAll('[data-moderator-suggestion]')];
      if (event.key === 'ArrowDown' && suggestions.length) { event.preventDefault(); state.selectedSuggestion = Math.min(state.selectedSuggestion + 1, suggestions.length - 1); renderCandidateSuggestions(); }
      if (event.key === 'ArrowUp' && suggestions.length) { event.preventDefault(); state.selectedSuggestion = Math.max(state.selectedSuggestion - 1, 0); renderCandidateSuggestions(); }
      if (event.key === 'Enter' && state.selectedSuggestion >= 0 && suggestions[state.selectedSuggestion]) { event.preventDefault(); suggestions[state.selectedSuggestion].click(); }
      if (event.key === 'Escape') $('#moderator-suggestions').hidden = true;
    });
    $('#moderators-refresh').addEventListener('click', () => void load());
    document.addEventListener('click', (event) => {
      const edit = event.target.closest('[data-moderator-edit]');
      if (edit) { const row = state.rows.find((item) => item.user_id === edit.dataset.moderatorEdit); if (row) renderForm(row); return; }
      const suggestion = event.target.closest('[data-moderator-suggestion]');
      if (suggestion) { const user = state.candidates.find((item) => item.id === suggestion.dataset.moderatorSuggestion); if (user) selectCandidate(user); return; }
      const action = event.target.closest('[data-moderator-toggle]');
      if (action) { const row = state.rows.find((item) => item.user_id === action.dataset.moderatorToggle); if (row) void toggle(row); }
    });
    renderForm();
    void loadCandidates();
  };

  const start = async () => {
    if (state.client) return;
    try {
      state.client = await window.IQZodiacSupabase.ready;
      const { data, error } = await state.client.rpc('iqzodiac_my_admin_panel_access');
      if (error) throw error;
      state.access = data;
      if (data?.role !== 'owner') { $('#moderators-tab')?.remove(); $('#moderators-content')?.remove(); return; }
      bind();
      document.querySelector('[data-admin-view="moderators"]')?.addEventListener('click', () => void load(), { once: true });
    } catch (error) { setStatus(explainError(error), true); }
  };

  window.addEventListener('load', () => { if (window.IQZodiacSupabase?.ready) void start(); }, { once: true });
})();
