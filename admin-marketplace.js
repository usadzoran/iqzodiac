(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const statusNode = $('#store-market-status');
  const body = $('#store-market-body');
  const empty = $('#store-market-empty');
  let client;
  let loading = false;

  const setStatus = (message, isError = false) => {
    statusNode.textContent = message;
    statusNode.dataset.error = String(isError);
  };

  const displayPrice = (listing) => {
    if (listing.pricing_type === 'contact') return 'السعر عند التواصل';
    const amount = Number(listing.price || 0);
    const currency = listing.currency_code || 'USD';
    let formatted;
    try { formatted = new Intl.NumberFormat('ar', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount); }
    catch { formatted = `${amount.toFixed(2)} ${currency}`; }
    return `${formatted}${listing.pricing_type === 'hourly' ? ' / ساعة' : ''}`;
  };

  const displayDate = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('ar', { dateStyle: 'medium' }).format(date);
  };

  const render = (listings, categories, sellers) => {
    const categoryById = new Map(categories.map((category) => [category.id, category]));
    const sellerById = new Map(sellers.map((seller) => [seller.user_id, seller]));
    body.replaceChildren();
    empty.hidden = listings.length > 0;
    listings.forEach((listing) => {
      const category = categoryById.get(listing.category_id);
      const seller = sellerById.get(listing.seller_id);
      const row = document.createElement('tr');
      row.innerHTML = `<td><strong>${escapeHTML(listing.title)}</strong><small class="store-market-description">${escapeHTML(listing.description || '')}</small></td><td>${listing.kind === 'service' ? 'خدمة' : 'منتج'}<small>${escapeHTML(category?.name_ar || category?.name_en || 'بلا تصنيف')}</small></td><td>${escapeHTML(seller?.display_name || seller?.handle || `مستخدم ${String(listing.seller_id || '').slice(0, 8)}`)}</td><td>${escapeHTML(displayPrice(listing))}</td><td>${escapeHTML([listing.city, listing.country].filter(Boolean).join('، ') || 'غير محدد')}</td><td>${escapeHTML(displayDate(listing.created_at))}</td>`;
      body.append(row);
    });
  };

  const load = async () => {
    if (loading) return;
    loading = true;
    setStatus('جارٍ تحميل إعلانات Market النشطة…');
    empty.hidden = true;
    try {
      client ||= await window.IQZodiacSupabase.ready;
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData?.session) throw new Error('انتهت الجلسة. سجّل الدخول مجددًا.');
      const { data: access, error: accessError } = await client.rpc('iqzodiac_my_admin_panel_access');
      if (accessError) throw accessError;
      if (access?.role !== 'owner') throw new Error('هذه القائمة متاحة لمالك الموقع فقط.');

      const { data: listings, error } = await client.from('marketplace_listings')
        .select('id,seller_id,kind,title,description,category_id,price,currency_code,pricing_type,country,city,created_at')
        .eq('status', 'active').is('deleted_at', null)
        .order('created_at', { ascending: false }).limit(200);
      if (error) throw error;
      const rows = listings || [];
      const categoryIds = [...new Set(rows.map((row) => row.category_id).filter(Boolean))];
      const sellerIds = [...new Set(rows.map((row) => row.seller_id).filter(Boolean))];
      const [categoryResult, sellerResult] = await Promise.all([
        categoryIds.length ? client.from('marketplace_categories').select('id,name_en,name_ar').in('id', categoryIds).limit(200) : Promise.resolve({ data: [] }),
        sellerIds.length ? client.from('profiles').select('user_id,display_name,handle').in('user_id', sellerIds).limit(200) : Promise.resolve({ data: [] }),
      ]);
      render(rows, categoryResult.data || [], sellerResult.data || []);
      setStatus(rows.length ? `عدد الإعلانات النشطة الظاهرة في Market: ${rows.length}.` : 'لا توجد إعلانات نشطة في Market حاليًا.');
    } catch (error) {
      body.replaceChildren();
      empty.hidden = true;
      setStatus(error?.message || 'تعذر تحميل إعلانات Market. حاول مجددًا.', true);
    } finally {
      loading = false;
    }
  };

  $('#store-market-refresh')?.addEventListener('click', () => void load());
  document.addEventListener('iqz:admin-section-panel-open', (event) => {
    if (event.detail?.key === 'marketplace') void load();
  });
})();
