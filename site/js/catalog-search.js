import {MediaItem,MediaRecord,RecordStore,ExperienceEvent} from './domain.js';

const aliases={'千与千寻':'Spirited Away','龙猫':'My Neighbor Totoro','魔女宅急便':"Kiki's Delivery Service",'蓝色大门':'Blue Gate Crossing','我的天才女友':'My Brilliant Friend','泰坦尼克号':'Titanic','星际穿越':'Interstellar','肖申克的救赎':'The Shawshank Redemption','盗梦空间':'Inception','哈尔的移动城堡':"Howl's Moving Castle",'侧耳倾听':'Whisper of the Heart'};
const normalize=value=>String(value||'').normalize('NFKC').trim().toLowerCase();
const stripHTML=value=>String(value||'').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').slice(0,4500);

export function matchLocalItems(items,query,type='all'){
  const term=normalize(query);
  return items.filter(item=>(type==='all'||item.type===type)&&(!term||normalize(`${item.title} ${item.original} ${item.creator}`).includes(term))).slice(0,12);
}

function jsonpIMDb(term,signal){
  // IMDb's public suggestion endpoint documents its callback in the response.
  // Compact ASCII identifiers keep that callback a valid JavaScript name.
  const key=term.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'').slice(0,80);
  if(!key)return Promise.reject(new Error('请试试作品英文名，当前片名未能转换'));
  const callback='imdb$'+key;
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');let settled=false;
    const cleanup=()=>{clearTimeout(timer);script.remove();signal?.removeEventListener('abort',aborted);delete window[callback];};
    const finish=(error,value)=>{if(settled)return;settled=true;cleanup();error?reject(error):resolve(value);};
    const aborted=()=>finish(new DOMException('搜索已取消','AbortError'));
    const timer=setTimeout(()=>finish(new Error('在线片库响应超时，请重试或换英文名')),9000);
    window[callback]=value=>finish(null,value);script.src=`https://sg.media-imdb.com/suggests/${key[0]}/${key}.json`;
    script.onerror=()=>finish(new Error('在线片库暂时无法访问，请稍后重试'));
    if(signal?.aborted){aborted();return;}signal?.addEventListener('abort',aborted,{once:true});
    document.head.append(script);
  });
}

async function englishTitle(query,signal){
  if(aliases[query.trim()])return aliases[query.trim()];
  if(!/[^\x00-\x7f]/.test(query))return query;
  const url='https://api.mymemory.translated.net/get?langpair=zh-CN%7Cen&q='+encodeURIComponent(query);
  const response=await fetch(url,{signal});if(!response.ok)throw new Error('片名查询暂时不可用，请试试英文名');
  const data=await response.json(),translated=data.responseData?.translatedText;
  if(data.responseStatus!==200||!translated||translated.length>200)throw new Error('未能识别片名，请试试英文名');
  return translated;
}

export function normalizeIMDbResults(data){
  return (data?.d||[]).filter(row=>/^tt\d+$/.test(row.id)&&['movie','tvSeries','tvMiniSeries','tvMovie','short','tvSpecial'].includes(row.qid)).slice(0,10).map(row=>{
    const image=Array.isArray(row.i)?row.i[0]:row.i?.imageUrl;
    return new MediaItem({id:'imdb-'+row.id,title:String(row.l).slice(0,300),type:'movie',subtype:/tvSeries|tvMiniSeries/.test(row.qid)?'series':'film',year:Number.isInteger(row.y)?row.y:null,cover:image?.startsWith('https://')?image:'',
      description:`IMDb公开作品资料${row.s?'，演出：'+row.s:''}。`,catalogUrl:`https://www.imdb.com/title/${row.id}/`});
  });
}

export class IMDbSearchStrategy{
  async search(query,{signal}={}){const term=await englishTitle(query,signal);const data=await jsonpIMDb(term,signal);return {items:normalizeIMDbResults(data),source:'IMDb 公开片库',query:term};}
}
export class TVSearchStrategy{
  async search(query,{signal}={}){
    const term=await englishTitle(query,signal),response=await fetch('https://api.tvmaze.com/search/shows?q='+encodeURIComponent(term),{signal});
    if(!response.ok)throw new Error('剧集片库暂时不可用');const data=await response.json();
    return {source:'TVMaze 公开剧集资料',query:term,items:data.slice(0,10).map(({show})=>new MediaItem({id:'tvmaze-'+show.id,title:show.name,type:'movie',subtype:'series',year:Number(show.premiered?.slice(0,4))||null,cover:show.image?.medium||'',description:stripHTML(show.summary),tags:show.genres||[],catalogUrl:show.url}))};
  }
}
export class CatalogSearchService{
  constructor(strategy=new IMDbSearchStrategy()){this.setStrategy(strategy);}
  setStrategy(strategy){if(!strategy||typeof strategy.search!=='function')throw new Error('搜索策略无效');this.strategy=strategy;}
  search(query,options){if(typeof query!=='string'||!query.trim()||query.trim().length>100)throw new Error('请输入100字以内的作品名');return this.strategy.search(query.trim(),options);}
}

export function findExistingItem(items,candidate){
  const direct=items.find(item=>item.id===candidate.id||(candidate.catalogUrl&&item.catalogUrl===candidate.catalogUrl));if(direct)return direct;
  const candidates=items.filter(item=>item.type===candidate.type&&[item.title,item.original,aliases[item.title]].some(name=>normalize(name)&&normalize(name)===normalize(candidate.title))&&(item.year===null||candidate.year===null||item.year===candidate.year));
  return candidates.length===1?candidates[0]:null;
}

export function saveExperienceSelection(store,item,raw){
  const existing=findExistingItem(store.items,item),selected=existing||item;
  const event=new ExperienceEvent({...raw,itemId:selected.id});
  if(existing)return store.saveEvent(event);
  const before=store.snapshot(),items=[...before.items,selected];
  const candidate=new RecordStore(items,{...before,items});candidate.saveEvent(event);
  store.replace(candidate.snapshot());return event;
}
