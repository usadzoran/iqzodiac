const form = document.querySelector('#login-form');
const status = document.querySelector('#login-status');
const params = new URLSearchParams(window.location.search);
const next = params.get('next') || null;
const confirmed = params.get('confirmed');
const referralFromUrl = params.get('ref') || '';

const setStatus = (message, isError = false) => {
  status.textContent = message;
  status.style.color = isError ? '#d86b6b' : '';
};

if (referralFromUrl) {
  try { sessionStorage.setItem('iqzodiac-referral-token', referralFromUrl); } catch { /* User metadata remains available after confirmation. */ }
}

if (confirmed === '1') setStatus('Your account was created. Confirm your email, then log in; any referral invitation will be applied automatically.');

const referralMessages = {
  confirmed: 'Referral confirmed. The sections chosen by the site owner are now active.',
  already_linked: 'Signed in. This account is already connected to a referral.',
  invalid: 'Signed in, but this referral link is invalid. Ask the site owner for a new link.',
  unavailable: 'Signed in, but this referral link is no longer active. Ask the site owner for a new link.',
  full: 'Signed in, but this referral link has already been used. Ask the site owner for a new link.',
};

const finishReferral = async (client, user) => {
  let storedToken = '';
  try { storedToken = sessionStorage.getItem('iqzodiac-referral-token') || ''; } catch { /* Continue with URL or account metadata. */ }
  const token = referralFromUrl || storedToken || String(user?.user_metadata?.iqzodiac_referral_token || '');
  if (!token) return null;

  try {
    const { data, error } = await client.rpc('iqzodiac_finalize_referral', { p_token: token });
    if (error) throw error;
    const result = data || { status: 'unknown' };
    if (['confirmed', 'already_linked', 'invalid', 'unavailable', 'full'].includes(result.status)) {
      try { sessionStorage.removeItem('iqzodiac-referral-token'); } catch { /* Ignore unavailable storage. */ }
      if (user?.user_metadata?.iqzodiac_referral_token === token) {
        try { await client.auth.updateUser({ data: { iqzodiac_referral_token: null } }); } catch { /* Link processing already succeeded; metadata cleanup is best effort. */ }
      }
    }
    return { ...result, message: referralMessages[result.status] || '' };
  } catch (error) {
    console.warn('Referral attribution deferred; the invitation token was retained for retry.', error);
    return { status: 'deferred', message: 'Signed in, but the referral could not be processed right now. The invitation will be retried the next time you log in.', error: true };
  }
};

const completeConfirmedSession = async () => {
  if (confirmed !== '1') return;
  try {
    const client = await window.IQZodiacSupabase.ready;
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (!data?.session) return;
    const referral = await finishReferral(client, data.session.user);
    if (referral?.message) setStatus(referral.message, Boolean(referral.error));
    window.setTimeout(() => window.location.replace('./discovery-profile.html?welcome=1'), referral?.error ? 1800 : 350);
  } catch (error) {
    console.warn('Confirmed account session could not be restored.', error);
  }
};
void completeConfirmedSession();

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

    const referral = await finishReferral(client, signInData?.user || signInData?.session?.user);
    if (referral?.message) setStatus(referral.message, Boolean(referral.error));
    const destination = next && next.startsWith('/') ? next : './home.html';
    window.setTimeout(() => window.location.replace(destination), referral?.error ? 1800 : 350);
  } catch (error) {
    const message = String(error?.message || '').toLowerCase().includes('email not confirmed')
      ? 'Please confirm your email from the message we sent before logging in.'
      : (error?.message || 'Unable to sign in. Please check your details.');
    setStatus(message, true);
    button.disabled = false;
  }
});
