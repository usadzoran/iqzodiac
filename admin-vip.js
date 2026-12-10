(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const featureSections = [
    ['live_streaming', 'البث المباشر'],
    ['coin_purchases', 'شراء العملات'],
    ['gift_sending', 'إرسال الهدايا'],
    ['payouts', 'الأرباح والسحب'],
    ['paid_live_admissions', 'الدخول المدفوع للبث'],
  ];
  const state = {
    client: null,
    actorId: '',
    rows: [],
    candidates: [],
    candidatesReady: false,
    candidatesPromise: null,
    selectedSuggestion: -1,
    loading: false,
  };
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const profile = (user) => user?.profile || {};
  const displayName = (user) => user?.display_name || profile(user).display_name || [profile(user).first_name, profile(user).last_name].filter(Boolean).join(' ') || user?.email || 'مستخدم بلا اسم';
  const email = (user) => String(user?.email || '');
  const candidateHandle = (user) => String(user?.handle || profile(user).handle || '').replace(/^@/, '');
  const date = (value) => value ? new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
  const toast = (message, isError = false) => {
    const node = $('#admin-toast');
    if (!node) return;
    node.textContent = message;
    node.dataset.error = isError ? 'true' : 'false';
    node.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { node.hidden = true; }, 4200);
  };
  const setStatus = (message, isError = false) => {
    const node = $('#vip-status');
    if (!node) return;
    node.textContent = message;
    node.classList.toggle('is-error', isError);
  };
  const explain = (error) => ({
    owner_required: 'إدارة VIP متاحة لمالك الموقع فقط.',
    admin_required: 'إدارة VIP متاحة لمالك الموقع فقط.',
    user_list_unavailable: 'تعذر تحميل اقتراحات المستخدمين.',
    profile_list_unavailable: 'تعذر تحميل بيانات المستخدمين.',
    vip_user_list_unavailable: 'تعذر تحميل قائمة مستخدمي VIP.',
    vip_user_metadata_unavailable: 'تعذر تحميل تفاصيل مستخدمي VIP.',
    invalid_user_id: 'معرّف المستخدم غير صالح.',
    invalid_vip_sections: 'تحقق من صلاحيات الأقسام المحددة.',
    owner_account_protected: 'لا يمكن إضافة دور VIP إلى حساب المالك أو تعديله.',
    vip_user_not_found: 'لم يتم العثور على المستخدم.',
    vip_access_update_failed: 'تعذر حفظ صلاحيات VIP.',
    vip_role_not_found: 'دور VIP غير موجود لهذا المستخدم.',
    vip_role_removal_failed: 'تعذر إزالة دور VIP.',
  }[error?.message] || error?.message || 'تعذر تنفيذ العملية.');
  const invoke = async (action, payload = {}) => {
    const { data, error } = await state.client.functions.invoke('admin-users', { body: { action, ...payload } });
    if (error) {
      let message = error.message;
      try { message = (await error.context?.json?.())?.error || message; } catch (_) {}
      throw new Error(message || 'admin_request_failed');
    }
    if (!data?.ok) throw new Error(data?.error || 'admin_request_failed');
    return data;
  };
  const normalized = (value) => String(value || '').trim().toLocaleLowerCase();
  const candidateMatches = (user, query) => {
    const p = profile(user);
    const first = String(p.first_name || '');
    const last = String(p.last_name || '');
    const values = [email(user), displayName(user), candidateHandle(user), first, last, `${first} ${last}`];
    return values.some((value) => normalized(value).startsWith(query));
  };
  const ensureCandidates = async () => {
    if (state.candidatesReady) return state.candidates;
    if (state.candidatesPromise) return state.candidatesPromise;
    state.candidatesPromise = (async () => {
      const users = [];
      for (let page = 1; page <= 10; page += 1) {
        const result = await invoke('user_suggestions', { page, per_page: 100 });
        users.push(...(Array.isArray(result.users) ? result.users : []));
        if (!result.has_next) break;
      }
      state.candidates = users.filter((user) => user?.id && user.id !== state.actorId);
      state.candidatesReady = true;
      return state.candidates;
    })();
    try { return await state.candidatesPromise; }
    finally { state.candidatesPromise = null; }
  };

  const renderSuggestions = () => {
    const input = $('#vip-search');
    const box = $('#vip-suggestions');
    const query = normalized(input?.value);
    if (!query) { box.hidden = true; box.replaceChildren(); $('#vip-search-status').textContent = 'تظهر الاقتراحات عند بدء الكتابة.'; return; }
    if (!state.candidatesReady) {
      box.innerHTML = '<div class="vip-suggestion-status">جارٍ تحميل اقتراحات المستخدمين…</div>';
      box.hidden = false;
      $('#vip-search-status').textContent = 'جارٍ تحميل الأسماء والبريد الإلكتروني…';
      return;
    }
    const matches = state.candidates.filter((user) => candidateMatches(user, query)).sort((a, b) => {
      const aVip = state.rows.some((row) => row.id === a.id) ? 0 : 1;
      const bVip = state.rows.some((row) => row.id === b.id) ? 0 : 1;
      return aVip - bVip || displayName(a).localeCompare(displayName(b));
    }).slice(0, 8);
    if (!matches.length) {
      box.innerHTML = '<div class="vip-suggestion-status">لا توجد اقتراحات تبدأ بهذا الحرف أو النص.</div>';
      box.hidden = false;
      $('#vip-search-status').textContent = 'لا توجد نتائج مطابقة للاقتراحات.';
      return;
    }
    box.innerHTML = matches.map((user, index) => {
      const vip = state.rows.find((row) => row.id === user.id);
      const secondary = email(user) || (candidateHandle(user) ? `@${candidateHandle(user)}` : user.id);
      const action = vip ? 'تعديل VIP' : 'إضافة VIP';
      return `<button type="button" class="user-suggestion${index === state.selectedSuggestion ? ' is-selected' : ''}" role="option" data-vip-candidate="${escapeHTML(user.id)}"><span><strong>${escapeHTML(displayName(user))}</strong><small>${escapeHTML(secondary)}</small></span><small>${action}</small></button>`;
    }).join('');
    box.hidden = false;
    $('#vip-search-status').textContent = `${matches.length} اقتراحات مطابقة؛ اختر مستخدمًا لإضافته أو تعديل صلاحياته.`;
  };

  const renderRows = () => {
    const body = $('#vip-table-body');
    const query = normalized($('#vip-search')?.value);
    const filtered = state.rows.filter((row) => !query || [row.email, row.display_name, row.handle]
      .some((value) => normalized(value).includes(query)));
    body.innerHTML = filtered.map((row) => {
      const permitted = featureSections.filter(([key]) => row.sections?.[key] !== false).map(([, label]) => label);
      const pills = permitted.length ? permitted.map((label) => `<span>${escapeHTML(label)}</span>`).join('') : '<span class="vip-no-sections">لا توجد أقسام مسموحة</span>';
      return `<tr><td><div class="user-primary"><strong>${escapeHTML(row.display_name || row.email || 'مستخدم بلا اسم')}</strong><span>${escapeHTML(row.handle || 'اسم مستخدم غير محدد')}</span><span class="user-muted">${escapeHTML(row.email || '—')}</span></div></td><td><span class="user-status${row.is_active ? '' : ' is-banned'}">${row.is_active ? 'نشط' : 'موقوف'}</span><div class="user-muted">منح VIP: ${escapeHTML(date(row.granted_at))}</div></td><td><div class="vip-section-pills">${pills}</div></td><td><div class="admin-actions"><button class="admin-action" type="button" data-vip-edit="${escapeHTML(row.id)}">تعديل الأقسام</button><button class="admin-action admin-action-danger" type="button" data-vip-remove="${escapeHTML(row.id)}">إزالة VIP</button></div></td></tr>`;
    }).join('');
    $('#vip-empty').hidden = filtered.length !== 0;
    $('#vip-empty').textContent = query ? 'لا توجد حسابات VIP مطابقة؛ اختر مستخدمًا من الاقتراحات لإضافته.' : 'لا يوجد مستخدمو VIP حتى الآن. ابدأ بالبحث عن مستخدم لإضافته.';
    $('#vip-count').textContent = String(state.rows.length);
    $('#vip-active-count').textContent = String(state.rows.filter((row) => row.is_active).length);
    $('#vip-section-count').textContent = String(state.rows.reduce((total, row) => total + featureSections.filter(([key]) => row.sections?.[key] !== false).length, 0));
  };

  const loadVip = async () => {
    state.loading = true;
    setStatus('جارٍ تحميل مستخدمي VIP…');
    $('#vip-refresh').disabled = true;
    try {
      const data = await invoke('list_vip');
      state.rows = Array.isArray(data.users) ? data.users : [];
      renderRows();
      renderSuggestions();
      setStatus(`تم تحميل ${state.rows.length} مستخدم VIP. يمكنك تعديل الأقسام أو إزالة الدور دون حذف الحساب.`);
    } catch (error) {
      setStatus(explain(error), true);
      toast(explain(error), true);
    } finally {
      state.loading = false;
      $('#vip-refresh').disabled = false;
    }
  };

  const openEditor = (user, existing = null) => {
    const target = existing || user;
    $('#vip-user-id').value = String(target.id || '');
    $('#vip-edit-title').textContent = existing ? 'تعديل صلاحيات مستخدم VIP' : 'إضافة مستخدم VIP';
    $('#vip-edit-user').textContent = `${displayName(target)}${email(target) ? ` · ${email(target)}` : ''}`;
    for (const [key] of featureSections) {
      const input = document.querySelector(`[data-vip-feature="${key}"]`);
      if (input) input.checked = existing ? existing.sections?.[key] !== false : true;
    }
    $('#vip-edit-status').textContent = existing?.is_active === false ? 'سيؤدي الحفظ إلى تفعيل دور VIP مجددًا.' : '';
    $('#vip-suggestions').hidden = true;
    const dialog = $('#vip-edit-dialog');
    if (dialog?.showModal) dialog.showModal(); else dialog?.setAttribute('open', '');
  };
  const closeEditor = () => { const dialog = $('#vip-edit-dialog'); dialog?.close?.(); dialog?.removeAttribute('open'); };
  const saveVip = async (event) => {
    event.preventDefault();
    const button = $('#vip-edit-save');
    const userId = $('#vip-user-id').value;
    const sections = Object.fromEntries(featureSections.map(([key]) => [key, document.querySelector(`[data-vip-feature="${key}"]`).checked]));
    button.disabled = true;
    $('#vip-edit-status').textContent = 'جارٍ حفظ صلاحيات VIP…';
    try {
      await invoke('set_vip_access', { user_id: userId, sections });
      closeEditor();
      toast('تم حفظ دور VIP والأقسام المسموحة.');
      await loadVip();
    } catch (error) {
      $('#vip-edit-status').textContent = explain(error);
    } finally {
      button.disabled = false;
    }
  };
  const removeVip = async (row) => {
    const name = row.display_name || row.email || 'هذا المستخدم';
    if (!window.confirm(`إزالة دور VIP عن ${name}؟ لن يُحذف حساب المستخدم أو أي بيانات أخرى.`)) return;
    try {
      await invoke('remove_vip', { user_id: row.id });
      toast('تمت إزالة دور VIP مع الاحتفاظ بحساب المستخدم وبياناته.');
      await loadVip();
    } catch (error) { toast(explain(error), true); }
  };

  const bind = () => {
    $('#vip-refresh').addEventListener('click', () => void loadVip());
    $('#vip-add').addEventListener('click', async () => {
      $('#vip-search').focus();
      try { await ensureCandidates(); renderSuggestions(); }
      catch (error) { $('#vip-search-status').textContent = explain(error); toast(explain(error), true); }
    });
    $('#vip-search').addEventListener('input', () => {
      state.selectedSuggestion = -1;
      renderRows();
      if (!normalized($('#vip-search').value)) { renderSuggestions(); return; }
      if (!state.candidatesReady) {
        renderSuggestions();
        void ensureCandidates().then(renderSuggestions).catch((error) => {
          $('#vip-search-status').textContent = explain(error);
          $('#vip-suggestions').hidden = true;
          toast(explain(error), true);
        });
        return;
      }
      renderSuggestions();
    });
    $('#vip-search').addEventListener('keydown', (event) => {
      const suggestions = [...document.querySelectorAll('[data-vip-candidate]')];
      if (event.key === 'ArrowDown' && suggestions.length) { event.preventDefault(); state.selectedSuggestion = Math.min(state.selectedSuggestion + 1, suggestions.length - 1); renderSuggestions(); }
      if (event.key === 'ArrowUp' && suggestions.length) { event.preventDefault(); state.selectedSuggestion = Math.max(state.selectedSuggestion - 1, 0); renderSuggestions(); }
      if (event.key === 'Enter' && state.selectedSuggestion >= 0 && suggestions[state.selectedSuggestion]) { event.preventDefault(); suggestions[state.selectedSuggestion].click(); }
      if (event.key === 'Escape') $('#vip-suggestions').hidden = true;
    });
    $('#vip-search-clear').addEventListener('click', () => { $('#vip-search').value = ''; state.selectedSuggestion = -1; renderRows(); renderSuggestions(); $('#vip-search').focus(); });
    $('#vip-edit-form').addEventListener('submit', (event) => void saveVip(event));
    document.querySelectorAll('[data-vip-close]').forEach((button) => button.addEventListener('click', closeEditor));
    document.addEventListener('click', (event) => {
      const suggestion = event.target.closest('[data-vip-candidate]');
      if (suggestion) {
        const user = state.candidates.find((item) => item.id === suggestion.dataset.vipCandidate);
        if (user) {
          const existing = state.rows.find((row) => row.id === user.id);
          $('#vip-search').value = email(user) || displayName(user);
          renderRows();
          openEditor(user, existing || null);
        }
        return;
      }
      const edit = event.target.closest('[data-vip-edit]');
      if (edit) { const row = state.rows.find((item) => item.id === edit.dataset.vipEdit); if (row) openEditor(row, row); return; }
      const remove = event.target.closest('[data-vip-remove]');
      if (remove) { const row = state.rows.find((item) => item.id === remove.dataset.vipRemove); if (row) void removeVip(row); return; }
      if (!event.target.closest('.vip-search-wrap')) $('#vip-suggestions').hidden = true;
    });
  };

  const start = async () => {
    try {
      state.client = await window.IQZodiacSupabase.ready;
      const [{ data: access, error: accessError }, { data: authData }] = await Promise.all([
        state.client.rpc('iqzodiac_my_admin_panel_access'),
        state.client.auth.getUser(),
      ]);
      if (accessError) throw accessError;
      if (access?.role !== 'owner') { $('#vip-tab')?.remove(); $('#vip-content')?.remove(); return; }
      state.actorId = authData?.user?.id || '';
      bind();
      await loadVip();
    } catch (error) {
      setStatus(explain(error), true);
    }
  };

  if (window.IQZodiacSupabase?.ready) void start();
  else window.addEventListener('load', () => { if (window.IQZodiacSupabase?.ready) void start(); }, { once: true });
})();
