import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalize,replay,applyEvent,advance,summary} from '../engine.js';
import {healthState} from '../health-state.js';
import {moodletsAt} from '../moodlets.js';
import {healthInstruction} from '../prompt.js';
import {captureMessages,replayText,messageOptions} from '../persistence.js';
const world=()=>({day:0,seed:'moods',profiles:{a:normalize({age:25})},log:[]});
const observe=(w,code,field='physical',extra={})=>applyEvent(w,{type:'status',who:'a',code,field,moodlet:true,...extra},{},'scene');
const labels=w=>healthState(w.profiles.a,w.day).moodlets.map(m=>m.label);
const message=(id,events,day=0,text='Осмотр.',timeQuote='')=>({id,text:text+'<!--QH:'+JSON.stringify({v:4,day,timeQuote,events})+'-->'});
test('v4 simultaneous symptoms keep individual durations, fade, and survive normalization',()=>{
 const w=world();observe(w,'fatigue','physical',{hours:12,intensity:3});observe(w,'nausea','physical',{hours:2});
 assert.deepEqual(new Set(labels(w)),new Set(['Усталость','Тошнота']));
 w.profiles.a=normalize(JSON.parse(JSON.stringify(w.profiles.a)));
 advance(w,3/24);assert.deepEqual(labels(w),['Усталость']);
 advance(w,9/24);assert.equal(moodletsAt(w.profiles.a,w.day)[0].intensity,2);
 advance(w,12/24);assert.equal(labels(w).length,0);
});
test('repeated symptom merges without reroll and unknown causes are omitted',()=>{
 const w=world();observe(w,'nausea','physical',{cause:'Invented diagnosis'});
 observe(w,'nausea','physical',{intensity:3,quote:'Тошнота после поездки.',cause:'После поездки'});
 assert.equal(labels(w).length,1);
 assert.deepEqual(moodletsAt(w.profiles.a,0)[0].causes,['После поездки']);
 observe(w,'headache','physical',{cause:'Invented'});
 assert.deepEqual(moodletsAt(w.profiles.a,0).find(m=>m.label==='Головная боль').causes,['Наблюдение в сцене']);
});
test('derived causes combine while wounds and active illnesses keep their own clock',()=>{
 const w=world(),p=w.profiles.a;
 p.factors.sleepLoss=1;p.factors.exertion=2;
 p.rules=normalize({rules:[{id:'ill',kind:'insomnia',active:true,onset:0,until:3}]}).rules;
 const m=moodletsAt(p,0).find(m=>m.label==='Усталость');
 assert.equal(m.causes.length,3);assert.equal(m.until,3);
 const before=JSON.stringify(p.rules);
 applyEvent(w,{type:'recovery',who:'a',kind:'sleep',hours:8,completed:true,episode:'night',quote:'Спал восемь часов.'},{},'sleep');
 assert.equal(JSON.stringify(p.rules),before);
 assert.ok(labels(w).includes('Усталость'));
});
test('completed sleep helps transient fatigue once and does not change pain or fever',()=>{
 const w=world();observe(w,'fatigue');observe(w,'pain');observe(w,'fever','physical',{hours:24});
 w.profiles.a.factors.sleepLoss=1;
 advance(w,8/24);
 const event={type:'recovery',who:'a',kind:'sleep',hours:8,completed:true,episode:'night1',quote:'Алекс проспал восемь часов.'};
 applyEvent(w,event,{},'s1');
 assert.ok(!labels(w).includes('Усталость'));assert.ok(labels(w).includes('Боль'));assert.ok(labels(w).includes('Жар'));
 const saved=JSON.stringify(w.profiles.a);
 applyEvent(w,event,{},'s2');assert.equal(JSON.stringify(w.profiles.a),saved);
});
test('support helps anxiety without erasing low mood or manual correction',()=>{
 const w=world();observe(w,'anxiety','mental');observe(w,'low','mental');
 const before=w.profiles.a.moodlets.find(m=>m.text==='Подавленность').until;
 applyEvent(w,{type:'recovery',who:'a',kind:'support',hours:2,completed:true,quote:'Получил поддержку.',episode:'support1'},{},'s1');
 assert.equal(w.profiles.a.moodlets.find(m=>m.text==='Тревога').intensity,1);
 assert.equal(w.profiles.a.moodlets.find(m=>m.text==='Подавленность').until,before);
 applyEvent(w,{type:'status',who:'a',field:'mental',text:'anxiety'});
 const manual=JSON.stringify(w.profiles.a.observations.mental);
 applyEvent(w,{type:'recovery',who:'a',kind:'support',hours:3,completed:true,quote:'Получил поддержку.',episode:'support2'},{},'s2');
 assert.equal(JSON.stringify(w.profiles.a.observations.mental),manual);
});
test('incomplete or uncited recovery cannot improve a profile',()=>{
 const w=world();observe(w,'fatigue');
 const before=JSON.stringify(w.profiles.a);
 for(const extra of [{completed:false,quote:'Лёг отдыхать.'},{completed:true},{completed:true,hours:-1,quote:'Спал.'}]) applyEvent(w,{type:'recovery',who:'a',kind:'sleep',hours:8,...extra},{},'s');
 assert.equal(JSON.stringify(w.profiles.a),before);
});
test('legacy markers retain one-day observation instead of new durations',()=>{
 const record={base:{a:{}}};
 const text='<!--QH:'+JSON.stringify({v:3,day:0,events:[{type:'status',who:'a',field:'physical',code:'nausea'}]})+'-->';
 const w=replay(record,[{id:'m',text}],{autoEvents:true});
 assert.equal(w.profiles.a.moodlets.length,0);
 assert.equal(w.profiles.a.observations.physical.until,1);
 assert.ok(healthState(w.profiles.a,.9).symptoms.includes('Тошнота'));
});
test('recovery follows scene evidence, time and branch edits',()=>{
 const record={base:{a:{}}},status=message('a',[{type:'status',who:'a',field:'physical',code:'fatigue',hours:24}]);
 const recover=message('b',[{type:'recovery',who:'a',kind:'sleep',hours:8,completed:true,episode:'night',quote:'Алекс проспал восемь часов.'}],8/24,'Алекс проспал восемь часов.','восемь часов');
 const options={autoEvents:true,autoTime:true};
 const healthy=replay(record,[status,recover],options);
 assert.equal(labels(healthy).length,0);
 assert.deepEqual(labels(replay(record,[status,{...recover,text:'Он собирался спать.'}],options)),['Усталость']);
 const invalid=message('b',[{type:'recovery',who:'a',kind:'sleep',hours:8,completed:true,quote:'Invented'}]);
 assert.deepEqual(labels(replay(record,[status,invalid],options)),['Усталость']);
});
test('captured v4 symptoms and recovery survive stripped comments and ids',()=>{
 const record={version:2,seed:'moods',base:{a:{}},manual:[],options:{autoEvents:true,autoTime:true}};
 const chat=[{mes:message('a',[{type:'status',who:'a',field:'physical',code:'fatigue',hours:24}]).text},{mes:message('b',[{type:'recovery',who:'a',kind:'rest',hours:2,completed:true,quote:'Отдыхал два часа.'}],2/24,'Отдыхал два часа.','два часа').text}];
 let i=0;captureMessages(record,chat,()=>String(++i));
 const get=()=>replay(record,chat.map(m=>({id:m.extra.quietHealthId,text:replayText(record,m),options:messageOptions(record,m)})),record.options);
 const before=get();
 for(const m of chat){m.mes=m.mes.split('<!--')[0];m.extra={};}
 captureMessages(record,chat,()=>String(++i));
 assert.deepEqual(get(),before);
});
test('time subdivision does not alter moodlet strength or remaining duration',()=>{
 const a=world();observe(a,'exhaustion','mental',{hours:36,intensity:3});
 const b=structuredClone(a);
 advance(a,1);for(let n=1;n<=8;n++) advance(b,n/8);
 assert.deepEqual(healthState(a.profiles.a,1),healthState(b.profiles.a,1));
});
test('compact instruction includes enabled modules and protects core behavior',()=>{
 const w=world(),names={a:'Alex'},options={autoTime:true,autoEvents:true};
 const plain=healthInstruction(w,names,options);
 assert.ok(plain.length<3000);assert.ok(!plain.includes('semenExposure'));
 assert.match(plain,/recovery:/);assert.match(plain,/not message count/);assert.match(plain,/Never invent diagnoses/);
 w.profiles.a.cycle.enabled=true;
 const full=healthInstruction(w,names,options);
 assert.ok(full.length<3800);assert.match(full,/semenExposure/);assert.match(full,/never restarts pregnancy/);
 assert.equal(healthInstruction(w,names,{}),'');
 assert.ok(!healthInstruction(w,names,{autoTime:true}).includes('status:'));
});
test('context includes active moodlet strength, cause and duration within budget',()=>{
 const w=world();observe(w,'fatigue','physical',{quote:'Устал после поездки.',cause:'После поездки',hours:12,intensity:3});
 const text=summary(w,{a:'Алекс'},1400);
 assert.match(text,/выраженное/);assert.match(text,/После поездки/);assert.match(text,/12 ч/);assert.ok(text.length<=1400);
});

test('summary selects strongest concurrent mental symptom instead of newest one',()=>{
 const w=world();observe(w,'panic','mental',{intensity:3,hours:1});observe(w,'low','mental',{intensity:1,hours:24});
 assert.equal(healthState(w.profiles.a,0).mental,'Паника');
 advance(w,2/24);assert.equal(healthState(w.profiles.a,w.day).mental,'Подавленность');
});

test('missing or null moodlet parameters use defaults instead of minimum duration',()=>{
 for(const hours of [undefined,null,'',NaN]) {
    const w=world();observe(w,'fatigue','physical',{hours,intensity:null});
    assert.equal(w.profiles.a.observations.physical.until,.5);
    assert.equal(w.profiles.a.observations.physical.intensity,2);
 }
});
