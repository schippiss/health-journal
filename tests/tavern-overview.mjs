// Run against an isolated SillyTavern profile populated with its default character.
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:18341';
const pages=await (await fetch('http://127.0.0.1:19341/json')).json();
const ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
await new Promise(ok=>ws.onopen=ok);
const pending=new Map();let id=0;
ws.onmessage=e=>{const msg=JSON.parse(e.data);if(msg.id)pending.get(msg.id)?.(msg)};
async function send(method,params={}){const n=++id;const out=new Promise(ok=>pending.set(n,ok));ws.send(JSON.stringify({id:n,method,params}));const r=await out;pending.delete(n);if(r.error)throw Error(r.error.message);return r.result;}
async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);return r.result.value;}
const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
async function until(expr,limit=60){for(let i=0;i<limit;i++){if(await ev(expr).catch(()=>false))return;await pause(250)}throw Error(expr+' | '+await ev("document.body.innerText.slice(-1000)"));}
const size=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<601});
async function shot(name){await pause(250);await writeFile('previews/st-'+name+'.png',Buffer.from((await send('Page.captureScreenshot')).data,'base64'));}
try{
 await size(1440,1000);await send('Page.navigate',{url:origin});
 await until("globalThis.SillyTavern?.getContext()?.characters?.length && document.querySelector('#qh-launch')",160);
 await ev("(async()=>{const m=await import('/script.js');await m.selectCharacterById(0)})()");
 await until("globalThis.SillyTavern.getContext().characterId!=null");
 await ev("document.querySelector('#qh-launch').click()");
 await until("document.querySelector('.md-grid')");
 await ev(`(async()=>{const c=SillyTavern.getContext(),r=c.chatMetadata.quietHealthJournal;
 const who='char:'+c.characters[c.characterId].avatar;
 Object.assign(r.base[who],{gender:'female',age:'32',height:'171',allergies:'Пыльца берёзы',notes:'Вести дневник самочувствия.',cycle:{enabled:true,length:28,bleeding:5,startDay:-5},pregnancy:{enabled:true}});
 r.manual=r.manual.filter(x=>!x.id.startsWith('review:'));
 function add(event){r.manual.push({id:'review:'+r.manual.length,anchor:'start',event:{who,...event}})}
 for(let i=0;i<7;i++){add({type:'time',day:i});add({type:'measurement',temperature:[36.8,37.1,37.4,37.2,36.9,36.7,36.8][i],pulse:[70,75,78,76,72,69,71][i]})}
 add({type:'injury',id:'review-arm',zone:'rightArm',text:'Ушиб правого плеча',severity:'mild'});
 const rule=(await import('/scripts/extensions/third-party/health-journal/engine.js')).ruleFrom('migraine','review-migraine');
 add({type:'patch',value:{rules:[...r.base[who].rules,rule]}});add({type:'illness',rule:rule.id,action:'start'});
 await c.eventSource.emit(c.eventTypes.CHARACTER_MESSAGE_RENDERED,0)})()`);
 await until("document.querySelector('.md-grid').textContent.includes('Ушиб правого плеча')");
 await ev("document.querySelectorAll('dialog[open]').forEach(d=>d.close())");
 await mkdir('previews',{recursive:true});
 const check=()=>ev(`(()=>{const c=document.querySelector('.md-content'),b=document.querySelector('.md-bottom');return {width:c.clientWidth,scrollWidth:c.scrollWidth,bottom:getComputedStyle(b).display,portrait:[...document.querySelectorAll('.qh-avatar-frame img')].some(i=>i.naturalWidth>0)}})()`);
 for(const [w,h,label] of [[1212,1297,'desktop'],[1440,1000,'wide'],[1024,768,'laptop'],[768,1024,'tablet'],[426,922,'mobile'],[390,844,'phone'],[320,640,'narrow']]){
 await size(w,h);await pause(350);const v=await check();console.log(label,v);assert.ok(v.scrollWidth<=v.width+2);assert.ok(v.portrait);if(w<901)assert.ok(await ev("document.querySelector('.md-bottom').getBoundingClientRect().bottom<=innerHeight+1"));await shot(label);
 if(label==='mobile'){await ev("document.querySelector('.md-anatomy').scrollIntoView({block:'start'})");await shot('mobile-atlas');await ev("document.querySelector('.md-chart').scrollIntoView({block:'start'})");await shot('mobile-chart');await ev("document.querySelector('.md-content').scrollTop=0")}
 }
 await ev("document.querySelector('[data-md-open=rule]').click()");await until("document.querySelector('.md-detail').innerText.includes('начало эпизода')");
 await ev("document.querySelector('[data-md-open=\"\"]').click();document.querySelector('[data-md-open=injury]').click()");await until("document.querySelector('.md-detail').innerText.includes('Травма:')");
 await ev("document.querySelector('[data-md-open=\"\"]').click();document.querySelector('[data-md-open=chart][data-id=pulse]').click()");await until("document.querySelector('.md-detail .md-line').innerText.includes('уд/мин')");
 await ev("document.querySelector('[data-md-open=\"\"]').click();document.querySelector('[data-md-open=status]').click()");await until("document.querySelector('.md-detail').innerText.includes('Ушиб правого плеча')");
 console.log('PASS real SillyTavern navigation and responsive screenshots');
}finally{ws.close()}

