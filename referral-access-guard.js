(() => {
  'use strict';

  const pageToSection = {
    'index.html': 'home', 'home.html': 'home', 'match.html': 'match', 'daily.html': 'daily',
    'discover.html': 'discover', 'marketplace.html': 'marketplace', 'gift-store.html': 'marketplace',
    'reel.html': 'reels', 'reel-profile.html': 'reels', 'videos.html': 'videos',
    'profile.html': 'profile', 'audio-rooms.html': 'audio_rooms', 'rooms.html': 'audio_rooms',
    'live.html': 'live', 'vip-live.html': 'live', 'vip.html': 'live', 'youtube.html': 'youtube',
    'movies.html': 'movies', 'news.html': 'news', 'messages.html': 'messages',
    'wallet.html': 'profile', 'discovery-profile.html': 'discovery_profile',
  };
  const routeForSection = {
    home: './home.html', match: './match.html', daily: './daily.html', discover: './discover.html',
    marketplace: './marketplace.html', reels: './reel.html', videos: './videos.html', profile: './profile.html',
    audio_rooms: './audio-rooms.html', live: './live.html', youtube: './youtube.html', movies: './movies.html',
    news: './news.html', messages: './messages.html', vault: './discover.html?section=vault',
    discovery_profile: './discovery-profile.html',
  };

  const sectionForUrl = (value) => {
    let url;
    try { url = value instanceof URL ? value : new URL(value, window.location.href); } catch { return null; }
    if (url.origin !== window.location.origin) return null;
    const file = url.pathname.split('/').filter(Boolean).pop() || 'index.html';
    if (file === 'discover.html' && (url.searchParams.get('section') === 'vault' || url.hash === '#vault')) return 'vault';
    return pageToSection[file] || null;
  };

  const sectionForLocation = () => sectionForUrl(window.location.href);
  const showAccessFailure = () => {
    document.body.replaceChildren();
    const message = document.createElement('main');
    message.className = 'referral-access-denied';
    message.style.cssText = 'min-height:100vh;display:grid;place-content:center;justify-items:center;gap:10px;padding:24px;background:#07111f;color:#f5f7fb;text-align:center;font:16px/1.6 system-ui,sans-serif';
    const heading = document.createElement('h1');
    heading.textContent = 'تعذر التحقق من صلاحية الوصول';
    const text = document.createElement('p');
    text.textContent = 'لم نعرض محتوى الصفحة لحين التحقق من الأذونات. أعد تحميل الصفحة بعد التأكد من اتصالك بالإنترنت.';
    const reload = document.createElement('button');
    reload.type = 'button';
    reload.textContent = 'إعادة المحاولة';
    reload.style.cssText = 'padding:10px 16px;border:0;border-radius:10px;background:#51c9b3;color:#07111f;font:inherit;font-weight:700;cursor:pointer';
    reload.addEventListener('click', () => window.location.reload());
    message.append(heading, text, reload);
    document.body.append(message);
  };
  const removeLinkOrFeature = (anchor) => {
    const card = anchor.closest('.discover-card, .section-card, [data-discover-section-card]');
    if (card) { card.remove(); return; }
    const listItem = anchor.closest('li');
    if (listItem && listItem.parentElement?.tagName === 'UL') { listItem.remove(); return; }
    anchor.remove();
  };

  const run = async () => {
    try {
      if (!window.IQZodiacSupabase?.ready) { showAccessFailure(); return; }
      const client = await window.IQZodiacSupabase.ready;
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) { showAccessFailure(); return; }
      if (!sessionData?.session) return;
      const { data, error } = await client.rpc('iqzodiac_my_section_access');
      if (error || typeof data?.restricted !== 'boolean' || !Array.isArray(data.sections)) { showAccessFailure(); return; }
      if (!data.restricted) return;

      const allowed = new Set(Array.isArray(data.sections) ? data.sections : []);
      const prune = (root = document) => {
        root.querySelectorAll?.('a[href]').forEach((anchor) => {
          const section = sectionForUrl(anchor.href);
          if (section && !allowed.has(section)) removeLinkOrFeature(anchor);
        });
        if (!allowed.has('vault')) document.querySelector('#vault-card')?.remove();
        if (sectionForLocation() === 'vault' && !allowed.has('discover')) {
          document.querySelectorAll('.discover-card').forEach((card) => { if (card.id !== 'vault-card') card.remove(); });
        }
      };
      prune();
      const observer = new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          if (node.matches?.('a[href]')) {
            const section = sectionForUrl(node.href);
            if (section && !allowed.has(section)) removeLinkOrFeature(node);
          }
          prune(node);
        }
      })));
      observer.observe(document.body, { childList: true, subtree: true });

      const current = sectionForLocation();
      if (current && !allowed.has(current)) {
        const destination = [...allowed].map((section) => routeForSection[section]).find(Boolean);
        if (destination) window.location.replace(destination);
        else {
          document.body.replaceChildren();
          const message = document.createElement('main');
          message.className = 'referral-access-denied';
          const heading = document.createElement('h1');
          heading.textContent = 'هذا القسم غير متاح لهذا الرابط';
          const text = document.createElement('p');
          text.textContent = 'يمكنك فتح أحد الأقسام التي منحها لك صاحب الدعوة.';
          message.append(heading, text);
          document.body.append(message);
        }
      }
    } catch (error) {
      console.warn('Referral section access could not be checked.', error);
      showAccessFailure();
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => void run(), { once: true });
  else void run();
})();
