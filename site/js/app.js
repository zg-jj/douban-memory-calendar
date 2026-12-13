import {CalendarController} from './calendar.js';
import {installExperienceUI} from './experience-ui.js';
import {installCsvUI} from './import-ui.js';
import {createDemoSnapshot} from './demo.js';
import {enrichMissingArtwork} from './artwork.js';
import {installMonthlyUI} from './monthly-ui.js';
import {MediaItem,RecordStore} from './domain.js';
import {LocalRecordRepository} from './repository.js';
import {PersistenceObserver} from './views.js';
import {createEntrance} from './entrance.js';
import {TVSearchStrategy} from './catalog-search.js';
const $=selector=>document.querySelector(selector);
const entrance=createEntrance();

export class AppController{
  constructor(items,artworkCatalog=[]){
    this.items=items;this.artworkCatalog=artworkCatalog;this.view='calendar';this.query='';this.history=[];this.storageError=null;
    this.repository=new LocalRecordRepository(localStorage,items);
    this.tvSearch=new TVSearchStrategy();
    let snapshot={items,records:[],events:[]};
    try{snapshot=this.repository.load();}catch(error){this.toast(`读取记录失败：${error.message}。原数据没有覆盖，可导入有效备份。`);}
    const artwork=enrichMissingArtwork(snapshot,artworkCatalog);
    this.store=new RecordStore(items,artwork.snapshot);this.items=this.store.items;
    installExperienceUI(this);installCsvUI(this);
    this.calendar=new CalendarController($('#calendar-root'),{onOpenEvent:id=>this.openMemory(id),onAddEvent:()=>this.openExperience(),onImport:()=>this.openCsvImport()});
    this.monthly=installMonthlyUI(this);
    this.persistence=new PersistenceObserver(this.repository,error=>{this.storageError=error;$('#storage-warning').hidden=!error;});
    this.store.subscribe(this.calendar.calendarView);this.store.subscribe(this.calendar.timelineView);this.store.subscribe(this.persistence);this.store.subscribe(this.monthly);this.store.subscribe(this);
    this.calendar.refresh(this.store.snapshot());this.calendar.activate();this.bind();this.update(this.store.snapshot());
    if(artwork.updatedItems)this.persistence.update(this.store.snapshot());
    entrance.onEnter(()=>this.monthly.open());
  }
  bind(){
    $('#search-form').addEventListener('submit',event=>{event.preventDefault();this.openExperience(null,null,$('#search').value.trim());});
    $('#open-data-tools').addEventListener('click',()=>$('#data-tools').showModal());
    $('#close-data-tools').addEventListener('click',()=>$('#data-tools').close());
    $('#replay-entrance').addEventListener('click',()=>{this.monthly.leave();entrance.replay();});
    $('#export').addEventListener('click',()=>this.exportBackup());$('#export-unsaved').addEventListener('click',()=>this.exportBackup());
    $('#import').addEventListener('click',()=>$('#import-file').click());$('#import-file').addEventListener('change',event=>this.importBackup(event.target.files[0]));
    $('#open-csv').addEventListener('click',()=>{$('#data-tools').close();this.openCsvImport();});
    $('#load-demo').addEventListener('click',()=>this.loadDemo());
    $('#clear-records').addEventListener('click',()=>{if(confirm('清空当前浏览器的收藏和体验？建议先导出备份。')){this.store.replace({items:this.items,records:[],events:[]});$('#data-tools').close();this.toast(this.storageError?'已清空，但本地保存失败':'已清空当前记录');}});
  }
  update(snapshot){
    this.items=snapshot.items;$('#data-tools-count').textContent=`${snapshot.records.length} 部作品 · ${snapshot.events.length} 次体验`;
    $('#demo-banner').hidden=!snapshot.events.some(event=>event.memory.startsWith('示例｜'));
  }
  render(){this.update(this.store.snapshot());}
  resetQueue(){this.history.length=0;}
  openRecord(id){const event=this.store.allEvents().find(value=>value.itemId===id);event?this.openMemory(event.id):this.openExperience(null,id);}
  exportBackup(){
    try{const blob=new Blob([this.repository.serialize(this.store.snapshot())],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='书影音日历_备份.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);this.toast('已导出当前记录');}
    catch(error){this.toast('导出失败：'+error.message);}
  }
  async importBackup(file){
    if(!file)return;
    try{const snapshot=this.repository.parse(await file.text());this.store.replace(enrichMissingArtwork(snapshot,this.artworkCatalog).snapshot);$('#data-tools').close();this.calendar.activated=false;this.calendar.activate();this.toast(this.storageError?'已导入，但本地保存失败':'已恢复书影音记录');}
    catch(error){this.toast('导入失败：'+error.message);}finally{$('#import-file').value='';}
  }
  loadDemo(){
    if(this.store.all().length&&!confirm('演示记录会替换当前记录，请先导出备份。继续？'))return;
    this.store.replace(createDemoSnapshot(this.items));this.calendar.setMonth(2026,11);$('#data-tools').close();this.monthly.open();this.toast('已载入明确标记的示例记录');
  }
  async searchTelevision(query,{signal}={}){return this.tvSearch.search(query,{signal});}
  toast(message){clearTimeout(this.toastTimer);$('#toast').textContent=message;$('#toast').hidden=false;this.toastTimer=setTimeout(()=>$('#toast').hidden=true,/失败|错误|请|无法/.test(message)?6000:2200);}
}

try{
  const response=await fetch('assets/media.json');if(!response.ok)throw new Error('作品资料读取失败');const data=await response.json();entrance.progress(35,'故事的名字，已经找到');
  let artwork=[];try{const result=await fetch('assets/artwork-catalog.json');if(result.ok)artwork=await result.json();}catch{}
  entrance.progress(55,'把那些相遇，整理成一页时光');
  const app=new AppController((Array.isArray(data)?data:data.items).map(value=>new MediaItem(value)),artwork);window.app=app;
  const covers=[...new Set(app.calendar.selection.dated.map(({item})=>item.cover).filter(value=>value.startsWith('assets/')))].slice(0,5);
  let completed=0;await Promise.allSettled(covers.map(src=>new Promise(resolve=>{const img=new Image();let done=false;const finish=()=>{if(done)return;done=true;entrance.progress(55+(++completed/Math.max(1,covers.length))*40,'让封面慢慢抵达');resolve();};img.onload=finish;img.onerror=finish;img.src=src;setTimeout(finish,5000);})));
  entrance.ready();
}catch(error){entrance.fail(error.message);console.error(error);}
