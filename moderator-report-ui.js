(() => {
  'use strict';
  const clientReady = window.IQZodiacSupabase?.ready;
  if (!clientReady) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'moderator-report-dialog';
  dialog.innerHTML = '<form method="dialog"><h2>إبلاغ عن المحتوى</h2><label>سبب البلاغ<select name="reason" required><option value="spam">رسائل مزعجة</option><option value="harassment">تحرش أو إساءة</option><option value="copyright">حقوق نشر</option><option value="misinformation">معلومات مضللة</option><option value="unsafe">محتوى غير آمن</option><option value="other">سبب آخر</option></select></label><label>تفاصيل إضافية (اختيارية)<textarea name="details" maxlength="1200" rows="4"></textarea></label><p class="moderator-report-message" role="status" aria-live="polite"></p><div><button type="button" data-report-cancel>إلغاء</button><button type="submit" data-report-submit>إرسال البلاغ</button></div></form>';
  document.body.append(dialog);
  const style = document.createElement('style');
  style.textContent = '.moderator-report-dialog{width:min(480px,calc(100% - 24px));padding:22px;border:1px solid rgba(131,229,232,.28);border-radius:14px;color:#edf4ff;background:#10192d}.moderator-report-dialog::backdrop{background:rgba(0,0,0,.7)}.moderator-report-dialog form{display:grid;gap:14px}.moderator-report-dialog h2{margin:0}.moderator-report-dialog label{display:grid;gap:7px}.moderator-report-dialog select,.moderator-report-dialog textarea{box-sizing:border-box;width:100%;padding:9px;border:1px solid rgba(131,229,232,.2);border-radius:8px;color:inherit;background:#0b1325;font:inherit}.moderator-report-dialog form>div{display:flex;justify-content:flex-end;gap:8px}.moderator-report-dialog button{min-height:40px;padding:8px 13px;border:1px solid rgba(131,229,232,.25);border-radius:8px;color:inherit;background:#17233c;font:inherit;cursor:pointer}.moderator-report-dialog [data-report-submit]{color:#07151e;background:#83e5e8;font-weight:700}.moderator-report-message{min-height:1.3em;color:#ffaaaa}.moderator-content-report{margin-top:10px;padding:8px 12px;border:1px solid rgba(131,229,232,.25);border-radius:8px;color:#c8fbfc;background:rgba(11,19,37,.8);font:inherit;cursor:pointer}.moderator-content-report:hover{border-color:#83e5e8;background:rgba(131,229,232,.12)}';
  document.head.append(style);
  let pending = null;
  const form = dialog.querySelector('form');
  const status = dialog.querySelector('.moderator-report-message');
  const reportButton = (section, id) => document.querySelector(`[data-report-section="${CSS.escape(section)}"][data-report-id="${CSS.escape(id)}"]`);
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-report-section][data-report-id]');
    if (!button) return;
    event.preventDefault();
    const section = button.dataset.reportSection, contentId = button.dataset.reportId;
    if (!['reels', 'videos', 'news'].includes(section) || !contentId) return;
    try {
      const client = await clientReady;
      const { data } = await client.auth.getSession();
      if (!data?.session) { status.textContent = 'سجّل الدخول أولاً لإرسال بلاغ.'; dialog.showModal(); return; }
      pending = { section, contentId };
      form.reset(); status.textContent = '';
      dialog.showModal();
    } catch { window.alert('تعذر التحقق من تسجيل الدخول. أعد المحاولة.'); }
  });
  dialog.querySelector('[data-report-cancel]').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!pending) { dialog.close(); return; }
    const submit = dialog.querySelector('[data-report-submit]'); submit.disabled = true; status.textContent = 'جارٍ إرسال البلاغ…'; status.style.color = '';
    try {
      const client = await clientReady;
      const reason = form.elements.reason.value;
      const details = form.elements.details.value;
      const { data, error } = await client.functions.invoke('moderator-reports', { body: { action: 'submit', section_key: pending.section, content_id: pending.contentId, reason, details } });
      if (error) {
        let message = error.message;
        try { message = (await error.context?.json?.())?.error || message; } catch { /* Keep SDK message. */ }
        throw new Error(message);
      }
      if (!data?.ok) throw new Error(data?.error || 'تعذر إرسال البلاغ.');
      status.textContent = 'تم إرسال البلاغ إلى فريق الإشراف.'; status.style.color = '#91f0be';
      setTimeout(() => { dialog.close(); pending = null; }, 800);
    } catch (error) {
      const messages = { report_already_submitted: 'سبق أن أرسلت بلاغاً مفتوحاً عن هذا المحتوى.', cannot_report_own_content: 'لا يمكنك الإبلاغ عن محتواك الشخصي.', content_not_found: 'المحتوى غير موجود أو لم يعد منشوراً.' };
      status.textContent = messages[error.message] || 'تعذر إرسال البلاغ. أعد المحاولة لاحقاً.';
    } finally { submit.disabled = false; }
  });
})();
