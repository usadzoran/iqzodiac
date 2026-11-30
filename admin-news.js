(() => {
  'use strict';
  const $ = s => document.querySelector(s), form = $('#news-admin-form'), table = $('#news-admin-table');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let client, rows = [], categories = [];
  const say = (s) => { $('#news-admin-status').textContent = s; };
  async function api(payload) {
    const {data,error} = await client.functions.invoke('admin-news', {body:payload});
    if (error || !data?.ok) throw new Error(data?.error || 'تعذر تنفيذ العملية. تحقق من نشر خدمة الأخبار.');
    return data;
  }
  function draw() {
    const catSelect = $('#news-admin-category');
    catSelect.innerHTML = '<option value="">دون تصنيف</option>' + categories.filter(c=>c.is_active).map(c=>`<option value="${esc(c.id)}">${esc(c.name_ar)} · ${esc(c.name_en)}</option>`).join('');
    $('#news-admin-categories').innerHTML = categories.map(c=>`<div class="admin-category-row"><label>العربية<input maxlength="80" value="${esc(c.name_ar)}" data-name-ar="${esc(c.id)}"></label><label>English<input maxlength="80" value="${esc(c.name_en)}" data-name-en="${esc(c.id)}"></label><label>الترتيب<input type="number" min="0" max="10000" value="${esc(c.sort_order)}" data-order="${esc(c.id)}"></label><label><input type="checkbox" data-active="${esc(c.id)}" ${c.is_active?'checked':''}> نشط</label><button class="admin-button" type="button" data-save-cat="${esc(c.id)}">حفظ</button></div>`).join('');
    if (!rows.length) { table.innerHTML = '<p class="admin-empty">لا توجد مقالات بعد.</p>'; return; }
    table.innerHTML = `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>العنوان</th><th>التصنيف</th><th>الحالة</th><th>المشاهدات</th><th>إجراءات</th></tr></thead><tbody>${rows.map(a=>`<tr><td><strong>${esc(a.title)}</strong><div class="muted">${esc(a.source_name || a.source_type)}</div></td><td>${esc(categories.find(c=>c.id===a.category_id)?.name_ar || '—')}</td><td>${a.is_published?'منشور':'مسودة'}</td><td>${Number(a.view_count||0)}</td><td><div class="admin-actions"><button class="admin-action" type="button" data-edit-news="${esc(a.id)}">تعديل</button><button class="admin-action admin-button-danger" type="button" data-delete-news="${esc(a.id)}">حذف</button></div></td></tr>`).join('')}</tbody></table></div>`;
  }
  async function load() { try { say('جارٍ تحميل الأخبار…'); const d=await api({action:'list'}); rows=d.articles||[]; categories=d.categories||[]; draw(); say(`تم تحميل ${rows.length} خبر.`); } catch(e) { say(e.message); } }
  function reset() { form.reset(); $('#news-admin-id').value=''; $('#news-admin-published').checked=true; $('#news-admin-source-type').value='text'; }
  $('#news-admin-reset').addEventListener('click', reset);
  $('#news-admin-import').addEventListener('click', async e=>{
    const button=e.currentTarget, mode=$('#news-admin-source-type').value;
    if(mode==='text') { say('أدخل العنوان والمحتوى يدويًا، ثم احفظ الخبر.'); return; }
    button.disabled=true; say('جارٍ جلب معاينة المصدر…');
    try { const d=await api({action:'import',mode,url:$('#news-admin-source-url').value,title_field:$('#news-api-title-field').value,summary_field:$('#news-api-summary-field').value,body_field:$('#news-api-body-field').value,image_field:$('#news-api-image-field').value});
      $('#news-admin-title').value ||= d.item.title||''; $('#news-admin-summary').value ||= d.item.summary||''; $('#news-admin-body').value ||= d.item.body||''; $('#news-admin-image').value ||= d.item.image_url||''; $('#news-admin-source-url').value=d.item.source_url||$('#news-admin-source-url').value; $('#news-admin-source-name').value ||= d.item.source_name||''; $('#news-admin-source-type').value=d.item.source_type; say('تم استيراد المعاينة. راجع المحتوى ثم احفظه.');
    } catch(err){ say(`تعذر استيراد المصدر: ${err.message}`); } finally {button.disabled=false;}
  });
  form.addEventListener('submit', async e=>{ e.preventDefault(); const b=form.querySelector('[type=submit]'); b.disabled=true;
    const payload={action:'save_article',id:$('#news-admin-id').value||undefined,category_id:$('#news-admin-category').value,title:$('#news-admin-title').value,summary:$('#news-admin-summary').value,body:$('#news-admin-body').value,source_type:$('#news-admin-source-type').value,source_url:$('#news-admin-source-url').value,source_name:$('#news-admin-source-name').value,image_url:$('#news-admin-image').value,is_published:$('#news-admin-published').checked};
    try { await api(payload); reset(); await load(); say('تم حفظ الخبر.'); } catch(err){ say(err.message); } finally {b.disabled=false;}
  });
  $('#news-admin-category-form').addEventListener('submit', async e=>{e.preventDefault(); const v=Object.fromEntries(new FormData(e.currentTarget)); try{await api({action:'save_category',name_ar:v.name_ar,name_en:v.name_en,sort_order:Number(v.sort_order)});e.currentTarget.reset();await load();}catch(err){say(err.message);}});
  $('#news-admin-categories').addEventListener('click', async e=>{const b=e.target.closest('[data-save-cat]');if(!b)return;const id=b.dataset.saveCat;try{await api({action:'save_category',id,name_ar:$(`[data-name-ar="${id}"]`).value,name_en:$(`[data-name-en="${id}"]`).value,sort_order:Number($(`[data-order="${id}"]`).value),is_active:$(`[data-active="${id}"]`).checked});await load();say('تم تحديث التصنيف.');}catch(err){say(err.message);}});
  table.addEventListener('click', async e=>{const edit=e.target.closest('[data-edit-news]'), del=e.target.closest('[data-delete-news]');if(edit){const a=rows.find(x=>x.id===edit.dataset.editNews);if(!a)return;$('#news-admin-id').value=a.id;for(const [key,id] of Object.entries({title:'news-admin-title',summary:'news-admin-summary',body:'news-admin-body',source_type:'news-admin-source-type',source_url:'news-admin-source-url',source_name:'news-admin-source-name',image_url:'news-admin-image',category_id:'news-admin-category'})) $('#'+id).value=a[key]||'';$('#news-admin-published').checked=a.is_published;form.scrollIntoView({behavior:'smooth',block:'start'});return;}if(del&&confirm('هل تريد حذف هذا الخبر نهائيًا؟')){try{await api({action:'delete_article',id:del.dataset.deleteNews});await load();}catch(err){say(err.message);}}});
  $('#refresh-news-admin').addEventListener('click',load);
  window.IQZodiacAdmin.ready.then(ok=>{if(ok)client=window.IQZodiacAdmin.client; if(ok)load();});
})();
