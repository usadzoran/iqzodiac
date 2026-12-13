(() => {
  'use strict';

  const root = document.querySelector('#referrals-content');
  if (!root) return;

  const $ = (selector, scope = root) => scope.querySelector(selector);
  const state = { client: null, sections: [], links: [], initialized: false, busy: false };
  const arabicDate = (value) => value ? new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const setStatus = (selector, message, isError = false) => {
    const node = $(selector);
    if (!node) return;
    node.textContent = message;
    node.dataset.error = isError ? 'true' : 'false';
  };
  const toast = (message, isError = false) => {
    const node = document.querySelector('#admin-toast');
    if (!node) return;
    node.textContent = message;
    node.dataset.error = isError ? 'true' : 'false';
    node.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { node.hidden = true; }, 3600);
  };

  const explain = (error) => {
    const message = String(error?.message || '');
    if (/admin_required|permission denied/i.test(message)) return 'هذه الأداة متاحة لمالك الموقع فقط.';
    if (/invalid_section/i.test(message)) return 'تعذر التحقق من الأقسام المختارة. حدّث الصفحة وحاول مرة أخرى.';
    if (/invalid_label/i.test(message)) return 'اكتب اسمًا أو ملاحظة للدعوة.';
    if (/unique|duplicate/i.test(message)) return 'تعذر إنشاء الدعوة بسبب تعارض. أعد المحاولة.';
    return message || 'تعذر تنفيذ الطلب.';
  };

  const selectedScopes = () => [...root.querySelectorAll('[data-referral-section]:checked')]
    .map((input) => ({ section_key: input.value, permission_key: 'view' }));

  const renderSections = () => {
    const host = $('#referral-section-options');
    if (!host) return;
    host.replaceChildren();
    if (!state.sections.length) {
      host.textContent = 'لا توجد أقسام متاحة للاختيار.';
      return;
    }
    state.sections.forEach((section) => {
      const label = document.createElement('label');
      label.className = 'referral-section-option';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = section.key;
      input.dataset.referralSection = '';
      const copy = document.createElement('span');
      copy.className = 'referral-section-copy';
      const title = document.createElement('strong');
      title.textContent = section.name_ar || section.name_en || section.key;
      const english = document.createElement('small');
      english.textContent = section.name_en || section.key;
      copy.append(title, english);
      label.append(input, copy);
      host.append(label);
    });
  };

  const referralUrl = (token) => new URL(`./signup.html?ref=${encodeURIComponent(token)}`, window.location.href).href;
  const drawQr = async (token) => {
    const canvas = $('#referral-result-qr');
    if (!canvas) return;
    const url = referralUrl(token);
    const downloadButton = $('#referral-result-download');
    canvas.width = 220;
    canvas.height = 220;
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    if (downloadButton) downloadButton.disabled = true;
    if (!window.QRCode?.toCanvas) {
      setStatus('#referral-result-status', 'تعذر تحميل مولّد رمز QR. يمكنك نسخ الرابط أدناه.', true);
      return;
    }
    try {
      await window.QRCode.toCanvas(canvas, url, { width: 220, margin: 2, color: { dark: '#102542', light: '#ffffff' } });
      if (downloadButton) downloadButton.disabled = false;
    } catch (error) {
      console.warn('Referral QR could not be rendered.', error);
      setStatus('#referral-result-status', 'تعذر رسم رمز QR. يمكنك نسخ الرابط أدناه.', true);
    }
  };

  const showInvite = (link) => {
    const panel = $('#referral-generated-panel');
    if (!panel || !link?.token) return;
    panel.hidden = false;
    $('#referral-result-label').textContent = link.label || 'دعوة';
    $('#referral-result-link').value = referralUrl(link.token);
    $('#referral-result-token').textContent = link.token;
    $('#referral-result-download').dataset.filename = `iqzodiac-referral-${link.id || 'invite'}.png`;
    setStatus('#referral-result-status', Number(link.signup_count) > 0 ? 'استُخدم هذا الرابط بالفعل.' : 'الرابط صالح لتسجيل حساب واحد؛ أول من يكمل التسجيل يحصل على الأقسام المحددة.');
    drawQr(link.token);
    panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const statusLabel = (link) => {
    if (link.status !== 'active') return 'متوقف';
    if (link.expires_at && new Date(link.expires_at) <= new Date()) return 'منتهي';
    if (Number(link.signup_count) >= Number(link.max_signups || 1)) return 'استُخدم';
    return 'جاهز';
  };

  const renderLinks = () => {
    const body = $('#referral-links-body');
    const empty = $('#referral-links-empty');
    if (!body || !empty) return;
    body.innerHTML = state.links.map((link) => {
      const keys = Array.isArray(link.scopes) ? link.scopes.map((scope) => scope.section_key) : [];
      const names = keys.map((key) => state.sections.find((section) => section.key === key)?.name_ar || key).join('، ') || 'لا توجد أقسام';
      const invitee = link.invitee_email || link.invitee_name || (Number(link.signup_count) ? 'تم التسجيل' : 'بانتظار التسجيل');
      const uses = `${Number(link.signup_count) || 0} / ${Number(link.max_signups) || 1}`;
      return `<tr><td><strong>${escapeHTML(link.label)}</strong><div class="referral-table-muted">${escapeHTML(arabicDate(link.created_at))}</div></td><td>${escapeHTML(names)}</td><td>${escapeHTML(invitee)}</td><td><span class="referral-status-badge" data-state="${escapeHTML(statusLabel(link))}">${escapeHTML(statusLabel(link))}</span><div class="referral-table-muted">${escapeHTML(uses)} تسجيل</div></td><td><button class="admin-action" type="button" data-referral-open="${escapeHTML(link.id)}">الرابط وQR</button></td></tr>`;
    }).join('');
    empty.hidden = state.links.length > 0;
  };

  const load = async () => {
    setStatus('#referral-links-status', 'جارٍ تحميل الدعوات…');
    try {
      const [{ data: sections, error: sectionsError }, { data: links, error: linksError }] = await Promise.all([
        state.client.rpc('iqzodiac_admin_list_referral_sections'),
        state.client.rpc('iqzodiac_admin_list_section_referral_links'),
      ]);
      if (sectionsError) throw sectionsError;
      if (linksError) throw linksError;
      state.sections = Array.isArray(sections) ? sections.filter((section) => section.is_active && section.surface_type !== 'admin') : [];
      state.links = Array.isArray(links) ? links : [];
      renderSections();
      renderLinks();
      setStatus('#referral-links-status', `عدد روابط الإحالة: ${state.links.length}`);
    } catch (error) {
      setStatus('#referral-links-status', explain(error), true);
    }
  };

  const createInvite = async (event) => {
    event.preventDefault();
    if (state.busy) return;
    const form = event.currentTarget;
    const label = String($('#referral-label').value || '').trim();
    const scopes = selectedScopes();
    if (!label) { setStatus('#referral-create-status', 'اكتب اسم الشخص أو ملاحظة تميّز هذا الرابط.', true); return; }
    if (!scopes.length) { setStatus('#referral-create-status', 'اختر قسمًا واحدًا على الأقل.', true); return; }
    const button = $('#referral-generate');
    state.busy = true;
    button.disabled = true;
    setStatus('#referral-create-status', 'جارٍ إنشاء رابط الإحالة…');
    try {
      const { data, error } = await state.client.rpc('iqzodiac_admin_create_referral_link', {
        p_label: label,
        p_owner_email: null,
        p_max_signups: 1,
        p_expires_at: null,
        p_scopes: scopes,
      });
      if (error) throw error;
      const created = { id: data?.id, token: data?.token, label, status: 'active', max_signups: 1, signup_count: 0, scopes };
      if (!created.id || !created.token) throw new Error('تعذر استلام الرابط من قاعدة البيانات.');
      setStatus('#referral-create-status', 'تم إنشاء رابط خاص لمستخدم واحد.');
      form.reset();
      showInvite(created);
      await load();
      toast('تم إنشاء رابط الإحالة ورمز QR.');
    } catch (error) {
      setStatus('#referral-create-status', explain(error), true);
      toast(explain(error), true);
    } finally {
      state.busy = false;
      button.disabled = false;
    }
  };

  const copyLink = async () => {
    const input = $('#referral-result-link');
    if (!input?.value) return;
    try {
      await navigator.clipboard.writeText(input.value);
      setStatus('#referral-result-status', 'تم نسخ رابط الإحالة.');
    } catch (_) {
      input.focus(); input.select();
      try { document.execCommand('copy'); setStatus('#referral-result-status', 'تم نسخ رابط الإحالة.'); }
      catch { setStatus('#referral-result-status', 'حدد الرابط وانسخه يدويًا.', true); }
    }
  };

  const downloadQr = () => {
    const canvas = $('#referral-result-qr');
    if (!canvas || !canvas.width || $('#referral-result-download').disabled) return;
    const anchor = document.createElement('a');
    anchor.href = canvas.toDataURL('image/png');
    anchor.download = $('#referral-result-download').dataset.filename || 'iqzodiac-referral.png';
    anchor.click();
  };

  const bind = () => {
    $('#referral-create-form')?.addEventListener('submit', (event) => void createInvite(event));
    $('#referral-links-refresh')?.addEventListener('click', () => void load());
    $('#referral-result-copy')?.addEventListener('click', () => void copyLink());
    $('#referral-result-download')?.addEventListener('click', downloadQr);
    $('#referral-links-body')?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-referral-open]');
      if (!button) return;
      const link = state.links.find((row) => row.id === button.dataset.referralOpen);
      if (link) showInvite(link);
    });
  };

  const initialize = async () => {
    if (state.initialized) return;
    state.initialized = true;
    try {
      state.client = await window.IQZodiacSupabase.ready;
      const { data: access, error } = await state.client.rpc('iqzodiac_my_admin_panel_access');
      if (error) throw error;
      if (access?.role !== 'owner') {
        setStatus('#referral-links-status', 'إدارة روابط الإحالة متاحة لمالك الموقع فقط.', true);
        return;
      }
      bind();
      await load();
    } catch (error) {
      setStatus('#referral-links-status', explain(error), true);
    }
  };

  document.addEventListener('iqz:admin-owner-ready', () => void initialize(), { once: true });
})();
