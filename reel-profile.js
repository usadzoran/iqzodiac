(() => {
  'use strict';
  const grid = document.getElementById('profile-reel-grid');
  const status = document.getElementById('profile-status');
  const archiveToggle = document.getElementById('profile-archive-toggle');
  const heading = document.getElementById('published-reels-title');
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const initials = (value) => String(value || 'Orbit Member').replace(/^@/, '').split(/[\s_-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'OM';
  const formatDate = (value) => { try { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value)); } catch { return ''; } };
  const clientReady = () => window.IQZodiacSupabase?.ready;
  const shareUrl = (row) => new URL(`./reel.html?reel=${encodeURIComponent(row.id)}`, document.baseURI).href;
  const isArabic = () => document.documentElement.lang === 'ar';
  let mediaClient = null;
  let profileRows = [];
  let canManage = false;
  let ownerId = '';
  let showingArchive = false;

  const localizeOwnerActions = () => {
    grid.querySelectorAll('[data-profile-action]').forEach((button) => {
      const action = button.dataset.profileAction;
      const labels = isArabic()
        ? { archive: 'إخفاء مؤقتًا', restore: 'استعادة', delete: 'حذف نهائيًا' }
        : { archive: 'Hide temporarily', restore: 'Restore', delete: 'Delete permanently' };
      const accessible = isArabic()
        ? { archive: 'إخفاء الـ Reel مؤقتًا في الأرشيف', restore: 'استعادة الـ Reel من الأرشيف', delete: 'حذف الـ Reel نهائيًا' }
        : { archive: 'Hide Reel temporarily in archive', restore: 'Restore Reel from archive', delete: 'Delete Reel permanently' };
      button.textContent = labels[action] || action;
      button.setAttribute('aria-label', accessible[action] || action);
    });
    if (archiveToggle) archiveToggle.textContent = isArabic()
      ? (showingArchive ? 'عرض المنشور' : 'عرض الأرشيف')
      : (showingArchive ? 'Show published' : 'View archive');
  };
  document.addEventListener('iqzodiac:languagechange', localizeOwnerActions);

  const lazyVideos = new IntersectionObserver((entries, observer) => {
    entries.forEach(async (entry) => {
      if (!entry.isIntersecting) return;
      const video = entry.target;
      observer.unobserve(video);
      if (!video.dataset.path || !mediaClient) return;
      try {
        const { data, error } = await mediaClient.storage.from('iqzodiac-media').createSignedUrl(video.dataset.path, 900);
        if (error) throw error;
        if (data?.signedUrl) { video.src = data.signedUrl; video.removeAttribute('data-path'); }
      } catch { video.closest('.profile-reel-card')?.classList.add('media-unavailable'); }
    });
  }, { rootMargin: '240px 0px' });

  const setProfile = (profile) => {
    const name = profile?.display_name || profile?.handle || 'Orbit Member';
    document.getElementById('member-name').textContent = name;
    document.getElementById('member-handle').textContent = profile?.handle || '@orbit-member';
    document.getElementById('member-avatar').textContent = initials(name);
  };

  const updateStats = () => {
    const published = profileRows.filter((row) => !row.is_archived);
    document.getElementById('reel-total').textContent = published.length;
    document.getElementById('reel-likes-total').textContent = published.reduce((sum, row) => sum + Number(row.like_count || 0), 0);
    document.getElementById('reel-views-total').textContent = published.reduce((sum, row) => sum + Number(row.view_count || 0), 0);
    document.getElementById('reel-comments-total').textContent = published.reduce((sum, row) => sum + Number(row.comment_count || 0), 0);
  };

  const openShareMenu = (card, row) => {
    const existing = card.querySelector('.profile-share-menu');
    if (existing) { existing.remove(); return; }
    const url = shareUrl(row);
    const text = 'Watch this Reel on IQZodiac';
    const menu = document.createElement('div');
    menu.className = 'profile-share-menu';
    menu.setAttribute('role', 'menu');
    const options = [
      ['WhatsApp', `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`],
      ['Telegram', `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`],
      ['X', `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`],
      ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`],
    ];
    options.forEach(([label, href]) => {
      const link = document.createElement('a');
      link.className = 'profile-share-option'; link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = label; menu.append(link);
    });
    const copy = document.createElement('button');
    copy.className = 'profile-share-option'; copy.type = 'button'; copy.textContent = 'Copy link';
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); status.textContent = 'Link copied.'; }
      catch { window.prompt('Copy Reel link', url); }
      menu.remove();
    });
    menu.append(copy);
    card.append(menu);
  };

  const shareReel = async (card, row) => {
    const url = shareUrl(row);
    if (navigator.share) {
      try { await navigator.share({ title: 'Share this Reel', text: 'Watch this Reel on IQZodiac', url }); return; }
      catch (error) { if (error?.name === 'AbortError') return; }
    }
    openShareMenu(card, row);
  };

  const setArchiveState = async (row, archived, button) => {
    if (!canManage || row.author_id !== ownerId) return;
    if (archived) {
      const confirmText = isArabic()
        ? 'إخفاء هذا الـ Reel من ملفك والتغذية العامة؟ يمكنك استعادته لاحقًا من الأرشيف.'
        : 'Hide this Reel from your profile and the public feed? You can restore it later from your archive.';
      if (!window.confirm(confirmText)) return;
    }
    button.disabled = true;
    try {
      const { data, error } = await mediaClient.from('reels')
        .update({ is_archived: archived })
        .eq('id', row.id)
        .eq('author_id', ownerId)
        .select('id,is_archived')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('reel_not_updated');
      row.is_archived = archived;
      renderCurrentView();
      status.textContent = isArabic()
        ? (archived ? 'تمت أرشفة الـ Reel ويمكنك استعادته لاحقًا.' : 'تمت استعادة الـ Reel إلى Reels المنشورة.')
        : (archived ? 'Reel archived. You can restore it later.' : 'Reel restored to published Reels.');
    } catch (error) {
      console.warn('Reel archive state could not be changed.', error);
      button.disabled = false;
      status.textContent = isArabic()
        ? (archived ? 'تعذّرت أرشفة الـ Reel. حاول مجددًا.' : 'تعذّرت استعادة الـ Reel. حاول مجددًا.')
        : (archived ? 'Could not archive this Reel. Please try again.' : 'Could not restore this Reel. Please try again.');
    }
  };

  const deleteReel = async (row, button) => {
    if (!canManage || row.author_id !== ownerId) return;
    const confirmText = isArabic() ? 'هل تريد حذف هذا الـ Reel نهائيًا؟' : 'Delete this Reel permanently?';
    if (!window.confirm(confirmText)) return;
    button.disabled = true;
    try {
      const { error } = await mediaClient.from('reels').delete().eq('id', row.id).eq('author_id', ownerId);
      if (error) throw error;
      try {
        const { error: storageError } = await mediaClient.storage.from('iqzodiac-media').remove([row.media_path]);
        if (storageError) console.warn('Deleted Reel media could not be removed from storage.', storageError);
      } catch (storageError) { console.warn('Deleted Reel media could not be removed from storage.', storageError); }
      profileRows = profileRows.filter((item) => item.id !== row.id);
      renderCurrentView();
      status.textContent = isArabic() ? 'تم حذف الـ Reel نهائيًا.' : 'Reel permanently deleted.';
    } catch (error) {
      console.warn('Profile Reel could not be deleted.', error);
      button.disabled = false;
      status.textContent = isArabic() ? 'تعذّر حذف الـ Reel. حاول مجددًا.' : 'Could not delete this Reel. Please try again.';
    }
  };

  const makeActionButton = (action, className, label, onClick) => {
    const button = document.createElement('button');
    button.className = className;
    button.type = 'button';
    button.dataset.profileAction = action;
    button.textContent = label;
    button.addEventListener('click', () => { void onClick(button); });
    return button;
  };

  const makeCard = (row) => {
    const card = document.createElement('article');
    card.className = `profile-reel-card${row.is_archived ? ' is-archived' : ''}`;
    const video = document.createElement('video');
    video.controls = true; video.playsInline = true; video.preload = 'none'; video.muted = true; video.dataset.path = row.media_path;
    video.setAttribute('aria-label', row.is_archived ? 'Archived Reel' : 'Published Reel');
    const copy = document.createElement('div');
    copy.className = 'profile-reel-card-copy';
    const archivedLabel = row.is_archived ? (isArabic() ? ' · مؤرشف' : ' · Archived') : '';
    copy.innerHTML = `<p class="profile-reel-date">${escapeHTML(formatDate(row.created_at))} · ${Number(row.duration_seconds || 0).toFixed(0)}s · ${Number(row.like_count || 0)} likes · ${Number(row.view_count || 0)} views · ${Number(row.comment_count || 0)} comments${archivedLabel}</p>${row.caption ? `<p class="profile-reel-caption">${escapeHTML(row.caption)}</p>` : ''}`;
    const actions = document.createElement('div');
    actions.className = 'profile-reel-actions';
    if (!row.is_archived) {
      const share = document.createElement('button');
      share.className = 'profile-reel-share'; share.type = 'button'; share.textContent = '↗ Share';
      share.addEventListener('click', () => { void shareReel(card, row); });
      actions.append(share);
    }
    if (canManage) {
      if (row.is_archived) {
        actions.append(makeActionButton('restore', 'profile-reel-restore', isArabic() ? 'استعادة' : 'Restore', (button) => setArchiveState(row, false, button)));
      } else {
        actions.append(makeActionButton('archive', 'profile-reel-archive', isArabic() ? 'أرشفة' : 'Archive', (button) => setArchiveState(row, true, button)));
      }
      actions.append(makeActionButton('delete', 'profile-reel-delete', isArabic() ? 'حذف' : 'Delete', (button) => deleteReel(row, button)));
    }
    copy.append(actions);
    card.append(video, copy);
    lazyVideos.observe(video);
    return card;
  };

  function renderCurrentView() {
    const visibleRows = profileRows.filter((row) => Boolean(row.is_archived) === showingArchive);
    const ownerActionsNote = document.getElementById('profile-owner-actions-note');
    if (ownerActionsNote) {
      ownerActionsNote.hidden = !canManage;
      ownerActionsNote.textContent = isArabic()
        ? 'هذا ملفك: استخدم «إخفاء مؤقتًا» لإزالة الـ Reel من ملفك والتغذية، أو «حذف نهائيًا» لإزالته.'
        : 'This is your profile: choose “Hide temporarily” to remove a Reel from your profile and feed, or “Delete permanently” to remove it.';
    }
    updateStats();
    if (heading) heading.textContent = isArabic() ? (showingArchive ? 'Reels المؤرشفة' : 'Reels المنشورة') : (showingArchive ? 'Archived Reels' : 'Published Reels');
    if (archiveToggle) {
      archiveToggle.hidden = !canManage;
      archiveToggle.setAttribute('aria-pressed', String(showingArchive));
    }
    grid.replaceChildren();
    if (!visibleRows.length) {
      const empty = document.createElement('p');
      empty.className = 'profile-reel-empty';
      empty.textContent = isArabic()
        ? (showingArchive ? 'لا توجد Reels مؤرشفة.' : 'لا توجد Reels منشورة بعد.')
        : (showingArchive ? 'No archived Reels.' : 'No published Reels yet.');
      grid.append(empty);
    } else visibleRows.forEach((row) => grid.append(makeCard(row)));
    const countLabel = isArabic() ? (visibleRows.length === 1 ? 'Reel' : 'Reels') : (visibleRows.length === 1 ? 'Reel' : 'Reels');
    status.textContent = `${visibleRows.length} ${countLabel}`;
    localizeOwnerActions();
  }

  archiveToggle?.addEventListener('click', () => {
    showingArchive = !showingArchive;
    renderCurrentView();
  });

  const loadProfile = async () => {
    try {
      const client = await clientReady();
      mediaClient = client;
      const { data: authData, error: authError } = await client.auth.getUser();
      if (authError) throw authError;
      const sessionUserId = authData.user?.id || '';
      const userId = new URLSearchParams(window.location.search).get('user') || sessionUserId;
      if (!userId) throw new Error('no-user');
      canManage = userId === sessionUserId;
      ownerId = userId;
      const reelsQuery = client.from('reels')
        .select('id,author_id,caption,media_path,duration_seconds,created_at,is_archived')
        .eq('author_id', userId)
        .eq('status', 'published')
        .order('created_at', { ascending: false })
        .limit(100);
      if (!canManage) reelsQuery.eq('is_archived', false);
      const [{ data: profile }, { data: reels, error }] = await Promise.all([
        client.from('profiles').select('user_id,display_name,handle').eq('user_id', userId).maybeSingle(),
        reelsQuery,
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
      if (ids.length) {
        const result = await client.rpc('get_reel_feed_metrics', { p_reel_ids: ids });
        if (result.error) throw result.error;
        metrics = result.data || [];
      }
      const metricsById = new Map(metrics.map((row) => [row.reel_id, row]));
      profileRows = (reels || []).map((row) => {
        const metric = metricsById.get(row.id) || {};
        return { ...row, like_count: metric.like_count || 0, view_count: metric.view_count || 0, comment_count: metric.comment_count || 0 };
      });
      renderCurrentView();
    } catch (error) {
      console.warn('Reel profile could not be loaded.', error);
      status.textContent = isArabic() ? 'غير متاح' : 'Unavailable';
      grid.innerHTML = `<p class="profile-reel-empty">${isArabic() ? 'تعذّر تحميل هذا الملف الآن.' : 'This profile could not be loaded right now.'}</p>`;
    }
  };

  void loadProfile();
})();
