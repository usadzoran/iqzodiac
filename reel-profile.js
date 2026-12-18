(() => {
  'use strict';
  const grid = document.getElementById('profile-reel-grid');
  const status = document.getElementById('profile-status');
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const initials = (value) => String(value || 'Orbit Member').replace(/^@/, '').split(/[\s_-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'OM';
  const formatDate = (value) => { try { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value)); } catch { return ''; } };
  const clientReady = () => window.IQZodiacSupabase?.ready;
  const shareUrl = (row) => new URL(`./reel.html?reel=${encodeURIComponent(row.id)}`, document.baseURI).href;
  const openShareMenu = (card, row) => {
    const existing = card.querySelector('.profile-share-menu'); if (existing) { existing.remove(); return; }
    const url = shareUrl(row); const text = 'Watch this Reel on IQZodiac';
    const menu = document.createElement('div'); menu.className = 'profile-share-menu'; menu.setAttribute('role', 'menu');
    const options = [
      ['WhatsApp', `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`],
      ['Telegram', `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`],
      ['X', `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`],
      ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`],
    ];
    options.forEach(([label, href]) => { const link = document.createElement('a'); link.className = 'profile-share-option'; link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = label; menu.append(link); });
    const copy = document.createElement('button'); copy.className = 'profile-share-option'; copy.type = 'button'; copy.textContent = 'Copy link'; copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(url); status.textContent = 'Link copied.'; } catch { window.prompt('Copy Reel link', url); } menu.remove(); }); menu.append(copy); card.append(menu);
  };
  const shareReel = async (card, row) => { const url = shareUrl(row); if (navigator.share) { try { await navigator.share({ title: 'Share this Reel', text: 'Watch this Reel on IQZodiac', url }); return; } catch (error) { if (error?.name === 'AbortError') return; } } openShareMenu(card, row); };
  const isArabic = () => document.documentElement.lang === 'ar';
  const localizeOwnerActions = () => grid.querySelectorAll('.profile-reel-delete').forEach((button) => { button.textContent = isArabic() ? 'حذف' : 'Delete'; button.setAttribute('aria-label', isArabic() ? 'حذف الـ Reel' : 'Delete Reel'); });
  document.addEventListener('iqzodiac:languagechange', localizeOwnerActions);
  let mediaClient = null;
  const lazyVideos = new IntersectionObserver((entries, observer) => { entries.forEach(async (entry) => { if (!entry.isIntersecting) return; const video = entry.target; observer.unobserve(video); if (!video.dataset.path || !mediaClient) return; try { const { data, error } = await mediaClient.storage.from('iqzodiac-media').createSignedUrl(video.dataset.path, 900); if (error) throw error; if (data?.signedUrl) { video.src = data.signedUrl; video.removeAttribute('data-path'); } } catch { video.closest('.profile-reel-card')?.classList.add('media-unavailable'); } }); }, { rootMargin: '240px 0px' });

  const setProfile = (profile) => { const name = profile?.display_name || profile?.handle || 'Orbit Member'; document.getElementById('member-name').textContent = name; document.getElementById('member-handle').textContent = profile?.handle || '@orbit-member'; document.getElementById('member-avatar').textContent = initials(name); };
  const render = async (rows, client, canManage, ownerId) => {
    grid.replaceChildren();
    let profileRows = [...rows];
    const updateStats = () => {
      document.getElementById('reel-total').textContent = profileRows.length;
      document.getElementById('reel-likes-total').textContent = profileRows.reduce((sum, row) => sum + Number(row.like_count || 0), 0);
      document.getElementById('reel-views-total').textContent = profileRows.reduce((sum, row) => sum + Number(row.view_count || 0), 0);
      document.getElementById('reel-comments-total').textContent = profileRows.reduce((sum, row) => sum + Number(row.comment_count || 0), 0);
    };
    updateStats();
    status.textContent = `${profileRows.length} ${profileRows.length === 1 ? 'Reel' : 'Reels'}`;
    if (!profileRows.length) { grid.innerHTML = '<p class="profile-reel-empty">No published Reels yet.</p>'; return; }
    profileRows.forEach((row) => {
      const card = document.createElement('article');
      card.className = 'profile-reel-card';
      const video = document.createElement('video');
      video.controls = true; video.playsInline = true; video.preload = 'none'; video.muted = true; video.dataset.path = row.media_path;
      video.setAttribute('aria-label', 'Published Reel');
      const copy = document.createElement('div');
      copy.className = 'profile-reel-card-copy';
      copy.innerHTML = `<p class="profile-reel-date">${escapeHTML(formatDate(row.created_at))} · ${Number(row.duration_seconds || 0).toFixed(0)}s · ${Number(row.like_count || 0)} likes · ${Number(row.view_count || 0)} views · ${Number(row.comment_count || 0)} comments</p>${row.caption ? `<p class="profile-reel-caption">${escapeHTML(row.caption)}</p>` : ''}`;
      const actions = document.createElement('div');
      actions.className = 'profile-reel-actions';
      const share = document.createElement('button');
      share.className = 'profile-reel-share'; share.type = 'button'; share.textContent = '↗ Share';
      share.addEventListener('click', () => { void shareReel(card, row); });
      actions.append(share);
      if (canManage) {
        const remove = document.createElement('button');
        remove.className = 'profile-reel-delete'; remove.type = 'button'; remove.dataset.profileReelDelete = 'true';
        remove.textContent = isArabic() ? 'حذف' : 'Delete';
        remove.setAttribute('aria-label', isArabic() ? 'حذف الـ Reel' : 'Delete Reel');
        remove.addEventListener('click', async () => {
          const ar = isArabic();
          const confirmText = ar ? 'هل تريد حذف هذا الـ Reel نهائيًا؟' : 'Delete this Reel permanently?';
          if (!window.confirm(confirmText)) return;
          remove.disabled = true;
          try {
            const { error } = await client.from('reels').delete().eq('id', row.id).eq('author_id', ownerId);
            if (error) throw error;
            try {
              const { error: storageError } = await client.storage.from('iqzodiac-media').remove([row.media_path]);
              if (storageError) console.warn('Deleted Reel media could not be removed from storage.', storageError);
            } catch (storageError) { console.warn('Deleted Reel media could not be removed from storage.', storageError); }
            profileRows = profileRows.filter((item) => item.id !== row.id);
            card.remove();
            updateStats();
            status.textContent = ar ? 'تم حذف الـ Reel.' : 'Reel deleted.';
            if (!profileRows.length) grid.innerHTML = `<p class="profile-reel-empty">${ar ? 'لا توجد Reels منشورة بعد.' : 'No published Reels yet.'}</p>`;
          } catch (error) {
            console.warn('Profile Reel could not be deleted.', error);
            remove.disabled = false;
            status.textContent = ar ? 'تعذّر حذف الـ Reel. حاول مجددًا.' : 'Could not delete this Reel. Please try again.';
          }
        });
        actions.append(remove);
      }
      copy.append(actions);
      card.append(video, copy);
      grid.append(card);
      lazyVideos.observe(video);
    });
    localizeOwnerActions();
  };

  (async () => {
    try {
      const client = await clientReady();
      mediaClient = client;
      const { data: sessionData } = await client.auth.getSession();
      const sessionUserId = sessionData.session?.user?.id || '';
      const userId = new URLSearchParams(window.location.search).get('user') || sessionUserId;
      if (!userId) throw new Error('no-user');
      const [{ data: profile }, { data: reels, error }] = await Promise.all([
        client.from('profiles').select('user_id,display_name,handle').eq('user_id', userId).maybeSingle(),
        client.from('reels').select('id,caption,media_path,duration_seconds,created_at').eq('author_id', userId).order('created_at', { ascending: false }).limit(24),
      ]);
      if (error) throw error;
      setProfile(profile);
      try {
        const publicBodyModel = await window.IQZodiacBody3DData?.getVisibleModel(userId);
        if (publicBodyModel) {
          const bodySection = document.getElementById('public-body3d');
          bodySection.hidden = false;
          await window.IQZodiacBody3DViewer?.mount(document.getElementById('public-body3d-viewer'), publicBodyModel.id, { owner: false });
        }
      } catch (bodyError) { console.warn('Public 3D body model is unavailable.', bodyError); }
      const ids = (reels || []).map((row) => row.id);
      let metrics = [];
      if (ids.length) { const result = await client.rpc('get_reel_feed_metrics', { p_reel_ids: ids }); if (result.error) throw result.error; metrics = result.data || []; }
      const metricsById = new Map(metrics.map((row) => [row.reel_id, row]));
      await render((reels || []).map((row) => { const metric = metricsById.get(row.id) || {}; return { ...row, like_count: metric.like_count || 0, view_count: metric.view_count || 0, comment_count: metric.comment_count || 0 }; }), client, userId === sessionUserId, userId);
    } catch (error) { console.warn('Reel profile could not be loaded.', error); status.textContent = 'Unavailable'; grid.innerHTML = '<p class="profile-reel-empty">This profile could not be loaded right now.</p>'; }
  })();
})();
