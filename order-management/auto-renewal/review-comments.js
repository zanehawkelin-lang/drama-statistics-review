function initReviewComments(root) {
  const $ = selector => root.querySelector(selector);
  const dialog=$('#review-comments');
  const field=$('#review-comment-text');
  const areaInput=$('#review-comment-area');
  const notice=$('#review-notice');
  const list=$('#review-list');
  const form=$('#review-note-form');
  const button=form.querySelector('[type="submit"]');
  const storageKey='jd-h5-auto-renewal-review-comments-v1';
  const locations=['自动续费总览','编号查询','应用与日期','更多筛选','统计指标','每日统计','编号查询明细','重试结果与失败原因','停止原因','应续未扣款','扣款明细'];
  const hosted=root.hasAttribute('data-page-review');
  let envelope=window.openai?.widgetState || {};
  let notes=[], busy=false, opener=null;

  function validNotes(value) {
    if(!Array.isArray(value)) return [];
    return value.filter(n=>n && typeof n.id==='string' && typeof n.area==='string' && typeof n.text==='string' && typeof n.at==='string');
  }
  function apply(en){
    envelope=en || {};
    notes=validNotes(envelope.modelContent?.renewalReviewNotes);
    draw();
  }
  function localNotes() {
    try {return validNotes(JSON.parse(localStorage.getItem(storageKey)||'[]'));} catch {return [];}
  }
  function addText(parent,tag,text){
    const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
  }
  function draw() {
    root.querySelectorAll('.note-count').forEach(el=>{el.textContent=String(notes.length);el.hidden=!notes.length;});
    if(!dialog.open) return;
    list.replaceChildren();
    $('#review-list-empty').hidden=notes.length>0;
    for(const n of [...notes].sort((a,b)=>b.at.localeCompare(a.at))){
      const el=document.createElement('li');
      addText(el,'strong',n.area);addText(el,'p',n.text);
      const d=new Date(n.at);
      if(!Number.isNaN(d.getTime()))addText(el,'time',d.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}));
      list.append(el);
    }
  }
  if(hosted) {
    apply(envelope);
    window.addEventListener('openai:set_globals',e=>{
      const g=e.detail?.globals;
      if(g && Object.prototype.hasOwnProperty.call(g,'widgetState')) apply(g.widgetState);
    });
  } else {
    notes=localNotes();draw();
    window.addEventListener('storage',e=>{if(e.key===storageKey){notes=localNotes();draw();}});
  }

  root.addEventListener('click',e=>{
    const trigger=e.target.closest('[data-note-area]');
    if(!trigger)return;
    opener=trigger;
    const area=trigger.dataset.noteArea;
    areaInput.replaceChildren();
    for(const name of [...new Set([area,...locations])])areaInput.add(new Option(name,name));
    areaInput.value=area;
    field.value='';notice.textContent='';
    dialog.showModal();draw();field.focus({preventScroll:true});
  });
  $('#review-close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{if(opener?.isConnected)opener.focus({preventScroll:true});});
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const text=field.value.trim();
    if(busy || !text) {if(!text){notice.textContent='请输入评论内容。';field.focus();}return;}
    const n={id:typeof crypto.randomUUID==='function'?crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2),
      area:areaInput.value,text,at:new Date().toISOString()};
    busy=true;button.disabled=true;notice.textContent='正在保存…';
    try {
      if(hosted) {
        if(typeof window.openai?.setWidgetState!=='function') throw Error('missing-host');
        const merged=Object.fromEntries([...validNotes(window.openai.widgetState?.modelContent?.renewalReviewNotes),...notes,n].map(note=>[note.id,note]));
        const latest=window.openai.widgetState || envelope;
        const next={...latest,modelContent:{...(latest.modelContent || {}),renewalReviewNotes:Object.values(merged)}};
        if(new TextEncoder().encode(JSON.stringify(next)).length>16000)throw Error('capacity');
        await window.openai.setWidgetState(next);
        apply(next);notice.textContent='已保存到评审页。';
      } else {
        const merged=Object.fromEntries([...localNotes(),...notes,n].map(note=>[note.id,note]));
        const saved=Object.values(merged);localStorage.setItem(storageKey,JSON.stringify(saved));notes=saved;draw();
        notice.textContent='已保存在当前浏览器。';
      }
      field.value='';
    } catch(err) {
      notice.textContent=err.message==='capacity'?'原型评论已满，可在下方评审项上添加页面评论。':hosted?'未能保存，输入已保留。也可在原型下方评审项上添加页面评论。':'未能保存，输入已保留。';
    } finally {busy=false;button.disabled=false;}
  });
}
initReviewComments(document.getElementById('renewal-review-root'));
