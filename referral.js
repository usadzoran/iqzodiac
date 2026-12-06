(() => {
  'use strict';
  const root = document.querySelector('#referral-card');
  if (!root) return;
  const status = document.querySelector('#referral-status');
  const linkInput = document.querySelector('#referral-link');
  const count = document.querySelector('#referral-count');
  const list = document.querySelector('#referral-invitees');
  const canvas = document.querySelector('#referral-qr');
  let dashboard = null;
  const setStatus = (text, error = false) => { status.textContent = text; status.dataset.error = error ? 'true' : 'false'; };
  const origin = () => new URL('./signup.html', window.location.href).href;
  const referralUrl = (token) => `${origin()}?ref=${encodeURIComponent(token)}`;
  const render = () => {
    const link = dashboard?.link;
    if (!link) return;
    const url = referralUrl(link.token);
    linkInput.value = url;
    count.textContent = String(link.signup_count || 0);
    list.innerHTML = (dashboard.invitees || []).length ? dashboard.invitees.map((item) => `<li><strong>${escapeHtml(item.display_name || 'Member')}</strong><span>${item.status === 'confirmed' ? 'Confirmed' : 'Pending'} · ${new Intl.DateTimeFormat(undefined,{dateStyle:'medium'}).format(new Date(item.confirmed_at || item.created_at))}</span></li>`).join('') : '<li class="referral-empty">No invitations yet.</li>';
    if (window.QRCode?.toCanvas) window.QRCode.toCanvas(canvas, url, { width: 180, margin: 1, color: { dark: '#102542', light: '#ffffff' } }, (error) => { if (error) console.warn(error); });
  };
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const load = async () => {
    try { const client = await window.IQZodiacSupabase.ready; const { data, error } = await client.rpc('iqzodiac_get_my_referral_dashboard'); if (error) throw error; dashboard = data; render(); }
    catch (error) { setStatus(error.message || 'Unable to load your referral link.', true); }
  };
  document.querySelector('#referral-copy')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(linkInput.value); setStatus('Referral link copied.'); } catch { linkInput.select(); document.execCommand('copy'); setStatus('Referral link copied.'); } });
  document.querySelector('#referral-share')?.addEventListener('click', async () => { const data = { title: 'Invite friends to IQZodiac', text: 'Join me on IQZodiac.', url: linkInput.value }; try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(linkInput.value); setStatus('Sharing is not available; link copied instead.'); } } catch (error) { if (error?.name !== 'AbortError') setStatus('Unable to share this link.', true); } });
  load();
})();
