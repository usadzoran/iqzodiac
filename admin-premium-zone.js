(() => {
  'use strict';

  const PANEL_KEY = 'premium-zone-admin';
  const state = { client: null, owner: false, initialized: false, loading: false };
  const $ = (selector) => document.querySelector(selector);
  const setStatus = (message, error = false) => {
    const node = $('#premium-zone-admin-status');
    if (!node) return;
    node.textContent = message;
    node.dataset.error = error ? 'true' : 'false';
  };
  const gateLabel = (ready) => ready ? 'جاهز' : 'مغلق';
  const setGate = (selector, ready) => {
    const node = $(selector);
    if (!node) return;
    node.textContent = gateLabel(Boolean(ready));
    node.dataset.ready = ready ? 'true' : 'false';
  };

  const loadSettings = async () => {
    if (!state.owner || !state.client || state.loading) return;
    state.loading = true;
    setStatus('جارٍ قراءة بوابات التشغيل من Supabase…');
    try {
      const { data, error } = await state.client.from('adult_zone_settings')
        .select('reels_enabled,live_enabled,age_assurance_ready,live_provider_approved,payment_provider_ready')
        .eq('singleton', true)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('adult_zone_settings_missing');
      const reelsReady = Boolean(data.reels_enabled && data.age_assurance_ready);
      const liveReady = Boolean(data.live_enabled && data.age_assurance_ready && data.live_provider_approved && data.payment_provider_ready);
      setGate('#premium-zone-reels-state', reelsReady);
      setGate('#premium-zone-live-state', liveReady);
      setGate('#premium-zone-age-state', data.age_assurance_ready);
      setGate('#premium-zone-stream-state', data.live_provider_approved);
      setGate('#premium-zone-payment-state', data.payment_provider_ready);
      setStatus(liveReady || reelsReady
        ? 'إحدى ميزات Adult مهيأة حسب إعدادات قاعدة البيانات.'
        : 'كل ميزات Adult معطلة حتى تكتمل بوابات التحقق والموافقة والدفع.');
    } catch (error) {
      const message = String(error?.message || 'تعذر تحميل حالة Adult Zone.');
      setStatus(message.includes('adult_zone_settings_missing') || /relation .* does not exist/i.test(message)
        ? 'جدول Adult Zone غير موجود بعد. طبّق migration الإضافية لعرض الحالة.'
        : 'تعذر قراءة الحالة من Supabase. تحقق من صلاحية المالك واتصال قاعدة البيانات.', true);
    } finally {
      state.loading = false;
    }
  };

  const initialize = async () => {
    if (state.initialized) return;
    state.initialized = true;
    try {
      state.client = await window.IQZodiacSupabase.ready;
      const { data: access, error } = await state.client.rpc('iqzodiac_my_admin_panel_access');
      if (error) throw error;
      if (access?.role !== 'owner') {
        setStatus('إدارة Premium / Adult متاحة لمالك الموقع فقط.', true);
        return;
      }
      state.owner = true;
      if (document.querySelector(`[data-admin-section-panel="${PANEL_KEY}"]:not([hidden])`)) await loadSettings();
    } catch (_) {
      setStatus('تعذر التحقق من صلاحية المالك أو الاتصال بقاعدة البيانات.', true);
    }
  };

  document.addEventListener('iqz:admin-owner-ready', () => { void initialize(); }, { once: true });
  document.addEventListener('iqz:admin-section-panel-open', (event) => {
    if (event.detail?.key === PANEL_KEY) void loadSettings();
  });
  if ($('#admin-section-directory') && !$('#admin-section-directory').hidden) void initialize();
})();
