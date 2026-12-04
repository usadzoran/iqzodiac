(() => {
  'use strict';
  const root = document.querySelector('#admin-panel-moderators');
  if (!root) return;
  const form = document.querySelector('#admin-panel-moderator-form');
  const email = document.querySelector('#admin-panel-moderator-email');
  const grid = document.querySelector('#admin-panel-scope-grid');
  const status = document.querySelector('#admin-panel-moderator-status');
  const table = document.querySelector('#admin-panel-moderators-table');
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const sections = {
    reels: 'Reels', videos: 'Videos', news: 'الأخبار', 'visual-builder': 'Visual Builder',
  };
  const permissions = { view: 'عرض', edit: 'تعديل', create: 'إضافة', moderate: 'مراقبة/حذف', reports: 'البلاغات/الإنذارات' };
  const renderGrid = () => {
    grid.innerHTML = Object.entries(sections).map(([section, label]) => `<fieldset class="admin-moderator-scope"><legend>${esc(label)}</legend>${Object.entries(permissions).map(([permission, text]) => `<label class="admin-check"><input type="checkbox" data-section="${section}" data-permission="${permission}"> ${esc(text)}</label>`).join('')}</fieldset>`).join('');
  };
  const getScopes = () => {
    const result = {};
    grid.querySelectorAll('input:checked').forEach((input) => { result[input.dataset.section] ||= {}; result[input.dataset.section][input.dataset.permission] = true; });
    return result;
  };
  const setScopes = (scopes = {}) => {
    grid.querySelectorAll('input').forEach((input) => { input.checked = Boolean(scopes?.[input.dataset.section]?.[input.dataset.permission]); });
  };
  const date = (value) => value ? new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
  const load = async () => {
    const client = window.IQZodiacAdmin.client;
    const { data, error } = await client.rpc('iqzodiac_admin_list_panel_moderators');
    if (error) throw error;
    table.innerHTML = data?.length ? `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>الحساب</th><th>الأقسام والصلاحيات</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>${data.map((row) => {
      const chips = Object.entries(row.scopes || {}).map(([section, values]) => `${sections[section] || section}: ${Object.entries(permissions).filter(([key]) => values[key]).map(([, label]) => label).join('، ')}`).join(' · ');
      return `<tr><td><strong>${esc(row.email)}</strong><div class="muted">${esc(row.display_name || row.handle || '')}</div></td><td>${esc(chips || 'لا توجد صلاحيات')}</td><td>${row.is_active ? 'مفعّل' : 'موقوف'}<div class="muted">${esc(date(row.granted_at))}</div></td><td><div class="admin-actions"><button type="button" class="admin-action" data-edit-moderator data-email="${esc(row.email)}" data-scopes="${esc(JSON.stringify(row.scopes || {}))}">تعديل</button><button type="button" class="admin-action${row.is_active ? ' admin-button-danger' : ''}" data-toggle-moderator data-email="${esc(row.email)}" data-active="${row.is_active}">${row.is_active ? 'إيقاف' : 'تفعيل'}</button></div></td></tr>`;
    }).join('')}</tbody></table></div>` : '<p class="admin-empty">لا يوجد Moderators مضافون بعد.</p>';
  };
  const reset = () => { form.reset(); setScopes({}); status.textContent = ''; };
  const save = async (event) => {
    event.preventDefault();
    const scopes = getScopes();
    if (!Object.keys(scopes).length) { status.textContent = 'اختر قسمًا وصلاحية واحدة على الأقل.'; return; }
    const button = form.querySelector('[type="submit"]'); button.disabled = true; status.textContent = 'جارٍ الحفظ والتحقق الخادمي…';
    try {
      const { error } = await window.IQZodiacAdmin.client.rpc('iqzodiac_admin_set_panel_moderator', { p_email: email.value.trim(), p_is_active: true, p_scopes: scopes });
      if (error) throw error;
      status.textContent = 'تم حفظ الدور والصلاحيات.'; await load();
    } catch (error) { status.textContent = error.message || 'تعذر حفظ الصلاحيات.'; }
    finally { button.disabled = false; }
  };
  form.addEventListener('submit', save);
  document.querySelector('#admin-panel-moderator-reset')?.addEventListener('click', reset);
  table.addEventListener('click', async (event) => {
    const edit = event.target.closest('[data-edit-moderator]');
    if (edit) { email.value = edit.dataset.email || ''; try { setScopes(JSON.parse(edit.dataset.scopes || '{}')); } catch (_) { setScopes({}); } form.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const toggle = event.target.closest('[data-toggle-moderator]');
    if (!toggle) return;
    toggle.disabled = true;
    try {
      const { error } = await window.IQZodiacAdmin.client.rpc('iqzodiac_admin_set_panel_moderator', { p_email: toggle.dataset.email, p_is_active: toggle.dataset.active !== 'true', p_scopes: {} });
      if (error) throw error; await load();
    } catch (error) { status.textContent = error.message || 'تعذر تغيير حالة Moderator.'; toggle.disabled = false; }
  });
  const start = async (ok) => {
    if (!ok || window.IQZodiacAdmin.access?.role !== 'owner') return;
    root.hidden = false; renderGrid();
    try {
      const data = await window.IQZodiacAdmin.api({ action: 'list', page: 1, per_page: 100 });
      document.querySelector('#admin-panel-user-emails').innerHTML = (data.users || []).map((user) => `<option value="${esc(user.email)}">`).join('');
      await load();
    } catch (error) { status.textContent = error.message || 'تعذر تحميل قائمة Moderators.'; }
  };
  window.IQZodiacAdmin?.ready?.then(start);
})();
