(() => {
  'use strict';

  const form = document.querySelector('#admin-login-form');
  const status = document.querySelector('#admin-login-status');

  if (!form || !status) return;

  const setStatus = (message, isError = false) => {
    status.textContent = message;
    if (isError) status.dataset.state = 'error';
    else delete status.dataset.state;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = document.querySelector('#admin-login-submit');
    const email = String(form.elements.email?.value || '').trim();
    const password = String(form.elements.password?.value || '');
    if (!email || !password) return;

    button.disabled = true;
    setStatus('جارٍ التحقق من بيانات الدخول وصلاحية الإدارة…');
    try {
      const client = await window.IQZodiacSupabase.ready;
      const { error: signInError } = await client.auth.signInWithPassword({ email, password });
      if (signInError) {
        const message = String(signInError.message || '').toLowerCase().includes('email not confirmed')
          ? 'أكد بريدك الإلكتروني أولًا، ثم أعد محاولة تسجيل الدخول.'
          : 'تعذر تسجيل الدخول. تحقق من البريد الإلكتروني وكلمة المرور.';
        throw new Error(message);
      }

      const { data: access, error: accessError } = await client.rpc('iqzodiac_my_admin_panel_access');
      if (accessError) throw new Error('تعذر التحقق من صلاحية لوحة الإدارة. أعد المحاولة بعد قليل.');
      if (!['owner', 'moderator'].includes(access?.role)) {
        try { await client.auth.signOut(); } catch (_) {}
        throw new Error('تم تسجيل الدخول، لكن هذا الحساب غير مخول للوصول إلى لوحة الإدارة.');
      }

      setStatus('تم التحقق بنجاح. جارٍ فتح لوحة الإدارة…');
      window.location.reload();
    } catch (error) {
      setStatus(error?.message || 'تعذر تسجيل الدخول. أعد المحاولة.', true);
    } finally {
      button.disabled = false;
    }
  });
})();
