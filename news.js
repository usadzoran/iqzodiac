(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const list = $('#news-list'), status = $('#news-status'), category = $('#news-category'), sort = $('#news-sort'), search = $('#news-search');
  const escapeHTML = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('ar', {dateStyle:'medium'}).format(d); };
  let client, articles = [], categories = [];
  function render() {
    const q = search.value.trim().toLocaleLowerCase();
    const data = articles.filter(a => !q || `${a.title} ${a.summary} ${a.body}`.toLocaleLowerCase().includes(q));
    status.textContent = data.length ? `${data.length} خبر` : 'لا توجد أخبار منشورة تطابق اختيارك.';
    list.innerHTML = data.map(a => {
      const cat = categories.find(c => c.id === a.category_id);
      return `<article class="news-card" data-news-id="${escapeHTML(a.id)}">${a.image_url ? `<img loading="lazy" src="${escapeHTML(a.image_url)}" alt="" referrerpolicy="no-referrer">` : ''}<div class="news-card-inner"><div class="news-card-meta"><span>${escapeHTML(cat?.name_ar || cat?.name_en || 'أخبار')}</span><span>${escapeHTML(date(a.published_at))}</span></div><h2>${escapeHTML(a.title)}</h2><p>${escapeHTML(a.summary)}</p><div class="news-card-meta"><span>${escapeHTML(a.source_name || '')}</span><span>${Number(a.view_count || 0)} قراءة</span></div><button class="admin-button admin-button-primary" type="button" data-open-news="${escapeHTML(a.id)}">اقرأ الخبر</button><button class="moderator-content-report" type="button" data-report-section="news" data-report-id="${escapeHTML(a.id)}">الإبلاغ عن الخبر</button></div></article>`;
    }).join('');
  }
  async function loadArticles() {
    status.textContent = 'جارٍ تحميل الأخبار…';
    let query = client.from('news_articles').select('id,category_id,title,summary,body,source_type,source_url,source_name,image_url,published_at,view_count').eq('is_published', true).lte('published_at', new Date().toISOString());
    if (category.value) query = query.eq('category_id', category.value);
    const column = sort.value === 'popular' ? 'view_count' : 'published_at';
    const {data, error} = await query.order(column, {ascending:false}).order('published_at', {ascending:false}).limit(1000);
    if (error) throw new Error('تعذر تحميل الأخبار.');
    articles = data || [];
    render();
  }
  async function load() {
    try {
      client = await window.IQZodiacSupabase.ready;
      const {data: cats, error: ce} = await client.from('news_categories').select('id,slug,name_en,name_ar').eq('is_active', true).order('sort_order').limit(100);
      if (ce) throw new Error('تعذر تحميل التصنيفات.');
      categories = cats || [];
      category.innerHTML = '<option value="">كل التصنيفات</option>' + categories.map(c => `<option value="${escapeHTML(c.id)}">${escapeHTML(c.name_ar || c.name_en)}</option>`).join('');
      await loadArticles();
    } catch (e) { status.textContent = e.message || 'تعذر تحميل الأخبار.'; }
  }
  list.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-open-news]'); if (!button) return;
    const a = articles.find(x => x.id === button.dataset.openNews); if (!a) return;
    $('#news-reader-title').textContent = a.title;
    $('#news-reader-meta').textContent = [a.source_name, date(a.published_at)].filter(Boolean).join(' · ');
    $('#news-reader-body').textContent = [a.summary, a.body].filter(Boolean).join('\n\n');
    const source = $('#news-reader-source');
    source.hidden = !a.source_url; if (a.source_url) source.href = a.source_url;
    $('#news-reader').showModal();
    const {data: sessionData} = await client.auth.getSession();
    if (sessionData.session) {
      const { data, error } = await client.rpc('record_news_article_view', {p_article_id:a.id});
      if (!error && Number.isFinite(Number(data))) { a.view_count = Number(data); render(); }
    }
  });
  $('#news-reader-close').addEventListener('click', () => $('#news-reader').close());
  category.addEventListener('change', () => loadArticles().catch(e => { status.textContent = e.message; }));
  sort.addEventListener('change', () => loadArticles().catch(e => { status.textContent = e.message; }));
  search.addEventListener('input', render);
  load();
})();
