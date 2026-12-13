import {ExperienceEvent,RecordStore} from './domain.js';
import {escapeHtml as h,typeName} from './views.js';
import {CatalogSearchService,IMDbSearchStrategy,matchLocalItems,saveExperienceSelection} from './catalog-search.js';

export function installExperienceUI(app){
  document.body.insertAdjacentHTML('beforeend',`
  <dialog id="experience-dialog" class="experience-dialog search-experience-dialog" aria-labelledby="experience-title">
    <button class="close-button" id="close-experience" aria-label="关闭记录表单">×</button><h2 id="experience-title">添加记录</h2>
    <form id="experience-form"><label class="event-field">影片<input id="event-item-search" type="search" maxlength="100" autocomplete="off" placeholder="搜索片名"></label>
      <div class="event-search-actions"><button type="button" id="event-local-search">本地查找</button><button type="button" id="event-online-search" class="primary">在线搜索</button></div>
      <p id="event-search-status" class="search-status" role="status" aria-live="polite"></p><div id="event-search-results" class="event-search-results"></div>
      <div id="event-selected-work" class="event-selected-work" hidden></div>
      <div class="event-field-row"><label class="event-field">日期（可选）<input id="event-date" type="date" min="0001-01-01" max="9999-12-31"></label>
      <label class="event-field">评分<select id="event-rating"><option value="0">未评分</option><option value="1">★ 1 星</option><option value="2">★★ 2 星</option><option value="3">★★★ 3 星</option><option value="4">★★★★ 4 星</option><option value="5">★★★★★ 5 星</option></select></label></div>
      <label class="event-field">短评<textarea id="event-comment" maxlength="500" rows="3"></textarea></label>
      <label class="event-field">记忆<textarea id="event-memory" maxlength="140" rows="2"></textarea></label>
      <details class="event-date-source compact-details"><summary>更多信息</summary><label class="event-field">原始日期<input id="event-original-date" type="date" min="0001-01-01" max="9999-12-31"></label><label class="event-field">日期说明<textarea id="event-date-note" maxlength="500" rows="2"></textarea></label>
      <label class="event-field">豆瓣个人记录链接<input id="event-link" type="url" placeholder="https://…douban.com/…"></label><div id="event-douban-link" class="external-link-line"></div></details>
      <p id="event-error" class="error" role="alert"></p><div class="dialog-actions"><button type="button" id="remove-event" class="danger-text">删除记录</button><button type="submit" id="save-experience" class="primary" disabled>保存</button></div>
    </form>
  </dialog>`);

  const $=selector=>document.querySelector(selector),dialog=$('#experience-dialog'),service=new CatalogSearchService(new IMDbSearchStrategy());
  let editingId=null,selectedItem=null,lookup=0,controller=null,onlyMovies=false;
  const getItem=id=>app.store.items.find(item=>item.id===id);
  const clearResults=()=>{$('#event-search-results').replaceChildren();};
  const poster=(url,title)=>{const img=document.createElement('img');img.src=url||'assets/blue-gate.jpg';img.alt=title+'海报';img.loading='lazy';img.onerror=()=>{img.onerror=null;img.src='assets/blue-gate.jpg';};return img;};
  function selectItem(item,{recordId=null}={}){
    selectedItem=item;$('#event-selected-work').replaceChildren();$('#event-selected-work').hidden=false;
    const image=poster(item.cover,item.title),meta=document.createElement('div'),heading=document.createElement('strong'),details=document.createElement('p');
    heading.textContent=item.title;details.textContent=[typeName(item),item.year||'',item.creator||''].filter(Boolean).join(' · ');
    meta.append(heading,details);$('#event-selected-work').append(image,meta);
    $('#event-item-search').value=item.title;$('#save-experience').disabled=false;$('#save-experience').textContent='保存';
    $('#event-search-status').textContent='';clearResults();
    dialog.dataset.selectedId=recordId||item.id;
  }
  function renderSearchResults(items,source){
    const host=$('#event-search-results');host.replaceChildren();$('#event-search-status').textContent=items.length?`${source} · 找到 ${items.length} 部影片`:`${source} · 没有找到匹配影片`;
    for(const item of items){const button=document.createElement('button');button.type='button';button.className='event-search-result';button.append(poster(item.cover,item.title));const meta=document.createElement('span'),title=document.createElement('strong'),detail=document.createElement('small');title.textContent=item.title;detail.textContent=[item.year||'年份未知',item.creator||typeName(item),item.catalogUrl?.includes('imdb.com')?'IMDb在线资料':'本地作品'].join(' · ');meta.append(title,detail);button.append(meta);button.addEventListener('click',()=>selectItem(item));host.append(button);}
  }
  const localSearch=()=>{const term=$('#event-item-search').value.trim();if(!term){$('#event-search-status').textContent='先输入作品名称。';clearResults();return;}const results=matchLocalItems(app.items,term,onlyMovies?'movie':'all');renderSearchResults(results,'我的收藏');};
  async function onlineSearch(){
    const term=$('#event-item-search').value.trim();if(term.length<2){$('#event-search-status').textContent='请至少输入两个字符。';return;}
    const request=++lookup;controller?.abort();controller=new AbortController();$('#event-online-search').disabled=true;$('#event-local-search').disabled=true;$('#event-search-status').textContent='正在搜索在线影片资料…';clearResults();
    try{const result=await service.search(term,{signal:controller.signal});if(request!==lookup)return;const movies=result.items.filter(item=>!onlyMovies||item.type==='movie');renderSearchResults(movies,`在线资料 · ${result.query}`);}
    catch(error){if(request===lookup&&error.name!=='AbortError')$('#event-search-status').textContent=error.message;}
    finally{if(request===lookup){$('#event-online-search').disabled=false;$('#event-local-search').disabled=false;}}
  }
  app.openExperience=(id=null,itemId=null,query='')=>{
    const old=id?app.store.getEvent(id):null;if(id&&!old)return;
    editingId=old?.id||null;onlyMovies=!id&&!itemId;
    const item=old?getItem(old.itemId):itemId?getItem(itemId):null;
    selectedItem=item||null;dialog.dataset.selectedId='';dialog.dataset.locked=String(Boolean(old));
    $('#experience-title').textContent=old?'编辑记录':'添加记录';
    $('#event-item-search').value=item?.title||query;$('#event-item-search').readOnly=Boolean(old);
    $('#event-local-search').hidden=Boolean(old);$('#event-online-search').hidden=Boolean(old);$('#event-search-status').textContent='';clearResults();
    $('#event-selected-work').hidden=true;$('#save-experience').disabled=!item;$('#save-experience').textContent='保存';
    if(item)selectItem(item,{recordId:old?.id});
    $('#event-date').value=old?.experiencedAt||'';$('#event-rating').value=String(old?.rating||0);
    $('#event-original-date').value=old?.originalExperiencedAt||'';$('#event-date-note').value=old?.dateNote||'';
    $('#event-comment').value=old?.comment||'';$('#event-memory').value=old?.memory||'';$('#event-link').value=old?.doubanRecordUrl||'';
    dialog.querySelector('.event-date-source').open=Boolean(old?.originalExperiencedAt||old?.dateNote||old?.doubanRecordUrl);
    $('#event-error').textContent='';$('#remove-event').hidden=!old;dialog.showModal();
  };
  $('#close-experience').addEventListener('click',()=>dialog.close());
  $('#experience-form').addEventListener('invalid',event=>{event.target.closest('details')?.setAttribute('open','');},true);
  $('#event-local-search').addEventListener('click',localSearch);$('#event-online-search').addEventListener('click',onlineSearch);
  $('#event-item-search').addEventListener('input',()=>{if(dialog.dataset.locked==='true')return;selectedItem=null;dialog.dataset.selectedId='';$('#event-selected-work').hidden=true;$('#save-experience').disabled=true;$('#event-search-status').textContent='';clearResults();});
  $('#event-item-search').addEventListener('keydown',event=>{if(event.key==='Enter'&&!selectedItem){event.preventDefault();onlineSearch();}});
  $('#event-search-results').addEventListener('click',event=>{
    const result=event.target.closest('.event-search-result');if(!result)return;
    const id=result.dataset.catalogId,item=app.store.items.find(value=>value.id===id);if(item)selectItem(item);
  });
  $('#event-item-search').addEventListener('input',()=>{
    const buttons=$('#event-search-results').querySelectorAll('.event-search-result');
    buttons.forEach((button,index)=>{const resultId=button.dataset.catalogId;if(resultId){const item=app.items.find(value=>value.id===resultId);if(item)button.dataset.localTitle=item.title;}});
  });
  // Search result buttons carry an escaped, opaque index; data never enters HTML templates.
  const resultItems=new Map();
  const originalRender=renderSearchResults;
  function results(items,source){
    resultItems.clear();const host=$('#event-search-results');host.replaceChildren();$('#event-search-status').textContent=items.length?`${items.length} 部作品`:'未找到作品';
    items.forEach((item,index)=>{resultItems.set(String(index),item);const button=document.createElement('button');button.type='button';button.className='event-search-result';button.dataset.resultIndex=String(index);button.append(poster(item.cover,item.title));const meta=document.createElement('span'),title=document.createElement('strong'),detail=document.createElement('small');title.textContent=item.title;detail.textContent=[item.year||'年份未知',item.creator||typeName(item),item.catalogUrl?.includes('imdb.com')?'IMDb在线资料':'本地作品'].join(' · ');meta.append(title,detail);button.append(meta);host.append(button);});
  }
  // Route both local and online results through the safe DOM renderer.
  renderSearchResults=(items,source)=>results(items,source);
  $('#event-search-results').addEventListener('click',event=>{const button=event.target.closest('[data-result-index]');const item=button&&resultItems.get(button.dataset.resultIndex);if(item)selectItem(item);});
  $('#experience-form').addEventListener('submit',event=>{
    event.preventDefault();try{
      if(!selectedItem)throw new Error('请先搜索并选择一部影片。');
      const previous=editingId?app.store.getEvent(editingId):null;
      const values={experiencedAt:$('#event-date').value,rating:Number($('#event-rating').value),originalExperiencedAt:$('#event-original-date').value,dateNote:$('#event-date-note').value,comment:$('#event-comment').value,memory:$('#event-memory').value,doubanRecordUrl:$('#event-link').value.trim()};
      const fields={experiencedAt:'#event-date',rating:'#event-rating',originalExperiencedAt:'#event-original-date',dateNote:'#event-date-note',comment:'#event-comment',memory:'#event-memory',doubanRecordUrl:'#event-link'};
      for(const [key,selector] of Object.entries(fields)){
        try{new ExperienceEvent({itemId:selectedItem.id,[key]:values[key]});}
        catch(error){const field=$(selector);field.closest('details')?.setAttribute('open','');field.focus({preventScroll:true});field.scrollIntoView({block:'nearest'});throw error;}
      }
      const raw=new ExperienceEvent({...previous,...values,id:previous?.id,itemId:selectedItem.id,updatedAt:new Date().toISOString()});
      if(previous)app.store.saveEvent(raw);else{
        const existing=app.store.items.find(value=>value.id===selectedItem.id);
        if(existing)app.store.saveEvent(new ExperienceEvent({...raw,itemId:existing.id}));
        else{const before=app.store.snapshot(),candidate=new RecordStore([...before.items,selectedItem],{...before,items:[...before.items,selectedItem]});candidate.saveEvent(raw);app.store.replace(candidate.snapshot());}
      }
      app.history.length=0;dialog.close();app.render();
      if(app.view==='calendar')app.monthly.open();
      app.toast(app.storageError?'体验已保存到当前页面，但本地保存失败，请导出备份':'已保存');
    }catch(error){$('#event-error').textContent=error.message;}
  });
  $('#remove-event').addEventListener('click',()=>{
    if(!editingId||!confirm('删除这次体验？作品收藏和其他体验会保留。'))return;
    app.store.removeEvent(editingId);app.history.length=0;dialog.close();app.render();if(app.view==='calendar')app.monthly.open();app.toast(app.storageError?'体验已删除，但本地保存失败':'已删除这次体验');
  });
  app.renderCollectionEvents=itemId=>{
    const events=app.store.allEvents().filter(value=>value.itemId===itemId);
    const host=$('#collection-events');
    if(host)host.innerHTML=events.length?events.map(value=>`<button type="button" data-event-id="${h(value.id)}">${h(value.experiencedAt||'日期待补充')} <span>${value.rating?'★'.repeat(value.rating):'未评分'}</span></button>`).join(''):'<p>还没有体验记录。添加一次，让作品出现在日历中。</p>';
  };
  $('#collection-events')?.addEventListener('click',event=>{const button=event.target.closest('[data-event-id]');if(button){$('#record-dialog')?.close();app.openMemory(button.dataset.eventId);}});
  $('#add-collection-event')?.addEventListener('click',()=>{const id=app.currentItem?.id;if(id){$('#record-dialog')?.close();app.openExperience(null,id);}});
}
