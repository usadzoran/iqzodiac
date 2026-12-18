(() => {
  'use strict';
  const pageKind = document.body.dataset.roomsKind || 'both';
  const showLive = pageKind !== 'audio';
  const showAudio = pageKind !== 'live';
  const liveList = document.querySelector('#rooms-list');
  const audioList = document.querySelector('#audio-rooms-list');
  const status = document.querySelector('#rooms-status');
  const audioStatus = document.querySelector('#audio-rooms-status');
  const categoryFilter = document.querySelector('#rooms-category-filter');
  const categoryCards = [...document.querySelectorAll('.rooms-category-card')];
  const form = document.querySelector('#audio-room-form');
  const formStatus = document.querySelector('#audio-room-form-status');
  const liveForm = document.querySelector('#live-room-form');
  const liveFormStatus = document.querySelector('#live-room-form-status');
  const liveRecoveryActions = document.querySelector('#live-room-recovery-actions');
  const liveRetryButton = document.querySelector('#live-room-retry');
  const liveCancelButton = document.querySelector('#live-room-cancel-pending');
  const liveSessionStorageKey = 'iqzodiac.pending-live-host-session';
  const liveSessionIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  let pendingLiveSession = null;
  let liveHostActionInProgress = false;
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const dateLabel = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
  let liveRooms = []; let audioRooms = [];
  let currentUserId = null;
  let autoJoinedLiveId = '';
  try {
    const saved = JSON.parse(localStorage.getItem(liveSessionStorageKey) || 'null');
    if (saved && liveSessionIdPattern.test(saved.id) && typeof saved.title === 'string') pendingLiveSession = saved;
  } catch {}
  const showLiveRecovery = () => { if (liveRecoveryActions) liveRecoveryActions.hidden = !pendingLiveSession; };
  const savePendingLiveSession = (session) => { pendingLiveSession = session; try { localStorage.setItem(liveSessionStorageKey, JSON.stringify(session)); } catch {} showLiveRecovery(); };
  const clearPendingLiveSession = () => { pendingLiveSession = null; try { localStorage.removeItem(liveSessionStorageKey); } catch {} showLiveRecovery(); };
  const explainLiveFailure = (code) => {
    if (code === 'NotAllowedError' || code === 'PermissionDeniedError' || /permission|denied/i.test(code)) return 'Camera or microphone access was denied. Allow both permissions in your browser, then retry this same broadcast.';
    if (code === 'NotFoundError' || code === 'DevicesNotFoundError') return 'A camera or microphone was not found. Connect an available device, then retry this same broadcast.';
    if (code === 'live_session_start_denied') return 'The connection and media setup succeeded, but the server could not start the broadcast. Retry this same session; no duplicate will be created.';
    if (code === 'live_host_permission_mismatch') return 'The host permission could not be verified for this session. Retry or cancel the scheduled broadcast.';
    if (code === 'auth_required') return 'Sign in again, then retry this same broadcast.';
    return 'The broadcast did not start. Check your connection and device permissions, then retry this same session or cancel it.';
  };
  window.addEventListener('iqzodiac-livekit-live-failed', (event) => {
    const detail = event.detail || {};
    if (pendingLiveSession?.id === detail.roomId && liveFormStatus) liveFormStatus.textContent = explainLiveFailure(String(detail.code || ''));
  });
  const normalizeCategory = (value) => ({ Music: 'ترفيه', Gaming: 'ترفيه', Sports: 'ترفيه', 'Beauty & Lifestyle': 'ترفيه', General: 'ترفيه', 'Talk & Advice': 'حرية الرأي', Opinion: 'حرية الرأي', Debate: 'حرية الرأي', Education: 'تكنولوجيا', Technology: 'تكنولوجيا', Tech: 'تكنولوجيا', 'حرية الرأي': 'حرية الرأي', تكنولوجيا: 'تكنولوجيا', ترفيه: 'ترفيه', '+18': '+18' }[String(value || '').trim()] || String(value || 'ترفيه').trim() || 'ترفيه');
  const groupByCategory = (rows) => rows.reduce((groups, row) => { const category = row.category || 'General'; (groups[category] ||= []).push(row); return groups; }, {});
  const renderLive = () => {
    if (!liveList) return;
    const selected = categoryFilter?.value || 'all'; const visible = selected === 'all' ? liveRooms : liveRooms.filter((room) => room.category === selected); liveList.replaceChildren();
    if (!visible.length) { liveList.innerHTML = '<p class="rooms-empty">لا توجد جلسات بث مباشر في هذه الفئة حاليًا.</p>'; return; }
    Object.entries(groupByCategory(visible)).forEach(([category, items]) => { const section = document.createElement('section'); section.className = 'rooms-category'; section.innerHTML = `<div class="rooms-category-heading"><h2>${escapeHTML(category)}</h2><span>${items.length} بث مباشر</span></div><div class="rooms-grid">${items.map((room) => `<article class="room-card"><div><div class="room-state">${room.status === 'live' ? 'مباشر الآن' : 'مجدولة'} · ${room.visibility === 'private' ? 'خاص' : 'عام'}</div><h2>${escapeHTML(room.title)}</h2><p>${escapeHTML(room.description || 'لم يضف المضيف وصفًا.')}</p></div><div class="room-meta"><span>${Number.isFinite(room.viewer_count) ? `${room.viewer_count} مشاهد` : 'العدد غير متاح'}</span><span>${escapeHTML(dateLabel(room.started_at || room.created_at))}</span></div><div class="room-actions"><button type="button" class="livekit-live-button" data-livekit-live-room-id="${escapeHTML(room.id)}" data-title="${escapeHTML(room.title)}">مشاهدة</button></div></article>`).join('')}</div>`; liveList.append(section); });
  };
  const renderAudio = () => {
    if (!audioList) return;
    const selected = categoryFilter?.value || 'all'; const visible = selected === 'all' ? audioRooms : audioRooms.filter((room) => room.category === selected); audioList.replaceChildren();
    if (!visible.length) { audioList.innerHTML = '<p class="rooms-empty">لا توجد غرف صوتية مفتوحة في هذه الفئة حاليًا.</p>'; return; }
    Object.entries(groupByCategory(visible)).forEach(([category, items]) => { const section = document.createElement('section'); section.className = 'rooms-category'; section.innerHTML = `<div class="rooms-category-heading"><h2>${escapeHTML(category)}</h2><span>${items.length} غرفة</span></div><div class="rooms-grid">${items.map((room) => { const manage = room.host_user_id === currentUserId ? '<button type="button" class="room-manage-button" data-room-id="' + escapeHTML(room.id) + '">إدارة المشاركين</button>' : ''; return `<article class="room-card audio-room-card" data-room-id="${escapeHTML(room.id)}"><div><div class="room-state">صوتي مفتوح · ${room.visibility === 'private' ? 'خاص' : 'عام'}</div><h2>${escapeHTML(room.title)}</h2><p>${escapeHTML(room.description || 'غرفة صوتية مفتوحة للنقاش.')}</p></div><div class="room-meta"><span>◉ ${Number(room.listener_count || 0)} مستمع</span><span>${escapeHTML(room.host_label || 'مضيف')}</span></div><div class="room-actions"><button type="button" class="room-join-button" data-room-id="${escapeHTML(room.id)}">انضمام</button>${manage}</div><div class="room-moderation-panel" hidden></div></article>`; }).join('')}</div>`; audioList.append(section); });
  };
  const refreshCategoryOptions = () => { const selected = categoryFilter?.value || 'all'; if (categoryFilter) { categoryFilter.replaceChildren(new Option('كل الفئات', 'all')); ['حرية الرأي', 'تكنولوجيا', 'ترفيه', '+18'].forEach((category) => categoryFilter.add(new Option(category, category))); categoryFilter.value = ['all', 'حرية الرأي', 'تكنولوجيا', 'ترفيه', '+18'].includes(selected) ? selected : 'all'; } categoryCards.forEach((card) => card.classList.toggle('is-active', card.dataset.category === (categoryFilter?.value || 'all'))); };
  const load = async () => {
    if (status) status.textContent = 'جاري الاتصال...';
    try {
      const client = await window.IQZodiacSupabase.ready; const { data: sessionData } = await client.auth.getSession(); if (!sessionData.session?.user?.id) throw new Error('auth_required'); currentUserId = sessionData.session.user.id;
      const livePromise = showLive ? client.from('vip_live_sessions').select('id,title,description,status,category,visibility,viewer_count,started_at,created_at').in('status', ['scheduled', 'live']).order('created_at', { ascending: false }).limit(100) : Promise.resolve({ data: [], error: null }); const audioPromise = showAudio ? client.from('audio_rooms').select('id,title,description,category,visibility,status,listener_count,host_user_id,created_at').eq('status', 'open').order('created_at', { ascending: false }).limit(100) : Promise.resolve({ data: [], error: null }); const [{ data: live, error: liveError }, { data: audio, error: audioError }] = await Promise.all([livePromise, audioPromise]);
      if (liveError) throw liveError; if (audioError) throw audioError;
      const hosts = [...new Set((audio || []).map((room) => room.host_user_id))]; const { data: profiles } = hosts.length ? await client.from('profiles').select('user_id,handle,display_name').in('user_id', hosts).limit(100) : { data: [] }; const profileMap = new Map((profiles || []).map((profile) => [profile.user_id, profile.handle || profile.display_name || 'مضيف']));
      liveRooms = (live || []).map((room) => ({ ...room, category: normalizeCategory(room.category) })); audioRooms = (audio || []).map((room) => ({ ...room, category: normalizeCategory(room.category), host_label: profileMap.get(room.host_user_id) || 'مضيف' }));
      refreshCategoryOptions(); renderLive(); renderAudio(); if (status) status.textContent = showLive ? `${liveRooms.length} بث · ${new Set(liveRooms.map((room) => room.category)).size} فئة` : `${audioRooms.length} غرفة مفتوحة`; if (audioStatus) audioStatus.textContent = showAudio ? `${audioRooms.length} غرفة مفتوحة` : '';
      const requestedLiveId = new URLSearchParams(window.location.search).get('live');
      if (showLive && requestedLiveId && requestedLiveId !== autoJoinedLiveId) {
        const requestedLive = liveRooms.find((item) => item.id === requestedLiveId);
        if (requestedLive && requestedLive.status === 'live') {
          autoJoinedLiveId = requestedLiveId;
          void window.IQZodiacLiveKit?.joinLive(requestedLive.id, requestedLive.title);
        }
      }
    } catch (error) { status.textContent = 'تعذر الاتصال'; if (audioStatus) audioStatus.textContent = 'تعذر الاتصال'; if (liveList) liveList.innerHTML = `<p class="rooms-error">تعذر تحميل البثوث. ${escapeHTML(error?.message || '')}</p>`; if (audioList) audioList.innerHTML = `<p class="rooms-error">تعذر تحميل الغرف الصوتية. ${escapeHTML(error?.message || '')}</p>`; }
  };
  categoryFilter?.addEventListener('change', () => { categoryCards.forEach((card) => card.classList.toggle('is-active', card.dataset.category === categoryFilter.value)); renderLive(); renderAudio(); });
  categoryCards.forEach((card) => card.addEventListener('click', () => { const value = card.dataset.category || 'all'; if (categoryFilter) categoryFilter.value = value; categoryCards.forEach((item) => item.classList.toggle('is-active', item === card)); renderLive(); renderAudio(); }));
  const actionLabel = (member) => member.removed_at ? 'استعادة' : (member.is_muted ? 'إلغاء الكتم' : 'كتم');
  const renderModerationPanel = async (room, card) => { const panel = card.querySelector('.room-moderation-panel'); if (!panel) return; panel.hidden = false; panel.innerHTML = '<p class="rooms-form-status">جاري تحميل المشاركين...</p>'; try { const client = await window.IQZodiacSupabase.ready; const { data: members, error } = await client.from('audio_room_members').select('user_id,role,is_muted,removed_at').eq('room_id', room.id).order('joined_at', { ascending: true }).limit(100); if (error) throw error; const ids = (members || []).map((member) => member.user_id); const { data: profiles } = ids.length ? await client.from('profiles').select('user_id,handle,display_name').in('user_id', ids).limit(100) : { data: [] }; const profileMap = new Map((profiles || []).map((profile) => [profile.user_id, profile.handle || profile.display_name || 'مستخدم'])); panel.innerHTML = `<div class="moderation-heading"><strong>إدارة المشاركين</strong><button type="button" class="moderation-close">إغلاق</button></div>${(members || []).map((member) => `<div class="moderation-member"><span><b>${escapeHTML(profileMap.get(member.user_id) || 'مستخدم')}</b><small>${escapeHTML(member.role)}${member.removed_at ? ' · مطرود' : ''}${member.is_muted ? ' · مكتوم' : ''}</small></span>${member.role === 'host' ? '<em>المضيف</em>' : `<button type="button" class="moderation-action" data-room-id="${escapeHTML(room.id)}" data-user-id="${escapeHTML(member.user_id)}" data-action="${member.removed_at ? 'restore' : (member.is_muted ? 'unmute' : 'mute')}">${actionLabel(member)}</button><button type="button" class="moderation-action danger" data-room-id="${escapeHTML(room.id)}" data-user-id="${escapeHTML(member.user_id)}" data-action="${member.removed_at ? 'restore' : 'remove'}">${member.removed_at ? 'استعادة' : 'طرد'}</button><button type="button" class="moderation-action" data-room-id="${escapeHTML(room.id)}" data-user-id="${escapeHTML(member.user_id)}" data-action="${member.role === 'moderator' ? 'remove_moderator' : 'appoint_moderator'}">${member.role === 'moderator' ? 'إزالة Moderator' : 'تعيين Moderator'}</button>`}</div>`).join('') || '<p>لا يوجد مشاركون بعد.</p>'}`; } catch (error) { panel.innerHTML = `<p class="rooms-error">تعذر تحميل المشاركين: ${escapeHTML(error?.message || '')}</p>`; } };
  window.addEventListener('iqzodiac-livekit-closed', (event) => { const detail = event.detail || {}; if (detail.type !== 'audio') return; if (detail.ended) { audioRooms = audioRooms.filter((room) => room.id !== detail.roomId); renderAudio(); if (audioStatus) audioStatus.textContent = `${audioRooms.length} غرفة مفتوحة`; return; } audioList?.querySelectorAll('.room-join-button').forEach((button) => { if (button.dataset.roomId === detail.roomId) { button.disabled = false; button.textContent = 'انضمام'; } }); });
  window.addEventListener('iqzodiac-live-broadcast-closed', (event) => { const detail = event.detail || {}; if (!detail.ended) return; liveRooms = liveRooms.filter((room) => room.id !== detail.roomId); renderLive(); if (status) status.textContent = `${liveRooms.length} بث · ${new Set(liveRooms.map((room) => room.category)).size} فئة`; });
  audioList?.addEventListener('click', async (event) => { const target = event.target.closest('button'); if (!target) return; const room = audioRooms.find((item) => item.id === target.dataset.roomId); if (!room) return; const card = target.closest('.audio-room-card'); if (target.classList.contains('room-join-button')) { target.disabled = true; target.textContent = 'جارٍ الاتصال...'; try { const connected = await window.IQZodiacLiveKit?.joinAudio(room.id, room.title); if (connected) target.textContent = 'متصل'; else { target.disabled = false; target.textContent = 'انضمام'; } } catch (error) { target.disabled = false; target.textContent = error?.message === 'member_removed' ? 'تمت إزالتك' : (error?.message === 'private_room_access_required' ? 'الغرفة خاصة' : 'تعذر الانضمام'); } } else if (target.classList.contains('room-manage-button')) { await renderModerationPanel(room, card); } else if (target.classList.contains('moderation-close')) { const panel = card.querySelector('.room-moderation-panel'); if (panel) panel.hidden = true; } else if (target.classList.contains('moderation-action')) { target.disabled = true; try { const client = await window.IQZodiacSupabase.ready; const { error } = await client.rpc('iqzodiac_moderate_audio_room', { p_room_id: room.id, p_target_user_id: target.dataset.userId, p_action: target.dataset.action }); if (error) throw error; await renderModerationPanel(room, card); } catch (error) { target.disabled = false; target.textContent = error?.message || '操作 فاشلة'; } } });
  form?.addEventListener('submit', async (event) => { event.preventDefault(); formStatus.textContent = 'جاري فتح الغرفة...'; const title = document.querySelector('#audio-room-title').value.trim(); const description = document.querySelector('#audio-room-description').value.trim(); const category = document.querySelector('#audio-room-category').value; const visibility = document.querySelector('#audio-room-visibility').value; const roomSettings = { max_listeners: Number(document.querySelector('#audio-room-max-listeners').value || 50), allow_chat: document.querySelector('#audio-room-chat').checked, welcome_message: document.querySelector('#audio-room-welcome').value.trim() }; try { const client = await window.IQZodiacSupabase.ready; const { error } = await client.rpc('iqzodiac_create_audio_room', { p_title: title, p_description: description, p_category: category, p_visibility: visibility, p_room_settings: roomSettings }); if (error) throw error; form.reset(); document.querySelector('#audio-room-chat').checked = true; formStatus.textContent = visibility === 'private' ? 'تم إنشاء الغرفة الخاصة بنجاح.' : 'تم فتح الغرفة داخل الفئة المحددة.'; await load(); } catch (error) { formStatus.textContent = error?.message || 'تعذر فتح الغرفة.'; } });
  const joinPendingLiveSession = async (liveSessionId = pendingLiveSession?.id, title = pendingLiveSession?.title) => {
    if (!pendingLiveSession || liveHostActionInProgress) return;
    liveHostActionInProgress = true;
    if (liveRetryButton) liveRetryButton.disabled = true;
    if (liveCancelButton) liveCancelButton.disabled = true;
    const connectingMessage = 'Connecting as host and enabling camera and microphone…';
    liveFormStatus.textContent = connectingMessage;
    try {
      const joined = await window.IQZodiacLiveKit.joinLive(liveSessionId, title);
      if (!joined) {
        if (liveFormStatus.textContent === connectingMessage) liveFormStatus.textContent = explainLiveFailure('live_connection_failed');
        return;
      }
      clearPendingLiveSession();
      liveForm.reset();
      document.querySelector('#live-room-chat').checked = true;
      liveFormStatus.textContent = 'You are live. The broadcast is now available in the live directory.';
      await load();
    } catch (error) {
      if (liveFormStatus.textContent === connectingMessage) liveFormStatus.textContent = explainLiveFailure(String(error?.message || 'live_connection_failed'));
    } finally {
      liveHostActionInProgress = false;
      if (liveRetryButton) liveRetryButton.disabled = false;
      if (liveCancelButton) liveCancelButton.disabled = false;
    }
  };
  liveForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (liveHostActionInProgress) return;
    if (pendingLiveSession) { await joinPendingLiveSession(); return; }
    const submitButton = liveForm.querySelector('button[type="submit"]');
    liveHostActionInProgress = true;
    if (submitButton) submitButton.disabled = true;
    liveFormStatus.textContent = 'Creating your broadcast…';
    const title = document.querySelector('#live-room-title').value.trim();
    const description = document.querySelector('#live-room-description').value.trim();
    const category = document.querySelector('#live-room-category').value;
    const visibility = document.querySelector('#live-room-visibility').value;
    const roomSettings = { max_viewers: Number(document.querySelector('#live-room-max-viewers').value || 100), allow_chat: document.querySelector('#live-room-chat').checked, welcome_message: document.querySelector('#live-room-welcome').value.trim() };
    try {
      const client = await window.IQZodiacSupabase.ready;
      const { data: liveSessionId, error } = await client.rpc('iqzodiac_create_live_session', { p_title: title, p_description: description, p_category: category, p_visibility: visibility, p_room_settings: roomSettings });
      if (error) throw error;
      if (typeof liveSessionId !== 'string' || !liveSessionIdPattern.test(liveSessionId)) throw new Error('invalid_live_session_id');
      savePendingLiveSession({ id: liveSessionId, title });
      liveHostActionInProgress = false;
      await joinPendingLiveSession(liveSessionId, title);
    } catch (error) {
      const code = String(error?.message || '');
      liveFormStatus.textContent = code === 'live_streaming_disabled' ? 'Live broadcasting is currently disabled by the platform.' : (code === 'vip_feature_access_denied' ? 'Live broadcasting is not enabled for this account.' : (code === 'invalid_live_session_id' ? 'The server created the broadcast but did not return a valid session ID; reload the live directory and contact support before creating another.' : (error?.message || 'Could not create the broadcast.')));
    } finally {
      liveHostActionInProgress = false;
      if (submitButton) submitButton.disabled = false;
    }
  });
  liveRetryButton?.addEventListener('click', () => { void joinPendingLiveSession(); });
  liveCancelButton?.addEventListener('click', async () => {
    if (!pendingLiveSession || liveHostActionInProgress || !window.confirm('Cancel this scheduled broadcast?')) return;
    liveHostActionInProgress = true;
    liveCancelButton.disabled = true;
    if (liveRetryButton) liveRetryButton.disabled = true;
    try {
      const client = await window.IQZodiacSupabase.ready;
      const { data, error } = await client.rpc('iqzodiac_end_live_session', { p_live_session_id: pendingLiveSession.id });
      if (error || data !== true) throw error || new Error('live_cancel_failed');
      clearPendingLiveSession();
      liveFormStatus.textContent = 'The scheduled broadcast was canceled.';
      await load();
    } catch (error) {
      liveFormStatus.textContent = error?.message || 'Could not cancel the scheduled broadcast. It remains available to retry.';
    } finally {
      liveHostActionInProgress = false;
      if (liveCancelButton) liveCancelButton.disabled = false;
      if (liveRetryButton) liveRetryButton.disabled = false;
    }
  });
  showLiveRecovery();
  load();
})();
