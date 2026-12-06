import { writeFile, mkdir } from 'node:fs/promises';
const pages = await (await fetch('http://127.0.0.1:9224/json')).json();
const page = pages.find(p => p.type === 'page' && (p.url === 'about:blank' || p.url.includes('127.0.0.1:8765')));
if (!page) throw new Error('Open a dedicated debug browser on port 9224.');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map(), errors = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id) { const cb = pending.get(m.id); pending.delete(m.id); if (m.error) cb?.reject(m.error); else cb?.resolve(m.result); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ': ' + m.params.exceptionDetails.exception?.description); });
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
async function evaluate(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
const pause = ms => new Promise(r => setTimeout(r, ms));
const click = selector => evaluate(`{const s=${JSON.stringify(selector)}; if(!document.querySelector(s) && s.startsWith('[data-tab=')) document.querySelector('[data-tab="settings"]').click(); document.querySelector(s).click();}`);
const value = async (selector,v) => {
    const match=selector.match(/^\[data-field=(?:"([^"]+)"|([^\]]+))\]$/);
    const field=match && (match[1] || match[2]);
    const pageField=field && await evaluate(`{const e=document.querySelector(${JSON.stringify(selector)});!e || e.readOnly}`);
    if(pageField) await click('[data-action=page-edit]');
    const actual=pageField?'[data-page-field="'+field+'"]':selector;
    await evaluate(`{const e=document.querySelector(${JSON.stringify(actual)});if(!e) throw Error('Missing field '+${JSON.stringify(actual)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change',{bubbles:true}));}`);
    if(pageField) await click('[data-action=editor-save]');
};

const assert = (ok, text) => { if (!ok) throw new Error(text); console.log('PASS', text); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled',{cacheDisabled:true});
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:8765/demo.html?demo' }); await pause(800);
await evaluate("localStorage.removeItem('qh-demo-v2')"); await send('Page.reload'); await pause(600);
assert(await evaluate("!!document.querySelector('#qh-panel .qh-shell')"), 'demo renders');
assert(await evaluate("document.querySelector('.qh-stamp').textContent.includes('День 1')"), 'story begins on day one');
await captureOverview();
await click('[data-tab=dossier]');
await value('[data-field=gender]','female');
assert(await evaluate("!!document.querySelector('.qh-blank-fields:not([open]) [data-field=notes]')"), 'empty dossier fields start collapsed');
await evaluate('document.fonts.ready.then(()=>true)');
await mkdir('previews', { recursive: true });
async function captureSheet(name) {
    await evaluate("{const note=document.querySelector('body>p');if(note) note.style.visibility='hidden';}");
    const clip = await evaluate("{const r=document.querySelector('#qh-panel').getBoundingClientRect();const top=Math.max(0,r.top-3);({x:Math.max(0,r.left-4),y:top,width:r.width+8,height:r.bottom-top+5,scale:1})}");
    await writeFile('previews/'+name+'.png',Buffer.from((await send('Page.captureScreenshot',{clip})).data,'base64'));
}
async function captureOverview() {
    // Populate only the isolated test chat for a realistic density check.
    await evaluate(`{
        const demo=JSON.parse(localStorage.getItem('qh-demo-v2')), rec=demo.metadata.quietHealthJournal;
        window.sessionStorage.setItem('qh-preview-original',JSON.stringify(demo));
        const who='char:alex.png';
        rec.base[who]={...rec.base[who],gender:'female',age:'34',height:'170',cycle:{enabled:true,length:28,bleeding:5,startDay:-5},pregnancy:{enabled:true},allergies:'Пенициллин',notes:'Наблюдать за восстановлением плеча.'};
        for(let day=0;day<7;day++){
            rec.manual.push({id:'sample-time-'+day,anchor:'start',event:{type:'time',day}});
            rec.manual.push({id:'sample-measure-'+day,anchor:'start',event:{type:'measurement',who,temperature:[36.8,37.1,37.4,37,36.9,36.7,36.6][day],pulse:[74,77,73,72,74,71,72][day],pressure:'120/80',respiration:16,saturation:98}});
        }
        rec.manual.push({id:'sample-wound',anchor:'start',event:{type:'injury',who,id:'w1',zone:'rightArm',text:'Ушиб правого плеча',severity:'mild'}});
        localStorage.setItem('qh-demo-v2',JSON.stringify(demo));
    }`);
    await send('Page.reload'); await pause(450);
    await mkdir('previews', {recursive:true});
    await captureSheet('overview-desktop');
    await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
    await pause(200);
    await captureSheet('overview-mobile');
    await send('Emulation.setDeviceMetricsOverride', {width:1280,height:1000,deviceScaleFactor:1,mobile:false});
    await evaluate("localStorage.setItem('qh-demo-v2',sessionStorage.getItem('qh-preview-original'))");
    await send('Page.reload'); await pause(450);
}
await click('[data-field="cycle.enabled"]');
await captureSheet('desktop');
await click('[data-field="cycle.enabled"]');
await click('.qh-blank-fields summary');
await value('[data-field="notes"]', '<script>alert(1)</script> заметка');
await click('[data-action=page-edit]'); await value('[data-page-field=newInjuryText]', 'Саднящий укус'); await click('[data-action=editor-save]');
assert(await evaluate("document.querySelectorAll('.qh-record').length===1"), 'injury added');
await click('[data-action=page-edit]');await value('[data-page-field=newInjuryText]','Второй порез');await click('[data-action=editor-save]');
assert(await evaluate("document.querySelectorAll('.qh-record').length===2"), 'separate page saves create distinct injuries');
await click('[data-action="flip"]'); assert(await evaluate("!!document.querySelector('[data-zone=" + '"buttocks"' + "]')"), 'back silhouette');
await click('[data-tab="cycle"]'); await click('[data-field="cycle.enabled"]'); await click('[data-action="pregnancy-manual"]'); await value('#qh-weeks', '8'); await click('[data-action="editor-save"]');
assert(await evaluate("document.querySelector('.qh-content').textContent.includes('недель + 0')"), 'manual pregnancy');
await click('[data-tab="pregnancy"]');
assert(await evaluate("document.querySelector('.qh-chart .qh-phase-track [aria-current=step]').textContent.includes('1 триместр')"),'pregnancy sheet shows active trimester');
assert(await evaluate("!document.querySelector('.qh-anatomy,[data-zone]')"), 'pregnancy sheet has no injury mannequin');
assert(await evaluate("document.querySelector('.qh-now').getBoundingClientRect().top < document.querySelector('.qh-leaves').getBoundingClientRect().top"), 'health overview precedes navigation');
await captureSheet('pregnancy');
await value('[data-field="pregnancy.findings"]','Контрольное наблюдение');
assert(await evaluate(`document.querySelector('[data-field="pregnancy.findings"]').value==='Контрольное наблюдение'`), 'page editor saves fetal findings');
await click('[data-tab="illness"]');
await click('[data-illness-action="start"]');
await value('[data-treatment-note]', 'Лечение по сюжету');
await click('[data-illness-action="treat"]');
const remaining = await evaluate("document.querySelector('.qh-cards small').textContent");
await click('[data-rule-edit]');
await value('#qe-name', 'Тестовое состояние');
await click('[data-action="editor-save"]');
assert(await evaluate("document.querySelector('.qh-cards small').textContent") === remaining, 'editing illness preserves treatment');
await click('[data-tab="history"]');
assert(await evaluate("document.querySelector('.qh-content').textContent.includes('Лечение по сюжету')"), 'treatment note appears in history');
await click('[data-tab="scan"]'); await click('[data-action="sources"]'); await pause(200); await click('[data-action="local-scan"]');
assert(await evaluate("document.querySelectorAll('[data-accept]').length>0"), 'card and embedded book search');
await click('[data-tab="settings"]');
for (const theme of ['paper','wine','night','botanical']) { await click(`[data-theme="${theme}"]`); assert(await evaluate(`document.querySelector('#qh-panel').dataset.theme==='${theme}'`), 'theme '+theme); }
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
for (const tab of ['dossier','illness','pregnancy','scan','history','settings']) { await click(`[data-tab="${tab}"]`); assert(await evaluate("document.querySelector('.qh-content').scrollWidth<=document.querySelector('.qh-content').clientWidth+1"), 'no horizontal overflow '+tab); }
await click('[data-tab="dossier"]');
await value('[data-field=notes]','Длинная запись '.repeat(80));
assert(await evaluate("{const f=document.querySelector('[data-field=notes]');f.clientHeight>=f.scrollHeight && f.clientHeight>100}"), 'long mobile notes expand');
await value('[data-field="notes"]', '<script>alert(1)</script> заметка');
await click('[data-tab="dossier"]');
await captureSheet('mobile');
await send('Page.reload'); await pause(500); await click('[data-tab=dossier]'); assert(await evaluate("document.querySelector('[data-field=" + '"notes"' + "]').value.includes('<script>')"), 'escaped notes persist after reload');
assert(errors.length === 0, 'no browser exceptions: '+errors.join(';'));
await click('[data-action="person-add"]');
await value('#qh-new-name', 'Child NPC'); await value('#qh-new-age', '5'); await click('[data-action="editor-save"]');
assert(await evaluate("document.querySelector('.qh-name-tabs [aria-selected=true]').textContent.includes('Child NPC')"), 'custom persona tab created');
await value('[data-field="notes"]', 'Separate health profile');
await click('[data-person="char:alex.png"]');
assert(await evaluate("!document.querySelector('[data-field=notes]').value.includes('Separate health profile')"), 'custom profile isolated');
await send('Page.reload'); await pause(500);
assert(await evaluate("[...document.querySelectorAll('[data-person]')].some(e=>e.textContent.includes('Child NPC'))"), 'custom tab persists');
await click('#qh-launch'); assert(await evaluate("document.querySelector('#qh-panel').hidden"), 'heart closes open panel');
await click('#qh-launch'); assert(await evaluate("!document.querySelector('#qh-panel').hidden"), 'heart reopens panel');
for (const [width,height] of [[320,568],[390,844],[390,400],[844,390]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor:1, mobile:true }); await pause(150);
    assert(await evaluate(`{ const r=document.querySelector('#qh-panel').getBoundingClientRect(); r.left>=0 && r.top>=0 && r.right<=${width}+1 && r.bottom<=${height}+1; }`), `panel within viewport ${width}x${height}`);
    assert(await evaluate("{const s=document.querySelector('.qh-shell'),c=document.querySelector('.qh-content');c.scrollTop=c.scrollHeight;s.scrollTop=s.scrollHeight; const f=document.querySelector('footer').getBoundingClientRect(),r=s.getBoundingClientRect();f.bottom<=r.bottom+1;}"), `footer reachable ${width}x${height}`);
}
await click('[data-person="char:alex.png"]');
await click('[data-action="genome"]');
await click('[data-person^="user:"]');
await click('[data-action="genome"]');
await click('[data-person^="rp:"]');
await value('#qh-parent-first', 'char:alex.png');
const otherParent = await evaluate("document.querySelector('[data-person^=\"user:\"]').dataset.person");
await value('#qh-parent-second', otherParent);
await click('[data-action="genome"]');
const inherited = await evaluate("document.querySelector('.qh-genetics').textContent");
await send('Page.reload'); await pause(500); await click('[data-person^="rp:"]');
assert(await evaluate("document.querySelector('.qh-genetics').textContent") === inherited && !await evaluate("!!document.querySelector('[data-action=genome]')"), 'inherited profile survives reload and cannot be rerolled');
assert(errors.length === 0, 'all interactive scenarios finished without browser exceptions');
await evaluate(`{const d=JSON.parse(localStorage.getItem('qh-demo-v2'));d.settings.connectionManager={profiles:[{id:'mobile-test',name:'Мобильный профиль'}]};localStorage.setItem('qh-demo-v2',JSON.stringify(d));}`);
await send('Page.reload'); await pause(500);
await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
await send('Emulation.setTouchEmulationEnabled', { enabled:true });
async function tap(selector) {
    if (selector.startsWith('[data-person') && !await evaluate("document.querySelector('#qh-panel').classList.contains('qh-switching')"))
        await tap('[data-action=patient-switch]');
    await evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.getClientRects().length).scrollIntoView({block:'center',behavior:'instant'})`); await pause(450);
    const point = await evaluate(`{const e=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.getClientRects().length);const r=e.getBoundingClientRect();({x:r.left+r.width/2,y:r.top+r.height/2})}`);
    await send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[point]});
    await send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
    await pause(150);
}
await pause(400);
await tap('[data-action=patient-switch]');
assert(await evaluate("getComputedStyle(document.querySelector('.qh-name-tabs')).display==='flex'"), 'mobile patient picker opens the character tabs');
await tap('[data-person="char:alex.png"]');
assert(await evaluate("document.querySelector('.qh-name-tabs [aria-selected=true]').dataset.person==='char:alex.png'"), 'touch selects character tab');
await tap('[data-person^="user:"]');
assert(await evaluate("document.querySelector('.qh-name-tabs [aria-selected=true]').dataset.person.startsWith('user:')"), 'touch switches to next character');
assert(await evaluate("!document.querySelector('[data-action=fill]')"), 'fill is absent from main sheet');
assert(await evaluate("!document.querySelector('.qh-pencil,[data-edit-field]') && document.querySelectorAll('[data-action=page-edit]').length===1"), 'one page edit action replaces scattered pencils');
const beforeEdit=await evaluate("document.querySelector('.qh-now').textContent");
await tap('[data-action=page-edit]');
await value('[data-page-field=temperature]','37.4');
await value('[data-page-field=mental]','Тревога');
await value('[data-page-field=physical]','Тошнота');
await value('[data-page-field=conditions]','Ручная запись');
assert(await evaluate("document.querySelector('.qh-now').textContent")===beforeEdit,'draft does not change saved status before Save');
assert(await evaluate("[...document.querySelectorAll('[data-person]')].every(e=>e.disabled)"), 'draft stays attached to one character');
await tap('[data-action=editor-cancel]');
assert(await evaluate("document.querySelector('.qh-now').textContent")===beforeEdit,'Cancel discards all page edits');
await tap('[data-action=page-edit]');
await value('[data-page-field=temperature]','37.4');
await value('[data-page-field=mental]','Тревога');
await value('[data-page-field=physical]','Тошнота');
await value('[data-page-field=conditions]','Ручная запись');
await tap('[data-action=editor-save]');
await send('Page.reload'); await pause(500); await tap('[data-person^="user:"]');
assert(await evaluate("{const t=document.querySelector('.qh-now').textContent;t.includes('37,4') && t.includes('Тревога') && t.includes('Тошнота') && t.includes('вручную')}"), 'all page statuses persist on reload');
assert(await evaluate("document.querySelector('[data-field=conditions]').value==='Ручная запись'"), 'page medical text persists');
await tap('[data-action=page-edit]');
await value('[data-page-field=temperature]','99');
await value('[data-page-field=conditions]','Не должно сохраниться');
await tap('[data-action=editor-save]');
assert(await evaluate("!!document.querySelector('.qh-page-editor')"), 'invalid temperature keeps draft open');
await tap('[data-action=editor-cancel]');
assert(await evaluate("document.querySelector('[data-field=conditions]').value==='Ручная запись'"), 'invalid save commits none of the fields');
await tap('[data-tab="settings"]');
assert(await evaluate("!!document.querySelector('.qh-fill-settings [data-action=fill]')"), 'fill is available inside settings');
await value('[data-setting=connection]', 'mobile-test');
await send('Page.reload'); await pause(500);
await tap('[data-tab="settings"]');
assert(await evaluate("document.querySelector('[data-setting=connection]').value==='mobile-test'"), 'touch-selected connection persists on mobile');
await evaluate("localStorage.removeItem('qh-host-case')");
// Exercise the real extension entry point using the host API contract and a deterministic provider.
await send('Page.addScriptToEvaluateOnNewDocument',{source:`
  window.scanCalls=0;
  const host={extensionPrompts:{},setExtensionPrompt(key,value){this.extensionPrompts[key]={value};},chatId:'integration-test',chatMetadata:{},chat:[],characterId:0,name1:'Игрок',characters:[{name:'Алекс',avatar:'a',data:{description:'У Алекса мигрень.',character_book:{entries:[{content:'Алекс реагирует на пыльцу.'}]}}}],extensionSettings:{connectionManager:{profiles:[{id:'test',name:'Тест'}]}},ConnectionManagerRequestService:{async sendRequest(id,messages){window.scanCalls++; const data=JSON.parse(messages[1].content);window.lastScanSize=data.sources.reduce((n,s)=>n+s.text.length,0); if(data.sources.length!==2) throw Error('Both sources required'); return {content:JSON.stringify({items:[{field:'conditions',text:'Мигрень',source:data.sources[0].id,rule:'migraine'},{field:'allergies',text:'Пыльца',source:data.sources[1].id}]})};}}};const saved=JSON.parse(localStorage.getItem('qh-host-case') || 'null');
  if (saved) {host.chat=saved.chat;host.chatMetadata=saved.metadata;host.extensionSettings=saved.settings;}
  host.saveChat=host.saveMetadataDebounced=host.saveSettingsDebounced=()=>localStorage.setItem('qh-host-case',JSON.stringify({chat:host.chat,metadata:host.chatMetadata,settings:host.extensionSettings}));
  const handlers={};
  host.eventTypes=Object.fromEntries(['CHAT_CHANGED','MESSAGE_RECEIVED','MESSAGE_EDITED','MESSAGE_SWIPED','MESSAGE_DELETED','GENERATION_STARTED','GENERATION_ENDED'].map(k=>[k,k]));
  host.eventSource={on(k,fn){(handlers[k] ||= []).push(fn);}};
  window.healthEmit=(k,...args)=>(handlers[k] || []).forEach(fn=>fn(...args));
  window.healthHost=host;window.SillyTavern={getContext:()=>host};`});
await send('Page.reload');await pause(500);await click('#qh-launch');await click('[data-tab="settings"]');await value('[data-setting=connection]','test');await click('[data-action=fill]');await pause(150);await click('[data-tab="dossier"]');
assert(await evaluate("window.scanCalls===1 && document.querySelector('[data-field=conditions]').value==='Мигрень' && document.querySelector('[data-field=allergies]').value==='Пыльца'"),'one click fills two fields from card and lorebook');
await click('[data-tab=settings]');await click('[data-action=fill]');await pause(150);await click('[data-tab=dossier]');assert(await evaluate("document.querySelector('[data-field=conditions]').value==='Мигрень'"),'repeat scan preserves a single copy');
await click('[data-tab=settings]');await value('[data-setting=sourceLimit]','150001');
assert(await evaluate("!document.querySelector('[data-setting=sourceLimit]').hasAttribute('max')"),'source budget input has no maximum');
await evaluate("window.healthHost.characters[0].data.description='A'.repeat(70000)+'Мигрень';window.healthHost.saveChat()");
await send('Page.reload');await pause(500);await click('#qh-launch');await click('[data-tab=settings]');
assert(await evaluate("document.querySelector('[data-setting=sourceLimit]').value==='150001'"),'large custom source budget persists after reload');
await evaluate("window.healthHost.characters[0].data.description='A'.repeat(70000)+'Мигрень'");
await click('[data-action=fill]');await pause(150);
assert(await evaluate("window.lastScanSize>70000"),'fill request receives full long card without hidden text truncation');
await click('[data-tab=dossier]');


await value('[data-field=age]','25');
await click('[data-tab=cycle]');await click('[data-field="cycle.enabled"]');
await evaluate(`{
const h=window.healthHost;
h.chat.push({name:'Алекс',send_date:'stable-date',mes:'Прошло три дня. Подтвердили беременность.<!--QH:'+JSON.stringify({v:3,day:3,timeQuote:'Прошло три дня',events:[{type:'gestation',who:'char:a',action:'confirmed',weeks:8},{type:'status',who:'char:a',field:'physical',text:'Лежит на диване'}]})+'-->'});
window.healthEmit('MESSAGE_RECEIVED');
}`);
await click('[data-tab=pregnancy]');
assert(await evaluate("document.querySelector('.qh-stamp').textContent.includes('День 4') && document.querySelector('.qh-term strong').textContent.includes('6 нед.')"),'RP pregnancy has separate conception age and preserved day');
assert(await evaluate("!document.querySelector('.qh-content').textContent.includes('Лежит на диване')"),'nonmedical activities rejected by the tracker');
await evaluate(`{
const h=window.healthHost;
h.chat[0].mes=h.chat[0].mes.split('<!--')[0];h.chat[0].extra={};
window.healthEmit('MESSAGE_RECEIVED');
h.chatMetadata={};h.saveChat();
}`);
await send('Page.reload');await pause(500);await click('#qh-launch');await click('[data-tab=pregnancy]');
assert(await evaluate("document.querySelector('.qh-stamp').textContent.includes('День 4') && document.querySelector('.qh-term strong').textContent.includes('6 нед.')"),'day and pregnancy survive lost marker, lost ids and missing metadata on reload');
await click('[data-tab=settings]');await click('[data-option=autoEvents]');await click('[data-tab=pregnancy]');
assert(await evaluate("document.querySelector('.qh-term strong').textContent.includes('6 нед.')"),'turning off future tracking preserves past pregnancy');
await evaluate("window.savedChat=structuredClone(window.healthHost.chat);window.healthHost.chat=[];window.healthEmit('CHAT_CHANGED')");
assert(await evaluate("document.querySelector('.qh-stamp').textContent.includes('День 4')"),'temporary empty chat does not reset time');
await evaluate("window.healthHost.chatId='other';window.healthHost.chatMetadata={};window.healthEmit('CHAT_CHANGED')");
assert(await evaluate("document.querySelector('.qh-stamp').textContent.includes('День 1')"),'a different chat starts its own story');
await evaluate("window.healthHost.chatId='integration-test';window.healthHost.chat=window.savedChat;window.healthHost.chatMetadata={};window.healthEmit('CHAT_CHANGED')");
await click('[data-tab=pregnancy]');
assert(await evaluate("document.querySelector('.qh-stamp').textContent.includes('День 4') && document.querySelector('.qh-term strong').textContent.includes('6 нед.')"),'returning to previous chat restores its pregnancy');
await evaluate("window.healthHost.chat[0].mes='Другой вариант сцены.';window.healthEmit('MESSAGE_SWIPED')");
assert(await evaluate("document.querySelector('.qh-stamp').textContent.includes('День 1') && !document.querySelector('.qh-term')"),'a replaced RP outcome is excluded from the new branch');
assert(errors.length===0,'no browser exceptions in recovery scenarios');

await send('Emulation.setDeviceMetricsOverride',{width:1280,height:1120,deviceScaleFactor:1,mobile:false});
await click('[data-action=person-add]');await value('#qh-new-name','Серена');await value('#qh-new-age','21');await click('[data-action=editor-save]');
await value('[data-field=sex]','female');await value('[data-field=gender]','female');
await value('[data-field=conditions]','Ортостатическая гипотензия');await value('[data-field=allergies]','Цитрусовые');
await value('[data-field=traits]','Чувствительная кожа. Склонность к укачиванию.');
await click('[data-tab=cycle]');await click('[data-field="cycle.enabled"]');await value('[data-field="cycle.symptoms"]','Умеренные спазмы, утомляемость');
await click('[data-tab=dossier]');await captureSheet('desktop');
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await pause(200);await captureSheet('mobile');
assert(await evaluate("document.querySelector('.qh-now').getBoundingClientRect().height<90"),'healthy summary under 90px on mobile');
assert(await evaluate("document.querySelector('.qh-leaves').getBoundingClientRect().height<55"),'main tabs fit on one mobile row');
await tap('[data-action=page-edit]');
await value('[data-page-field=notes]','Черновик до обновления');
await evaluate("document.querySelector('[data-page-field=notes]').focus();window.healthEmit('MESSAGE_RECEIVED')");
assert(await evaluate("document.activeElement.dataset.pageField==='notes'"),'RP refresh keeps editor focus');
assert(await evaluate("document.querySelector('[data-page-field=notes]').value==='Черновик до обновления'"),'RP refresh preserves page draft');
assert(await evaluate("document.querySelector('.qh-content').scrollWidth<=document.querySelector('.qh-content').clientWidth+1"),'page editor fits mobile width');
await tap('[data-action=editor-cancel]');
await send('Emulation.setDeviceMetricsOverride',{width:1280,height:1120,deviceScaleFactor:1,mobile:false});
await click('[data-tab=pregnancy]');await click('[data-action=page-edit]');
await click('[data-page-field="pregnancy.active"]');await value('[data-page-field=weeks]','10');await click('[data-action=editor-save]');await captureSheet('pregnancy');
await evaluate("Promise.all([...document.querySelectorAll('#qh-panel img')].map(img=>img.decode()))");
assert(await evaluate("[...document.querySelectorAll('#qh-panel img')].every(img=>img.complete && img.naturalWidth>0)"),'interface has no broken images');
for(const theme of ['paper','wine','botanical','night']) {
    await click('[data-tab=settings]');await click('[data-theme="'+theme+'"]');await click('[data-tab=dossier]');
    await evaluate("document.querySelector('.qh-ornament').decode()");
    assert(await evaluate("document.querySelector('.qh-ornament').src.endsWith('ornament-"+theme+".svg')"),'distinct ornament for '+theme);
    await captureSheet('theme-'+theme);
}
await click('[data-tab=settings]');await click('[data-theme=paper]');await click('[data-tab=dossier]');

await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await evaluate(`{
const h=window.healthHost;h.chatId='moodlet-check';h.chatMetadata={};h.chat=[];window.healthEmit('CHAT_CHANGED');
h.chatMetadata.quietHealthJournal.options.ordinary=false;h.chatMetadata.quietHealthJournal.options.chronic=false;
const text='Алекс чувствует усталость после бессонной ночи, тошноту после поездки и тревогу.';
h.chat.push({name:'Алекс',send_date:'moodlet-start',mes:text+'<!--QH:'+JSON.stringify({v:4,day:0,timeQuote:'',events:[
{type:'status',who:'char:a',field:'physical',code:'fatigue',hours:24,intensity:3,cause:'Бессонная ночь',quote:'после бессонной ночи'},
{type:'status',who:'char:a',field:'physical',code:'nausea',hours:4,intensity:2,cause:'Поездка',quote:'после поездки'},
{type:'status',who:'char:a',field:'mental',code:'anxiety',hours:24,intensity:2}
]})+'-->'});window.healthEmit('MESSAGE_RECEIVED');h.saveChat();
}`);
await click('[data-tab=dossier]');
assert(await evaluate("document.querySelectorAll('.qh-mood-card').length===3 && !document.querySelector('.qh-mood-details').open"),'three distinct moodlets start with details collapsed');
await tap('.qh-mood-details>summary');
assert(await evaluate("{const t=document.querySelector('.qh-mood-list').textContent;t.includes('Бессонная ночь') && t.includes('Поездка') && t.includes('Выраженное') && t.includes('4 ч')}"),'touch opens moodlet cause strength and remaining time');
assert(await evaluate("document.querySelector('.qh-now').scrollWidth<=document.querySelector('.qh-now').clientWidth+1"),'expanded moodlets fit mobile width');
await captureSheet('moodlets-mobile');
const beforeNeutral=await evaluate("[...document.querySelectorAll('.qh-mood-card')].map(e=>e.textContent).join('|')");
await evaluate(`{
const h=window.healthHost;
h.chat.push({name:'Алекс',send_date:'neutral-reply',mes:'Алекс смотрит в окно.<!--QH:'+JSON.stringify({v:3,day:0,timeQuote:'',events:[{type:'status',who:'char:a',field:'physical',code:'well'},{type:'status',who:'char:a',field:'mental',code:'calm'}]})+'-->'});
window.healthEmit('MESSAGE_RECEIVED');
h.chat.push({name:'Алекс',send_date:'repeat-symptom',mes:'Продолжение сцены.<!--QH:'+JSON.stringify({v:4,day:0,timeQuote:'',events:[{type:'status',who:'char:a',field:'physical',code:'nausea',hours:.25}]})+'-->'});
window.healthEmit('MESSAGE_RECEIVED');
}`);
assert(await evaluate("[...document.querySelectorAll('.qh-mood-card')].map(e=>e.textContent).join('|')")===beforeNeutral,'new neutral and repeated RP replies retain symptoms causes and deadlines');

assert(await evaluate("window.healthHost.extensionPrompts.quiet_health_clock.value.includes('recovery:') && !window.healthHost.extensionPrompts.quiet_health_clock.value.includes('semenExposure')"),'real entrypoint injects compact applicable event modules');
await evaluate("{const h=window.healthHost;h.chat[0].mes=h.chat[0].mes.split('<!--')[0];h.chat[0].extra={};window.healthEmit('MESSAGE_RECEIVED');h.saveChat();}");
await send('Page.reload');await pause(500);await click('#qh-launch');await click('[data-tab=dossier]');
assert(await evaluate("document.querySelectorAll('.qh-mood-card').length===3"),'v4 moodlets survive stripped marker and reload');
await evaluate(`{
const h=window.healthHost;const text='Алекс проспал восемь часов.';
h.chat.push({name:'Алекс',send_date:'moodlet-sleep',mes:text+'<!--QH:'+JSON.stringify({v:4,day:8/24,timeQuote:'восемь часов',events:[{type:'recovery',who:'char:a',kind:'sleep',hours:8,completed:true,episode:'night1',quote:text}]})+'-->'});
window.healthEmit('MESSAGE_RECEIVED');h.saveChat();
}`);
assert(await evaluate("{const labels=[...document.querySelectorAll('.qh-mood-card b')].map(e=>e.textContent);labels.length===1 && labels[0]==='Тревога'}"),'sleep resolves fatigue and elapsed time resolves nausea while anxiety remains');
await evaluate(`{
const h=window.healthHost;const text='Алекс получил поддержку в разговоре, который длился два часа.';
h.chat.push({name:'Алекс',send_date:'moodlet-support',mes:text+'<!--QH:'+JSON.stringify({v:4,day:10/24,timeQuote:'два часа',events:[{type:'recovery',who:'char:a',kind:'support',hours:2,completed:true,episode:'talk1',quote:text}]})+'-->'});
window.healthEmit('MESSAGE_RECEIVED');
}`);
assert(await evaluate("document.querySelector('.qh-mood-card .qh-strength').textContent==='Лёгкое'"),'received support lowers temporary anxiety strength');
const supported=await evaluate("document.querySelector('.qh-mood-card').textContent");
await evaluate("window.healthEmit('MESSAGE_RECEIVED')");
assert(await evaluate("document.querySelector('.qh-mood-card').textContent")===supported,'rerender never reapplies recovery');

await evaluate(`{
const h=window.healthHost;h.chatId='river-check';h.chatMetadata={};h.chat=[];window.healthEmit('CHAT_CHANGED');
const text='Алекс ехал в машине с открытым окном мимо реки.';
h.chat.push({name:'Алекс',send_date:'river-drive',mes:text+'<!--QH:'+JSON.stringify({v:4,day:0,timeQuote:'',events:[{type:'factor',who:'char:a',factor:'infection',route:'respiratory',quote:text},{type:'condition',who:'char:a',kind:'cold',name:'Респираторная инфекция',action:'start',quote:text}]})+'-->'});
window.healthEmit('MESSAGE_RECEIVED');
}`);
await click('[data-tab=dossier]');
assert(await evaluate("document.querySelector('.qh-now').textContent.includes('36,6') && !document.querySelector('.qh-mood-card')"),'drive past river with open window cannot cause respiratory infection');
assert(await evaluate("window.healthHost.chatMetadata.quietHealthJournal.options.infectionGuard===true"),'new chats enable guarded infection simulation');
assert(errors.length===0,'no browser exceptions after moodlet and infection scenarios');
await click('[data-tab=overview]');
await click('[data-action=measure]');
await value('#qh-temperature','37.2');await value('#qh-pulse','77');await value('#qh-pressure','120/80');
await click('[data-action=measure-save]');
await evaluate("const h=window.healthHost; window.healthEmit('GENERATION_STARTED','regenerate'); h.chat.pop();window.healthEmit('MESSAGE_DELETED');h.chat.push({name:'Алекс',mes:'Новый вариант.'});window.healthEmit('MESSAGE_RECEIVED');window.healthEmit('GENERATION_ENDED');");
await pause(100);
assert(await evaluate("document.querySelector('.qh-metric-box').textContent.includes('120/80') && document.querySelector('.qh-metric-box').textContent.includes('77 уд/мин')"),'measurements remain on whole-message regeneration');
ws.close();


