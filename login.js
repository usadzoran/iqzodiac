const form = document.querySelector('#login-form');
const status = document.querySelector('#login-status');
const next = new URLSearchParams(window.location.search).get('next') || (window.location.pathname.endsWith('/iqz-admin-login.html') ? './iqz-control-7f3a91c2.html' : null);
const confirmed = new URLSearchParams(window.location.search).get('confirmed');

const setStatus = (message, isError = false) => {
  status.textContent = message;
  status.style.color = isError ? '#d86b6b' : '';
};

if (confirmed === '1') setStatus('Your account was created. Confirm your email, then enter your password to log in.');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  setStatus('Signing you in…');
  try {
    const client = await window.IQZodiacSupabase.ready;
    const { data: signInData, error } = await client.auth.signInWithPassword({
      email: document.querySelector('#login-email').value.trim(),
      password: document.querySelector('#login-password').value,
    });
    if (error) throw error;
    try {
      const token = sessionStorage.getItem('iqzodiac-referral-token');
      if (token && signInData?.session) { await client.rpc('iqzodiac_finalize_referral', { p_token: token }); sessionStorage.removeItem('iqzodiac-referral-token'); }
    } catch (referralError) { console.warn('Referral attribution deferred.', referralError); }
    window.location.replace(next && next.startsWith('/') ? next : './home.html');
  } catch (error) {
    const message = String(error?.message || '').toLowerCase().includes('email not confirmed')
      ? 'Please confirm your email from the message we sent before logging in.'
      : (error?.message || 'Unable to sign in. Please check your details.');
    setStatus(message, true);
    button.disabled = false;
  }
});
