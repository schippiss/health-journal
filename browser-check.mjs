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
const value = (selector, v) => evaluate(`{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change',{bubbles:true}));}`);
const assert = (ok, text) => { if (!ok) throw new Error(text); console.log('PASS', text); };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:8765/demo.html?demo' }); await pause(800);
await evaluate("localStorage.removeItem('qh-demo-v2')"); await send('Page.reload'); await pause(600);
assert(await evaluate("!!document.querySelector('#qh-panel .qh-shell')"), 'demo renders');
assert(await evaluate("document.querySelector('.qh-stamp').textContent.includes('День 1')"), 'story begins on day one');
assert(await evaluate("!!document.querySelector('.qh-blank-fields:not([open]) [data-field=notes]')"), 'empty dossier fields start collapsed');
await evaluate('document.fonts.ready.then(()=>true)');
await mkdir('previews', { recursive: true });
async function captureSheet(name) {
    const clip = await evaluate("{const r=document.querySelector('#qh-panel').getBoundingClientRect();const top=Math.max(0,r.top-42);({x:Math.max(0,r.left-4),y:top,width:r.width+8,height:r.bottom-top+5,scale:1})}");
    await writeFile('previews/'+name+'.png',Buffer.from((await send('Page.captureScreenshot',{clip})).data,'base64'));
}
await click('[data-field="cycle.enabled"]');
await captureSheet('desktop');
await click('[data-field="cycle.enabled"]');
await click('.qh-blank-fields summary');
await value('[data-field="notes"]', '<script>alert(1)</script> заметка');
await value('#qh-injury', 'Саднящий укус'); await click('[data-action="injury"]');
assert(await evaluate("document.querySelectorAll('[data-heal]').length===1"), 'injury added');
await click('[data-action="flip"]'); assert(await evaluate("!!document.querySelector('[data-zone=" + '"buttocks"' + "]')"), 'back silhouette');
await click('[data-tab="cycle"]'); await click('[data-field="cycle.enabled"]'); await click('[data-action="pregnancy-manual"]'); await value('#qh-weeks', '8'); await click('[data-action="editor-save"]');
assert(await evaluate("document.querySelector('.qh-content').textContent.includes('недель + 0')"), 'manual pregnancy');
await click('[data-tab="pregnancy"]');
assert(await evaluate("document.querySelector('.qh-chart .qh-phase-track [aria-current=step]').textContent.includes('1 триместр')"),'pregnancy sheet shows active trimester');
await captureSheet('pregnancy');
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
for (const theme of ['paper','wine','night','botanical','rose']) { await click(`[data-theme="${theme}"]`); assert(await evaluate(`document.querySelector('#qh-panel').dataset.theme==='${theme}'`), 'theme '+theme); }
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
for (const tab of ['dossier','illness','pregnancy','scan','history','settings']) { await click(`[data-tab="${tab}"]`); assert(await evaluate("document.querySelector('.qh-content').scrollWidth<=document.querySelector('.qh-content').clientWidth+1"), 'no horizontal overflow '+tab); }
await click('[data-tab="dossier"]');
await evaluate(`{const f=document.querySelector('[data-field=notes]'); f.value='Длинная запись '.repeat(80); f.dispatchEvent(new Event('input',{bubbles:true}));}`);
assert(await evaluate("{const f=document.querySelector('[data-field=notes]');f.clientHeight>=f.scrollHeight && f.clientHeight>100}"), 'long mobile notes expand');
await value('[data-field="notes"]', '<script>alert(1)</script> заметка');
await click('[data-tab="dossier"]');
await captureSheet('mobile');
await send('Page.reload'); await pause(500); assert(await evaluate("document.querySelector('[data-field=" + '"notes"' + "]').value.includes('<script>')"), 'escaped notes persist after reload');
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
    assert(await evaluate("{const s=document.querySelector('.qh-shell');s.scrollTop=s.scrollHeight; const f=document.querySelector('footer').getBoundingClientRect(),r=s.getBoundingClientRect();f.bottom<=r.bottom+1;}"), `footer reachable ${width}x${height}`);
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
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'})`); await pause(450);
    const point = await evaluate(`{const e=document.querySelector(${JSON.stringify(selector)});const r=e.getBoundingClientRect();({x:r.left+r.width/2,y:r.top+r.height/2})}`);
    await send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[point]});
    await send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
    await pause(150);
}
await pause(400); await tap('[data-tab="settings"]');
await value('[data-setting=connection]', 'mobile-test');
await send('Page.reload'); await pause(500);
await tap('[data-tab="settings"]');
assert(await evaluate("document.querySelector('[data-setting=connection]').value==='mobile-test'"), 'touch-selected connection persists on mobile');
// Exercise the real extension entry point using the host API contract and a deterministic provider.
await send('Page.addScriptToEvaluateOnNewDocument',{source:`
  window.scanCalls=0;
  const host={chatMetadata:{},chat:[],characterId:0,name1:'Игрок',characters:[{name:'Алекс',avatar:'a',data:{description:'У Алекса мигрень.',character_book:{entries:[{content:'Алекс реагирует на пыльцу.'}]}}}],extensionSettings:{connectionManager:{profiles:[{id:'test',name:'Тест'}]}},ConnectionManagerRequestService:{async sendRequest(id,messages){window.scanCalls++; const data=JSON.parse(messages[1].content); if(data.sources.length!==2) throw Error('Both sources required'); return {content:JSON.stringify({items:[{field:'conditions',text:'Мигрень',source:data.sources[0].id,rule:'migraine'},{field:'allergies',text:'Пыльца',source:data.sources[1].id}]})};}}};window.SillyTavern={getContext:()=>host};`});
await send('Page.reload');await pause(500);await click('#qh-launch');await click('[data-tab="settings"]');await value('[data-setting=connection]','test');await click('[data-tab="dossier"]');await click('[data-action=fill]');await pause(150);
assert(await evaluate("window.scanCalls===1 && document.querySelector('[data-field=conditions]').value==='Мигрень' && document.querySelector('[data-field=allergies]').value==='Пыльца'"),'one click fills two fields from card and lorebook');
await click('[data-action=fill]');await pause(150);assert(await evaluate("document.querySelector('[data-field=conditions]').value==='Мигрень'"),'repeat scan preserves a single copy');
ws.close();
