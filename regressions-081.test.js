import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalize,replay,advance,applyEvent} from '../engine.js';
import {healthState} from '../health-state.js';
import {sources} from '../integration.js';
import {sourceBudget,sourceBatches} from '../source-budget.js';
import {enableInfectionGuard,captureMessages,replayText,messageOptions} from '../persistence.js';
import {infectionContact,establishedInfection} from '../clinical-evidence.js';
const world=()=>({day:0,seed:'regressions',profiles:{a:normalize({age:25})},log:[]});
const observe=(w,code,field='physical',extra={})=>applyEvent(w,{who:'a',type:'status',field,code,moodlet:true,...extra},{},'scene');
const labels=w=>healthState(w.profiles.a,w.day).moodlets.map(m=>m.label);
const message=(id,events,text='Осмотр.',v=4,day=0)=>({id,text:text+'<!--QH:'+JSON.stringify({v,day,timeQuote:'',events})+'-->'});
test('source budget has no 30000 ceiling and batching never truncates long sources',async()=>{
 const text='x'.repeat(40001)+'END';
 const list=await sources({}, {description:text,character_book:{entries:[{content:text}]}});
 assert.equal(list[0].text,text);assert.equal(list[1].text,text);
 for(const limit of [1,12345,100000,999999999,1e100]) {
    assert.equal(sourceBudget(limit),limit);
    const batches=sourceBatches(list,limit);
    assert.ok(batches.every(batch=>batch.reduce((n,item)=>n+item.text.length,0)<=limit));
    assert.equal(batches.flat().map(s=>s.text).join(''),text+text);
 }
 for(const invalid of [0,-1,NaN,Infinity,'',1.5]) assert.throws(()=>sourceBudget(invalid));
});
test('linked lorebook entries and lists are not silently cut by old read limits',async()=>{
 const text='A'.repeat(10001)+'LAST';
 const list=await sources({loadWorldInfo:async()=>({entries:Object.fromEntries(Array.from({length:305},(_,i)=>[i,{content:text}]))})},{extensions:{world:'Book'}});
 assert.equal(list.length,305);assert.equal(list.at(-1).text,text);
});
test('new neutral reply cannot clear symptoms, including a downgraded marker version',()=>{
 const first=message('first',[
 {type:'status',who:'a',field:'physical',code:'nausea'},
 {type:'status',who:'a',field:'physical',code:'headache'},
 {type:'status',who:'a',field:'mental',code:'exhaustion'}
 ]);
 const record={base:{a:{}}},options={autoEvents:true,names:{a:'Алекс'}};
 const prior=replay(record,[first],options);
 for(const v of [1,2,3,4]) {
    const next=message('next',[{type:'status',who:'a',field:'physical',code:'well'},{type:'status',who:'a',field:'mental',code:'calm'}],'Алекс смотрит в окно.',v);
    const after=replay(record,[first,next],options);
    assert.deepEqual(labels(after),labels(prior));
    assert.equal(after.day,prior.day);
 }
 assert.deepEqual(labels(replay(record,[first,{id:'ordinary',text:'Алекс продолжил разговор.'}],options)),labels(prior));
});
test('a legacy symptom is retained when a different symptom arrives',()=>{
 const w=world();applyEvent(w,{type:'status',who:'a',field:'physical',code:'nausea'},{},'old');
 applyEvent(w,{type:'status',who:'a',field:'physical',code:'headache'},{},'old2');
 assert.deepEqual(new Set(labels(w)),new Set(['Тошнота','Головная боль']));
});
test('calming down resolves anxiety without deleting emotional exhaustion',()=>{
 const first=message('m',[{type:'status',who:'a',field:'mental',code:'anxiety'},{type:'status',who:'a',field:'mental',code:'exhaustion'}]);
 const w=replay({base:{a:{}}},[first,{id:'n',text:'Алекс успокоился.'}],{autoEvents:true,names:{a:'Алекс'}});
 assert.ok(!labels(w).includes('Тревога'));assert.ok(labels(w).includes('Эмоциональное истощение'));
});
test('repeated observations retain deadline, cause and strength unless explicitly updated',()=>{
 const w=world();observe(w,'nausea','physical',{hours:6,intensity:3,quote:'После поездки.',cause:'Поездка'});
 const first=structuredClone(w.profiles.a.moodlets[0]);advance(w,.05);
 observe(w,'nausea','physical',{hours:.25});
 assert.deepEqual(w.profiles.a.moodlets[0],first);
 advance(w,.25);assert.ok(!labels(w).includes('Тошнота'));
});
test('explicit resolution is specific and requires evidence, while manual well still overrides',()=>{
 const first=message('first',[{type:'status',who:'a',field:'physical',code:'nausea'},{type:'status',who:'a',field:'physical',code:'headache'}]);
 const make=quote=>message('next',[{type:'status',who:'a',field:'physical',code:'nausea',action:'resolved',quote}],quote);
 const record={base:{a:{}}},opts={autoEvents:true};
 assert.deepEqual(new Set(labels(replay(record,[first,make('Тошнота ещё не прошла.')],opts))),new Set(['Тошнота','Головная боль']));
 const w=replay(record,[first,make('Тошнота прошла.')],opts);
 assert.deepEqual(labels(w),['Головная боль']);
 applyEvent(w,{type:'status',who:'a',field:'physical',code:'well'});
 assert.equal(healthState(w.profiles.a,w.day).physical,'Хорошее самочувствие');
});
test('weather, windows and proximity to a river are not infection evidence',()=>{
 for(const quote of ['Он ехал с открытым окном мимо реки.','Она простудилась из-за сквозняка.','Он вдохнул холодный воздух.']) {
    assert.equal(infectionContact(quote),'');assert.equal(establishedInfection('cold',quote),false);
 }
 assert.equal(infectionContact('Алекс контактировал с больным гриппом.'),'cold');
 assert.equal(infectionContact('Алекс выпил загрязнённую воду.'),'stomach');
 assert.equal(infectionContact('Алекс выпил загрязнённую воду.','respiratory'),'');
 assert.equal(infectionContact('Проехал рядом с больницей.'),'');
 assert.equal(infectionContact('Общался с больным мигренью.'),'');
 assert.equal(establishedInfection('cold','Симптомы похожи на простуду.'),false);
});
test('guarded automatic infections cannot start without contact, even with high risk or stress',()=>{
 const w=world();
 w.profiles.a.rules=normalize({rules:[{id:'cold',kind:'cold',rate:1,triggers:['infection','stress']},{id:'food',kind:'stomach',rate:1}]}).rules;
 w.profiles.a.factors.stress=10;w.profiles.a.factors.infection=10;
 advance(w,10,{infectionGuard:true});
 assert.ok(w.profiles.a.rules.every(r=>!r.active && r.episode===0 && r.hazard===0));
});
test('validated contact has an incubation delay and separate respiratory and food routes',()=>{
 const w=world();w.profiles.a.rules=normalize({rules:[{id:'cold',kind:'cold',rate:1,hazard:1000},{id:'food',kind:'stomach',rate:1,hazard:1000}]}).rules;
 applyEvent(w,{type:'factor',factor:'infection',who:'a',quote:'Алекс контактировал с больным гриппом.',route:'respiratory',episode:'contact'},{infectionGuard:true},'m');
 assert.equal(w.profiles.a.infectionExposures.length,1);
 advance(w,.99,{infectionGuard:true});assert.ok(w.profiles.a.rules.every(r=>!r.active));
 advance(w,1.01,{infectionGuard:true});
 assert.equal(w.profiles.a.rules[0].active,true);assert.equal(w.profiles.a.rules[0].onset,1);
 assert.equal(w.profiles.a.rules[1].active,false);
});
test('infection contact is reproducible across time subdivision and repeated mentions',()=>{
 const w=world();w.profiles.a.rules=normalize({rules:[{id:'cold',kind:'cold',rate:1}]}).rules;
 const event={who:'a',type:'factor',factor:'infection',route:'respiratory',episode:'contact',quote:'Алекс контактировал с больным гриппом.'};
 applyEvent(w,event,{infectionGuard:true},'m');applyEvent(w,event,{infectionGuard:true},'m2');
 assert.equal(w.profiles.a.infectionExposures.length,1);
 const other=structuredClone(w);advance(w,2,{infectionGuard:true});
 for(const t of [.5,1,1.5,2]) advance(other,t,{infectionGuard:true});
 assert.deepEqual(w,other);
});
test('RP cannot start an infection by quoting a drive past the river, but a diagnosis works',()=>{
 const base={base:{a:{}}},options={autoEvents:true,infectionGuard:true};
 const quote='Алекс ехал с открытым окном мимо реки.';
 for(const kind of ['cold','custom']) {
    const msg=message('m',[{who:'a',type:'factor',factor:'infection',quote},{who:'a',type:'condition',kind,name:'ОРВИ',action:'start',quote}],quote);
    const w=replay(base,[msg],options);
    assert.equal(w.profiles.a.infectionExposures.length,0);assert.equal(w.profiles.a.rules.length,0);
 }
 const diagnosed='Врач диагностировал ОРВИ.';
 const w=replay(base,[message('m',[{who:'a',type:'condition',kind:'cold',name:'ОРВИ',action:'start',quote:diagnosed}],diagnosed)],options);
 assert.equal(w.profiles.a.rules[0].active,true);
});
test('policy migration preserves historical events and clock, but guards subsequent messages',()=>{
 const record={version:2,seed:'history',base:{a:{}},manual:[],options:{autoEvents:true,autoTime:true}};
 const old={mes:message('old',[{who:'a',type:'condition',kind:'cold',name:'ОРВИ',action:'start'}],'Прежняя сцена.',3).text};
 let count=0;
 enableInfectionGuard(record,[old],()=>String(++count));
 assert.equal(messageOptions(record,old).infectionGuard,false);
 const next={mes:message('new',[]).text};captureMessages(record,[old,next],()=>String(++count));
 assert.equal(messageOptions(record,next).infectionGuard,true);
 const messages=[old,next].map(m=>({id:m.extra.quietHealthId,text:replayText(record,m),options:messageOptions(record,m)}));
 const w=replay(record,messages,record.options);
 assert.equal(w.day,0);assert.equal(w.profiles.a.rules[0].active,true);
 enableInfectionGuard(record,[old,next],()=>String(++count));
 assert.equal(messageOptions(record,next).infectionGuard,true);
});

test('new replies cannot silently heal injuries or end illness without stated recovery',()=>{
 const record={base:{a:normalize({rules:[{id:'migraine',kind:'migraine',active:true,until:2}],injuries:[{id:'wound',zone:'head',text:'Порез',severity:'mild',duration:5}]})}};
 const options={autoEvents:true,infectionGuard:true};
 const bad=message('bad',[{who:'a',type:'condition',action:'recover',rule:'migraine'},{who:'a',type:'healed',injury:'wound'}],'Он просто продолжил разговор.');
 const result=replay(record,[bad],options).profiles.a;
 assert.equal(result.rules[0].active,true);assert.equal(result.injuries[0].healed,false);
 const quote='Приступ мигрени прошёл. Рана зажила.';
 const good=message('good',[{who:'a',type:'condition',action:'recover',rule:'migraine',quote},{who:'a',type:'healed',injury:'wound',quote}],quote);
 const recovered=replay(record,[good],options).profiles.a;
 assert.equal(recovered.rules[0].active,false);assert.equal(recovered.injuries[0].healed,true);
});
