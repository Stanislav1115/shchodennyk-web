/* Мій щоденник — нативний шар Android (Capacitor).
   Локальні сповіщення, дії зі сповіщень, тихі години, автокопії, експорт через «Поділитися».
   Працює лише всередині Android-застосунку; у браузері нічого не робить. */
(function(){
'use strict';
const C=window.Capacitor;
if(!C||!C.isNativePlatform||!C.isNativePlatform())return;
const P=C.Plugins,LN=P.LocalNotifications,FS=P.Filesystem,SH=P.Share,AP=P.App,SS=P.SecureStoragePlugin,HTTP=P.CapacitorHttp;
const A=()=>window.APP;
const DEF={on:true,mOn:true,eOn:true,morning:'08:30',evening:'21:00',weekly:true,weeklyTime:'19:00',tasks:true,taskOffset:15,deadlines:true,habits:true,payments:true,budget:true,backup:true,quiet:true,qFrom:'22:30',qTo:'07:30'};
const LBL={mOn:'Ранкове планування',eOn:'Вечірній огляд',weekly:'Тижневий огляд (неділя)',tasks:'Задачі з часом',deadlines:'Дедлайни (за день)',habits:'Звички з часом нагадування',payments:'Регулярні платежі (за день)',budget:'Бюджет 80% і 100%',backup:'Нагадування про резервну копію',quiet:'Тихі години'};
const cfg=()=>({...DEF,...(((A().D('cfg'))||{}).notif||{})});
const st={perm:'unknown',exact:'unknown',last:'',err:'',count:0,backups:[]};
const toM=s=>{const[h,m]=String(s||'0:0').split(':').map(Number);return(h||0)*60+(m||0)};
const at=(d,t)=>{const[y,m,dd]=d.split('-').map(Number),mm=toM(t);return new Date(y,m-1,dd,Math.floor(mm/60),mm%60,0,0)};
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>1)%2000000000+1}
function quiet(dt,c){if(!c.quiet)return false;const m=dt.getHours()*60+dt.getMinutes(),f=toM(c.qFrom),t=toM(c.qTo);return f>t?(m>=f||m<t):(m>=f&&m<t)}
function shift(dt,c){if(!quiet(dt,c))return dt;const x=new Date(dt),t=toM(c.qTo);x.setHours(Math.floor(t/60),t%60,0,0);if(x<=dt)x.setDate(x.getDate()+1);return x}
const LS=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}};
const LSset=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};

/* ---- що і коли нагадувати (на 7 днів уперед) ---- */
function plan(now){const a=A(),c=cfg(),out=[],t0=a.today();now=now||new Date();if(!c.on)return out;
  const add=(key,dt,title,body,o={})=>{if(!(dt>now))return;const when=o.exact?dt:shift(dt,c);if(!(when>now))return;
    out.push({id:hash(key),title,body,schedule:{at:when,allowWhileIdle:true},channelId:'main',actionTypeId:o.type||'open',extra:{key,...(o.data||{})},group:o.group||undefined})};
  const ts=a.tasks().filter(t=>a.tOpen(t)&&!t.archived);
  for(let i=0;i<7;i++){const d=a.addDays(t0,i),dt=a.parse(d);
    if(c.mOn&&c.morning){const n=ts.filter(t=>t.date===d).length,h=a.habits().filter(h=>a.dueOn(h,d)).length;
      add('m|'+d,at(d,c.morning),'Сплануємо день?',`${n?`Задач на сьогодні: ${n}`:'Задач на сьогодні немає'}${h?`, звичок: ${h}`:''}. Оберіть три головні.`,{data:{view:'today'}})}
    if(c.eOn&&c.evening)add('e|'+d,at(d,c.evening),'Вечірній огляд','3 хвилини: що вдалося, звички, оцінка дня.',{data:{view:'today',rit:'e'}});
    if(c.weekly&&dt.getDay()===0)add('w|'+d,at(d,c.weeklyTime),'Тижневий огляд','Розберіть Вхідні, оцініть сфери й заплануйте тиждень.',{data:{view:'reviews'}});
    if(c.habits)a.habits().forEach(h=>{if(h.remindTime&&h.status!=='archived'&&a.dueOn(h,d)&&!a.doneOn(h,d))add('h|'+h.id+'|'+d,at(d,h.remindTime),h.name,'Час для звички',{type:'habit',group:'habits',data:{habit:h.id,d}})})}
  if(c.tasks)ts.forEach(t=>{if(!t.date||!t.time)return;const off=t.remind==null?+c.taskOffset:+t.remind;if(off<0)return;const dt=at(t.date,t.time);dt.setMinutes(dt.getMinutes()-off);
    add('t|'+t.id+'|'+t.date+'|'+t.time+'|'+off,dt,t.title,off?`Початок о ${t.time}`:'Час почати',{type:'task',exact:true,data:{task:t.id}})});
  if(c.deadlines)ts.forEach(t=>{if(t.deadline&&t.deadline>t0&&t.deadline<=a.addDays(t0,7))add('dl|'+t.id+'|'+t.deadline,at(a.addDays(t.deadline,-1),'10:00'),'Завтра дедлайн',t.title,{type:'task',data:{task:t.id}})});
  if(c.payments)a.list('rp_').forEach(r=>{if(r.active!==false&&r.next&&r.next>t0&&r.next<=a.addDays(t0,8))add('rp|'+r.id+'|'+r.next,at(a.addDays(r.next,-1),'10:00'),'Завтра платіж',`${r.name}: ${a.uah(+r.amount||0)}`,{data:{view:'money'}})});
  if(c.backup){const le=LS('nat.lastExport');if(!le||Date.now()-le>30*864e5){const d=a.addDays(t0,1);add('bk|'+d.slice(0,7),at(d,c.morning||'09:00'),'Час зробити резервну копію','Налаштування → «Усі дані (JSON)» → збережіть на Google Диск.',{data:{view:'settings'}})}}
  (LS('nat.snz')||[]).forEach(z=>{const dt=new Date(z.at);if(dt>now)out.push({id:hash('z|'+z.key+'|'+z.at),title:z.title,body:z.body,schedule:{at:dt,allowWhileIdle:true},channelId:'main',actionTypeId:z.type||'open',extra:{...z.extra,key:'z|'+z.key}})});
  return out.sort((x,y)=>x.schedule.at-y.schedule.at).slice(0,120)}

/* ---- синхронізація з Android: скасувати зайве, додати нове ---- */
let busy=false,again=false,deb=null;
async function sync(){if(busy){again=true;return}busy=true;
  try{if(st.perm!=='granted')return;const want=plan(),sig=JSON.stringify(want.map(n=>[n.id,+n.schedule.at,n.title,n.body]));
    if(sig===st.last)return;const pend=((await LN.getPending())||{}).notifications||[],ids=new Set(want.map(n=>n.id));
    const cancel=pend.filter(p=>!ids.has(+p.id)).map(p=>({id:+p.id}));if(cancel.length)await LN.cancel({notifications:cancel});
    if(want.length)await LN.schedule({notifications:want});st.last=sig;st.count=want.length;st.err=''}
  catch(e){st.err=String(e&&e.message||e)}
  finally{busy=false;if(again){again=false;sync()}}}
function budgetCheck(){const a=A(),c=cfg();if(!c.on||!c.budget||st.perm!=='granted')return;const m=a.today().slice(0,7),b=a.budFor(m);if(!b.total)return;
  const p=a.sumSpend(a.expMonth(m))/b.total*100,lvl=p>=100?100:p>=80?80:0,k='nat.bud.'+m,was=+(LS(k)||0);
  if(lvl>was){LSset(k,lvl);LN.schedule({notifications:[{id:hash('b|'+m+'|'+lvl),title:lvl>=100?'Бюджет перевищено':'Використано 80% бюджету',body:`Витрачено ${a.uah(Math.round(p*b.total/100))} з ${a.uah(b.total)}`,schedule:{at:new Date(Date.now()+1500)},channelId:'main',extra:{view:'money'}}]}).catch(()=>{})}}
function changed(){clearTimeout(deb);deb=setTimeout(()=>{sync();budgetCheck()},1200);mirrorSoon()}

/* ---- файл-дзеркало даних: кожна зміна пишеться ще й у файл (два слоти по черзі — недописаний файл не зіпсує попередній).
   Під час запуску: якщо у файлі новіша ревізія, ніж у localStorage (переповнення, очищення), дані беруться з файлу. ---- */
let mReady=false,mDeb=null,mLast=0,mSlot=0,mErr='',mBusy=false;
async function readMirror(){let best=null;for(const s of ['a','b']){try{const r=await FS.readFile({path:'data/mirror-'+s+'.json',directory:'DATA',encoding:'utf8'});
    const o=JSON.parse(r.data);if(o&&o.docs&&+o.rev&&(!best||+o.rev>+best.rev))best={rev:+o.rev,docs:o.docs,slot:s}}catch(e){}}return best}
async function checkMirror(){const a=A();try{const m=await readMirror();if(m){mSlot=m.slot==='a'?1:0;mLast=m.rev;
    if(m.rev>a.bootRev()){a.replaceDocs(m.docs,m.rev);a.logErr('Дані відновлено з файлу-дзеркала (у localStorage не було останніх змін)');a.flash('Останні зміни відновлено з файлу на телефоні')}}}
  catch(e){a.logErr('Дзеркало, читання: '+(e&&e.message||e))}finally{mReady=true;saveMirror()}}
function mirrorSoon(){clearTimeout(mDeb);mDeb=setTimeout(saveMirror,1500)}
async function saveMirror(){if(!mReady)return;if(mBusy){mirrorSoon();return}const a=A(),rev=a.rev();if(!rev||rev===mLast)return;mBusy=true;
  try{const s=mSlot?'b':'a';await FS.writeFile({path:'data/mirror-'+s+'.json',data:JSON.stringify({app:'shchodennyk',rev,docs:a.mirrorDocs()}),directory:'DATA',encoding:'utf8',recursive:true});
    mSlot^=1;mLast=rev;mErr=''}
  catch(e){mErr=String(e&&e.message||e);a.logErr('Дзеркало, запис: '+mErr)}finally{mBusy=false}}

/* ---- дії зі сповіщення ---- */
function snooze(n,min){const z=LS('nat.snz')||[],t=Date.now()+min*60000;z.push({key:(n.extra&&n.extra.key)||String(n.id),at:t,title:n.title,body:n.body,type:n.actionTypeId,extra:n.extra||{}});LSset('nat.snz',z.filter(x=>x.at>Date.now()).slice(-30));st.last='';sync()}
async function onAction(ev){const a=A(),n=ev.notification||{},x=n.extra||{},act=ev.actionId;
  if(act==='done'&&x.task&&a.D(x.task))a.patch(x.task,{done:true,doneAt:a.today(),status:'done'});
  else if(act==='tmr'&&x.task&&a.D(x.task)){const t=a.D(x.task);a.patch(x.task,{date:a.addDays(a.today(),1),moved:(t.moved||0)+1,movedAt:a.today()})}
  else if(act==='hdone'&&x.habit&&a.D(x.habit)){const h=a.D(x.habit),d=x.d||a.today();a.patch(x.habit,{days:{[d]:a.isQ(h)?(+h.target||1):true}})}
  else if(/^snooze(\d+)$/.test(act))snooze(n,+act.slice(6));
  else if(act==='skip'){}
  else{if(x.task&&a.D(x.task))a.openTask(x.task);else if(x.habit)a.go('habits');else if(x.view){a.go(x.view);if(x.rit)setTimeout(()=>{a.S.ov={k:'rit',type:x.rit,step:0};a.render()},200)}}
  changed()}

/* ---- автокопії в пам'ять застосунку (останні 10 днів) ---- */
async function autoBackup(){try{const a=A(),d=a.today(),name='backup-'+d+'.json';if(LS('nat.autobk')===d)return;
    await FS.writeFile({path:'backups/'+name,data:JSON.stringify(a.exportObj()),directory:'DATA',encoding:'utf8',recursive:true});LSset('nat.autobk',d);
    const ls=((await FS.readdir({path:'backups',directory:'DATA'}))||{}).files||[],names=ls.map(f=>typeof f==='string'?f:f.name).filter(n=>/^backup-.*\.json$/.test(n)).sort();
    for(const old of names.slice(0,-10))await FS.deleteFile({path:'backups/'+old,directory:'DATA'}).catch(()=>{});st.backups=names.slice(-10).reverse()}catch(e){A().logErr('Автокопія: '+(e&&e.message||e))}}
async function listBackups(){try{const ls=((await FS.readdir({path:'backups',directory:'DATA'}))||{}).files||[];st.backups=ls.map(f=>typeof f==='string'?f:f.name).filter(n=>/^backup-/.test(n)).sort().reverse()}catch(e){st.backups=[]}}

/* ---- експорт: «Поділитися» (Google Диск, Telegram, пошта) ---- */
async function share(name,text){const a=A();try{const r=await FS.writeFile({path:name,data:text,directory:'CACHE',encoding:'utf8'});
    await SH.share({title:name,files:[r.uri]});if(/\.json$/.test(name)){LSset('nat.lastExport',Date.now());changed()}}
  catch(e){if(!/cancel/i.test(String(e&&e.message||e)))a.flash('Не вдалося поділитися файлом: '+(e&&e.message||e))}}

/* ---- Monobank API: токен лише в захищеному сховищі Android (Keystore), запити не частіше 1 на 60 с ---- */
const MKEY='mono.token',MB='https://api.monobank.ua',GAP=+window.__monoGap||61000; // __monoGap задають лише автотести
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function monoToken(){if(!SS)return '';try{const r=await SS.get({key:MKEY});return (r&&r.value)||''}catch(e){return ''}}
let mQ=Promise.resolve();
function monoReq(path,onWait){const run=async()=>{const tk=await monoToken();if(!tk)throw{code:'no_token'};if(!HTTP)throw{code:'network'};
    const gap=GAP-(Date.now()-(+(LS('nat.monoLast')||0)));if(gap>0){if(onWait)onWait(gap);await sleep(gap)}
    LSset('nat.monoLast',Date.now());let r;
    try{r=await HTTP.get({url:MB+path,headers:{'X-Token':tk},connectTimeout:20000,readTimeout:40000})}catch(e){throw{code:'network'}}
    if(r.status===429)throw{code:'rate'};if(r.status===401||r.status===403)throw{code:'token'};if(r.status!==200)throw{code:'http',status:r.status};
    let d=r.data;if(typeof d==='string'){try{d=JSON.parse(d)}catch(e){throw{code:'format'}}}return d};
  const p=mQ.then(run,run);mQ=p.catch(()=>{});return p}
const mono={
  available:!!(SS&&HTTP),
  has:async()=>!!(await monoToken()),
  set:async v=>{v=String(v||'').trim();if(!/^[A-Za-z0-9_\-]{20,120}$/.test(v))throw{code:'format'};await SS.set({key:MKEY,value:v})},
  clear:async()=>{try{await SS.remove({key:MKEY})}catch(e){}},
  clientInfo:w=>monoReq('/personal/client-info',w),
  statement:(acc,from,to,w)=>monoReq('/personal/statement/'+encodeURIComponent(acc)+'/'+Math.floor(from)+'/'+Math.floor(to),w)};

/* ---- інтерфейс у «Налаштуваннях» ---- */
function settingsHtml(){const c=cfg(),e=A().esc,tm=(k)=>`<input type="time" data-nat="${k}" value="${e(c[k]||'')}">`,ck=k=>`<label class="ck"><input type="checkbox" data-nat="${k}" ${c[k]?'checked':''}> ${LBL[k]||k}</label>`;
  return `<section class="pan wide"><h2>Сповіщення на телефоні</h2>
   <div class="kv"><span>Дозвіл на сповіщення</span><span>${st.perm==='granted'?'надано':'немає'}</span><span>Точний час</span><span>${st.exact==='granted'?'дозволено':st.exact==='denied'?'не дозволено':'—'}</span><span>Заплановано</span><span>${st.count} на 7 днів</span>${st.err?`<span>Помилка</span><span>${e(st.err)}</span>`:''}</div>
   <div class="f">${st.perm!=='granted'?'<button class="btn pri" data-act="nat" data-n="perm">Дозволити сповіщення</button>':''}${st.exact==='denied'?'<button class="btn" data-act="nat" data-n="exact">Дозволити точний час</button>':''}<button class="btn" data-act="nat" data-n="test">Тестове сповіщення</button><button class="btn" data-act="nat" data-n="battery">Робота у фоні</button></div>
   <label class="ck"><input type="checkbox" data-nat="on" ${c.on?'checked':''}> <b>Усі нагадування</b></label>
   <div class="fg">${ck('mOn')}${tm('morning')}${ck('eOn')}${tm('evening')}${ck('weekly')}${tm('weeklyTime')}</div>
   ${ck('tasks')}<label>За скільки хвилин нагадувати про задачу <input type="number" min="0" data-nat="taskOffset" value="${+c.taskOffset}" style="width:90px"></label>
   ${ck('deadlines')}${ck('habits')}${ck('payments')}${ck('budget')}${ck('backup')}
   <div class="fg">${ck('quiet')}<label>з ${tm('qFrom')}</label><label>до ${tm('qTo')}</label></div>
   <p class="note">Нагадування заплановані в самому телефоні й приходять навіть при закритому застосунку. У тихі години вони переносяться на ранок, крім задач, для яких ви самі вказали час. Якщо сповіщення запізнюються: Налаштування Android → Програми → Мій щоденник → Акумулятор → «Без обмежень».</p></section>
  <section class="pan wide"><h2>Автокопії на телефоні</h2><p class="note">Щодня застосунок зберігає копію всередині себе (останні 10 днів). Вони зникнуть, якщо видалити застосунок, тож раз на місяць робіть експорт на Google Диск кнопкою «Усі дані (JSON)».</p>
   <ul class="ls">${st.backups.map(n=>`<li class="row"><span class="tx">${e(n.replace('backup-','').replace('.json',''))}</span><button class="btn" data-act="nat" data-n="restore:${e(n)}">Відновити</button></li>`).join('')||'<li class="empty">Копій ще немає.</li>'}</ul></section>`}
function change(t){const k=t.dataset.nat;let v=t.type==='checkbox'?t.checked:t.value;if(k==='taskOffset')v=Math.max(0,+v||0);A().patch('cfg',{notif:{[k]:v}});st.last='';changed()}
async function action(n){const a=A();
  if(n==='perm'){await perms(true);a.render()}
  else if(n==='exact'){try{await LN.changeExactNotificationSetting()}catch(e){a.flash('Відкрийте: Налаштування → Програми → Мій щоденник → Будильники й нагадування')}}
  else if(n==='battery')a.flash('Налаштування Android → Програми → Мій щоденник → Акумулятор → «Без обмежень»');
  else if(n==='test'){if(st.perm!=='granted')await perms(true);await LN.schedule({notifications:[{id:hash('test'+Date.now()),title:'Тест: Мій щоденник',body:'Сповіщення працюють. Спробуйте кнопки нижче.',schedule:{at:new Date(Date.now()+5000),allowWhileIdle:true},channelId:'main',actionTypeId:'task',extra:{key:'test'}}]});a.flash('Сповіщення прийде за 5 секунд. Можна згорнути застосунок.')}
  else if(n.startsWith('restore:')){try{const r=await FS.readFile({path:'backups/'+n.slice(8),directory:'DATA',encoding:'utf8'});a.preview(JSON.parse(r.data),'Автокопія '+n.slice(15,25));scrollTo(0,0)}catch(e){a.flash('Не вдалося прочитати копію')}}}
async function perms(ask){try{let p=await LN.checkPermissions();if(p.display!=='granted'&&ask)p=await LN.requestPermissions();st.perm=p.display}catch(e){st.perm='denied'}
  try{const x=await LN.checkExactNotificationSetting();st.exact=x.exact_alarm||'unknown'}catch(e){st.exact='unknown'}}

async function init(){
  await checkMirror();
  try{await LN.createChannel({id:'main',name:'Нагадування',description:'Задачі, звички, ритуали, платежі',importance:4,visibility:0,vibration:true})}catch(e){}
  try{await LN.registerActionTypes({types:[
    {id:'task',actions:[{id:'done',title:'Виконано'},{id:'snooze30',title:'+30 хв'},{id:'tmr',title:'На завтра'}]},
    {id:'habit',actions:[{id:'hdone',title:'Відмітити'},{id:'snooze60',title:'+1 год'}]},
    {id:'open',actions:[{id:'snooze60',title:'Пізніше'}]}]})}catch(e){}
  LN.addListener('localNotificationActionPerformed',onAction);
  if(AP){AP.addListener('appStateChange',s=>{if(!s.isActive){clearTimeout(mDeb);saveMirror();return}if(s.isActive){clearShown();A().render();st.last='';sync();budgetCheck();autoBackup();if(A().monoAuto)A().monoAuto();if(A().fxAuto)A().fxAuto()}});
    AP.addListener('backButton',()=>{if(A().closeOv())return;if(location.hash&&location.hash!=='#today')history.back();else AP.minimizeApp()})}
  clearShown();await perms(true);await listBackups();sync();budgetCheck();setTimeout(autoBackup,4000);setTimeout(()=>{if(A().monoAuto)A().monoAuto()},6000);
  setInterval(()=>{st.last='';sync()},15*60000)}
/* курси валют: публічний API Monobank (без токена; ліміт 1 запит на 5 хв — застосунок просить не частіше ніж раз на 6 год) */
const clearShown=()=>{try{if(LN.removeAllDeliveredNotifications)LN.removeAllDeliveredNotifications().catch(()=>{})}catch(e){}};
/* кроки: Health Connect через власний модуль StepsPlugin (лише читання) */
const STP=P.Steps;
const steps=STP?{status:()=>STP.status(),request:()=>STP.request(),settings:()=>STP.settings(),
  day:async d=>{const s=await STP.status();if(!s.available)return{st:'na'};if(!s.granted)return{st:'denied'};const r=await STP.day({date:d});return{st:'ok',v:+r.steps||0}}}:null;
async function fx(){const r=await HTTP.get({url:MB+'/bank/currency',headers:{}});if(r.status!==200)throw{code:'http',status:r.status};return typeof r.data==='string'?JSON.parse(r.data):r.data}
window.NATIVE={shareText:t=>SH.share({title:'Контекст для ChatGPT',text:t,dialogTitle:'Надіслати в ChatGPT'}),changed,share,settingsHtml,change,action,mono,fx,steps,mirror:true,diag:()=>({mirrorAt:mLast,mirrorErr:mErr,backups:st.backups.length}),_plan:plan,_st:st,_mirror:{save:saveMirror,read:readMirror}};
const go=()=>{if(!window.APP)return setTimeout(go,100);init();if(steps&&A().S.view==='today')A().render()};go();
})();
