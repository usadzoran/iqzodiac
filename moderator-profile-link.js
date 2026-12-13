(() => {
  'use strict';
  const link = document.querySelector('#profile-moderator-link');
  if (!link || !window.IQZodiacSupabase?.ready) return;
  void (async () => {
    try {
      const client = await window.IQZodiacSupabase.ready;
      const { data: sessionData } = await client.auth.getSession();
      if (!sessionData?.session) return;
      const { data, error } = await client.rpc('iqzodiac_my_admin_panel_access');
      if (error || data?.role !== 'moderator') return;
      const sections = data.sections || {};
      const hasSections = Object.values(sections).some((scope) => scope && Object.values(scope).some(Boolean));
      if (!hasSections) return;
      link.hidden = false;
    } catch { /* Keep the profile usable if permissions cannot be checked. */ }
  })();
})();
