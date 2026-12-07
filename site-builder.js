(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const pages = [
    ['home','الرئيسية','/home.html'],['profile','الملف الشخصي','/profile.html'],['discover','اكتشف','/discover.html'],['marketplace','السوق','/marketplace.html'],['news','الأخبار','/news.html'],['daily','Daily','/daily.html'],['reel','Reels','/reel.html'],['videos','الفيديوهات','/videos.html'],['rooms','الغرف الصوتية','/audio-rooms.html'],['live','البث المباشر','/live.html'],['match','المطابقة','/match.html'],['messages','الرسائل','/messages.html'],['wallet','المحفظة','/wallet.html'],['vip','VIP','/vip.html'],['pages','صفحات الموقع','/site-pages.html']
  ].map(([key,name,path]) => ({ key, name, path }));
  const defaults = { section:'قسم جديد', button:'زر جديد', heading:'عنوان جديد', text:'نص جديد', image:'صورة جديدة', spacer:'مسافة' };
  const styleFields = [['color','لون النص'],['backgroundColor','الخلفية'],['fontSize','حجم الخط'],['fontWeight','وزن الخط'],['textAlign','محاذاة النص'],['padding','المسافة الداخلية'],['margin','الهامش'],['borderRadius','تدوير الحواف'],['border','الحدود'],['boxShadow','الظل'],['width','العرض'],['minHeight','الارتفاع الأدنى']];
  const state = { client:null, page:pages[0], document:null, config:{schema:2,overrides:{},elements:[]}, css:'', selected:null, mode:'desktop', dirty:false, undo:[], redo:[] };
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const safeConfig = (value) => { const config = value && typeof value === 'object' ? clone(value) : {}; config.schema = 2; config.overrides = config.overrides && typeof config.overrides === 'object' ? config.overrides : {}; config.elements = Array.isArray(config.elements) ? config.elements : []; return config; };
  const status = (message, error = false) => { const node=$('#builder-status'); node.textContent=message; node.classList.toggle('is-error',error); };
  const revision = () => Number(state.document?.draft_revision || 0);
  const snapshot = () => ({config:clone(state.config),css:state.css});
  const checkpoint = () => { state.undo.push(snapshot()); if(state.undo.length>30) state.undo.shift(); state.redo=[]; };
  const restoreSnapshot = (value) => { state.config=safeConfig(value.config); state.css=String(value.css||''); state.dirty=true; renderAll(false); sendPreview(); };
  const rpc = async (name, args) => { const {data,error}=await state.client.rpc(name,args); if(error) throw error; return data; };
  const errorText = (error) => String(error?.message || 'تعذر تنفيذ العملية.').replace('visual_builder_permission_required','لا تملك صلاحية محرر التصميم.').replace('visual_builder_revision_conflict','حدث تعارض؛ أعد تحميل المسودة قبل الحفظ.');
  const validCss = (value) => String(value||'').length<=120000 && !/@import|@font-face|url\s*\(|expression|javascript:|data:|<\/?style/i.test(value);

  const renderPageOptions = () => { $('#builder-page').innerHTML=pages.map((page)=>`<option value="${page.key}"${page.key===state.page.key?' selected':''}>${esc(page.name)} · ${esc(page.path)}</option>`).join(''); };
  const renderState = () => { const doc=state.document; $('#builder-page-state').textContent=doc ? `مسودة ${revision()} · منشور ${Number(doc.published_revision||0)}${state.dirty?' · تغييرات غير محفوظة':''}` : 'لا توجد مسودة لهذه الصفحة بعد.'; $('#builder-css').value=state.css; };
  const selectedItem = () => state.selected?.inserted ? state.config.elements.find((item)=>item.id===state.selected.key) : null;
  const selectedOverride = () => state.selected && !state.selected.inserted ? (state.config.overrides[state.selected.key] || {}) : null;
  const currentStyles = () => selectedItem()?.styles || selectedOverride()?.styles || {};
  const input = (id,label,value,type='text') => `<div class="builder-field"><label for="${id}">${label}</label><input id="${id}" type="${type}" value="${esc(value||'')}"></div>`;

  const renderInspector = () => {
    const body=$('#builder-inspector-body'); const label=$('#builder-selected-label');
    if(!state.selected){ label.textContent='لا يوجد تحديد'; body.innerHTML='<p class="builder-help">اضغط على عنصر في المعاينة لتعديل خصائصه، أو أضف عنصرًا جديدًا من القائمة.</p>'; return; }
    const item=selectedItem(); const override=selectedOverride(); const source=item||override||{}; const styles=currentStyles(); const isProtected=Boolean(state.selected.protected);
    label.textContent=state.selected.key;
    if(isProtected && !item){ body.innerHTML=`<div class="builder-protected">هذا المكوّن ديناميكي محمي. يمكنك معاينته، لكن لن يتم تغيير منطق الأحداث أو المكوّنات الحساسة.</div>`; return; }
    const title=source.title ?? source.text ?? ''; const text=source.text || ''; const href=source.href || '';
    body.innerHTML=`${input('builder-title','اسم العنصر أو نص الزر',title)}<div class="builder-field"><label for="builder-text">الوصف أو النص</label><textarea id="builder-text">${esc(text)}</textarea></div>${input('builder-href','الرابط (اختياري)',href,'url')}<div class="builder-style-grid">${styleFields.map(([key,name])=>input(`builder-style-${key}`,name,styles[key]||'')).join('')}</div><div class="builder-field"><label>العنصر</label><select id="builder-target"><option value="_self"${source.target !== '_blank'?' selected':''}>نفس الصفحة</option><option value="_blank"${source.target === '_blank'?' selected':''}>تبويب جديد</option></select></div><button class="admin-button admin-button-primary" id="builder-apply" type="button">تطبيق في المعاينة</button>${item?'<button class="admin-button builder-delete" id="builder-delete" type="button">حذف العنصر المضاف</button>':''}`;
  };

  const renderAll = (frame = true) => { renderState(); renderInspector(); if(frame) sendPreview(); };
  const siteBaseUrl = () => new URL('./', location.href);
  const previewUrl = () => { const pagePath=String(state.page.path||'').replace(/^\/+/, ''); const url=new URL(pagePath,siteBaseUrl()); url.searchParams.set('vb_preview','1'); url.searchParams.set('vb_preview_ts',String(Date.now())); return url.href; };
  const sendPreview = () => { const frame=$('#builder-frame'); if(!frame?.contentWindow) return; frame.contentWindow.postMessage({type:'iqzodiac-vb-preview',config:state.config,css:state.css},location.origin); };
  const loadPage = async () => {
    state.document=null; state.config=safeConfig({}); state.css=''; state.selected=null; state.dirty=false; state.undo=[]; state.redo=[]; $('#builder-frame').hidden=true; $('.builder-preview-empty').hidden=false; renderAll(false); status('جارٍ تحميل إعدادات الصفحة…');
    try { const {data,error}=await state.client.from('visual_builder_documents').select('id,page_key,page_path,page_name,draft_config,published_config,draft_css,published_css,draft_script,published_script,draft_revision,published_revision,custom_scripts_enabled,emergency_scripts_disabled').eq('page_key',state.page.key).maybeSingle(); if(error) throw error; if(data){state.document=data;state.config=safeConfig(data.draft_config);state.css=data.draft_css||'';} const frame=$('#builder-frame'); frame.onload=()=>{$('.builder-preview-empty').hidden=true;sendPreview();setTimeout(sendPreview,300);}; frame.onerror=()=>{frame.hidden=true;$('.builder-preview-empty').hidden=false;status('تعذر تحميل Preview لهذه الصفحة. تأكد من أن ملف الصفحة موجود في النشر.',true);}; frame.src=previewUrl(); frame.hidden=false; renderAll(false); status(data?'تم تحميل المسودة. اختر عنصرًا في المعاينة.':'صفحة جديدة: ستُنشأ المسودة عند أول حفظ.'); }
    catch(error){ status(`تعذر تحميل الصفحة: ${errorText(error)}`,true); }
  };
  const addElement = (type) => { checkpoint(); const selected=selectedItem(); const parentId=selected && ['section','container'].includes(selected.type) ? selected.id : null; const item={id:`element-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`,type,title:defaults[type]||type,text:type==='text'?'اكتب النص هنا.':'',href:'',target:'_self',styles:type==='spacer'?{minHeight:'40px'}:{},responsive:{},parentId,mountKey:selected?.inserted?null:(state.selected?.key||null)}; state.config.elements.push(item); state.selected={key:item.id,inserted:true}; state.dirty=true; renderAll(); status('تمت إضافة العنصر إلى المعاينة. اضغط حفظ المسودة للاحتفاظ به.'); };
  const applyInspector = () => { const item=selectedItem(); const old=selectedOverride()||{}; checkpoint(); const target=item||{...old,styles:{...(old.styles||{})}}; target.title=$('#builder-title')?.value.trim()||target.title||'عنصر'; target.text=$('#builder-text')?.value||''; target.href=$('#builder-href')?.value.trim()||''; target.target=$('#builder-target')?.value==='_blank'?'_blank':'_self'; target.styles={...(target.styles||{})}; styleFields.forEach(([key])=>{target.styles[key]=$(`#builder-style-${key}`)?.value.trim()||'';}); if(item){Object.assign(item,target);}else{state.config.overrides[state.selected.key]=target;} state.dirty=true; renderAll(); status('تم تطبيق التعديل في المعاينة فقط. احفظ المسودة أو انشرها عند الانتهاء.'); };
  const deleteSelected = () => { const item=selectedItem(); if(!item)return; checkpoint(); const remove=new Set([item.id]); let changed=true; while(changed){changed=false;state.config.elements.forEach((x)=>{if(x.parentId&&remove.has(x.parentId)&&!remove.has(x.id)){remove.add(x.id);changed=true;}});} state.config.elements=state.config.elements.filter((x)=>!remove.has(x.id)); state.selected=null; state.dirty=true; renderAll(); status('تم حذف العنصر من المسودة.'); };
  const moveElement = (sourceKey, targetKey) => {
    const source = state.config.elements.find((item) => item.id === sourceKey);
    if (!source || source.id === targetKey) return;
    const targetInserted = state.config.elements.find((item) => item.id === targetKey);
    checkpoint();
    const descendants = new Set([source.id]); let changed = true;
    while (changed) { changed = false; state.config.elements.forEach((item) => { if (item.parentId && descendants.has(item.parentId) && !descendants.has(item.id)) { descendants.add(item.id); changed = true; } }); }
    if (targetInserted && descendants.has(targetInserted.id)) return;
    if (targetInserted && ['section','container'].includes(targetInserted.type)) { source.parentId = targetInserted.id; source.mountKey = null; }
    else { source.parentId = null; source.mountKey = targetInserted ? targetInserted.id : targetKey; }
    const from = state.config.elements.findIndex((item) => item.id === source.id);
    const targetIndex = state.config.elements.findIndex((item) => item.id === targetKey);
    if (from >= 0) { const [moved] = state.config.elements.splice(from, 1); const insertion = targetIndex < 0 ? state.config.elements.length : Math.min(targetIndex, state.config.elements.length); state.config.elements.splice(insertion, 0, moved); }
    state.selected = {key:source.id, inserted:true}; state.dirty = true; renderAll(); status('تم ترتيب العنصر في المسودة. احفظ المسودة لتثبيت الترتيب.');
  };
  const saveDraft = async () => { if(!validCss(state.css)){status('CSS يحتوي على صيغة غير مسموحة أو طويل جدًا.',true);return;} const button=$('#builder-save');button.disabled=true;status('جارٍ حفظ المسودة…'); try{state.document=await rpc('iqzodiac_visual_builder_save_draft',{p_page_key:state.page.key,p_page_path:state.page.path,p_page_name:state.page.name,p_config:state.config,p_css:state.css,p_script:'',p_expected_draft_revision:state.document?revision():0});state.dirty=false;renderState();status('تم حفظ المسودة. لن يظهر التغيير للزوار قبل النشر.');}catch(error){status(`تعذر حفظ المسودة: ${errorText(error)}`,true);}finally{button.disabled=false;} };
  const publish = async () => { if(state.dirty||!state.document){await saveDraft();if(state.dirty||!state.document)return;} const description=window.prompt('اكتب وصفًا مختصرًا لهذا الإصدار (اختياري):','تعديل تصميم الموقع');if(description===null)return;const button=$('#builder-publish');button.disabled=true;status('جارٍ نشر التصميم…');try{state.document=await rpc('iqzodiac_visual_builder_publish',{p_page_key:state.page.key,p_expected_draft_revision:revision(),p_description:description});renderState();status('تم النشر بنجاح. سيطبق الموقع التعديل عند فتح الصفحة أو تحديثها.');}catch(error){status(`تعذر النشر: ${errorText(error)}`,true);}finally{button.disabled=false;} };
  const changeView = (view) => { document.querySelectorAll('[data-admin-view]').forEach((button)=>button.classList.toggle('is-active',button.dataset.adminView===view)); document.querySelectorAll('[data-admin-view-panel]').forEach((panel)=>{panel.hidden=panel.dataset.adminViewPanel!==view;}); if(view==='design'&&!state.client) start(); };
  const bind = () => {
    document.querySelectorAll('[data-admin-view]').forEach((button)=>button.addEventListener('click',()=>changeView(button.dataset.adminView)));
    $('#builder-page').addEventListener('change',()=>{state.page=pages.find((page)=>page.key===$('#builder-page').value)||pages[0];void loadPage();});
    document.querySelectorAll('[data-builder-add]').forEach((button)=>button.addEventListener('click',()=>addElement(button.dataset.builderAdd)));
    document.querySelectorAll('[data-builder-device]').forEach((button)=>button.addEventListener('click',()=>{state.mode=button.dataset.builderDevice;document.querySelectorAll('[data-builder-device]').forEach((item)=>item.classList.toggle('is-active',item===button));$('#builder-preview').className=`builder-preview is-${state.mode}`;}));
    $('#builder-frame').addEventListener('load',sendPreview);
    $('#builder-inspector-body').addEventListener('click',(event)=>{if(event.target.id==='builder-apply')applyInspector();if(event.target.id==='builder-delete')deleteSelected();});
    $('#builder-css').addEventListener('input',(event)=>{state.css=event.target.value;state.dirty=true;sendPreview();status(validCss(state.css)?'تم تحديث CSS في المعاينة.':'CSS غير صالح.',!validCss(state.css));});
    $('#builder-save').addEventListener('click',()=>void saveDraft()); $('#builder-publish').addEventListener('click',()=>void publish());
    $('#builder-undo').addEventListener('click',()=>{const previous=state.undo.pop();if(!previous)return;state.redo.push(snapshot());restoreSnapshot(previous);});
    $('#builder-redo').addEventListener('click',()=>{const next=state.redo.pop();if(!next)return;state.undo.push(snapshot());restoreSnapshot(next);});
    window.addEventListener('message',(event)=>{if(event.origin!==location.origin||event.source!==$('#builder-frame').contentWindow)return;const data=event.data||{};if(data.type==='iqzodiac-vb-select'){state.selected={key:String(data.key||''),inserted:String(data.key||'').startsWith('element-'),protected:Boolean(data.protected)};renderInspector();status(data.protected?'هذا العنصر محمي؛ عدّل خصائصه بحذر دون تغيير منطق الموقع.':'تم تحديد العنصر.');}if(data.type==='iqzodiac-vb-drop'){moveElement(String(data.sourceKey||''),String(data.targetKey||''));}});
  };
  const start = async () => { if(state.client)return; try{state.client=await window.IQZodiacSupabase.ready;const allowed=await rpc('iqzodiac_visual_builder_can_manage',{});if(allowed!==true){status('ليس لديك صلاحية محرر التصميم.',true);return;}renderPageOptions();bind();await loadPage();}catch(error){status(`تعذر فتح محرر التصميم: ${errorText(error)}`,true);} };
  window.addEventListener('load',()=>{if(window.IQZodiacSupabase?.ready)void start();},{once:true});
})();
