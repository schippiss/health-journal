import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureMessages, replayText, messageOptions, restoreRecord, saveBackup, storyKey } from '../persistence.js';
import { replay, drawGenome, pregnancyAt, normalize, applyEvent, advance, cycleAt } from '../engine.js';
import { medicalStatus,healthState } from '../health-state.js';

const base=()=>({version:2,seed:'stable',base:{a:normalize({age:'25',cycle:{enabled:true,startDay:-14},pregnancy:{enabled:true,chance:1}})},manual:[],options:{autoTime:true,autoEvents:true}});
const marked=(events,day=3)=>'Прошло три дня. Подтвердили беременность.<!--QH:'+JSON.stringify({v:3,day,timeQuote:'Прошло три дня',events})+'-->';
const messages=(record,chat)=>chat.map(m=>({id:m.extra.quietHealthId,text:replayText(record,m),options:messageOptions(record,m)}));
test('captured time and pregnancy survive marker stripping, lost extras and missing metadata',()=>{
    const record=base(), chat=[{name:'A',send_date:'stamp',mes:marked([{type:'gestation',who:'a',action:'confirmed',weeks:8}])}];
    captureMessages(record,chat,()=> 'm');
    let world=replay(record,messages(record,chat),record.options);
    assert.equal(world.day,3);assert.equal(world.profiles.a.pregnancy.active,true);
    chat[0].mes=chat[0].mes.split('<!--')[0];chat[0].extra={};
    captureMessages(record,chat,()=> 'wrong');
    assert.equal(chat[0].extra.quietHealthId,'m');
    const backups={};saveBackup(backups,'chat-a',record);
    const restored=restoreRecord({},JSON.parse(JSON.stringify(backups)),'chat-a','key');
    world=replay(restored,messages(restored,chat),restored.options);
    assert.equal(world.day,3);assert.equal(world.profiles.a.pregnancy.active,true);
    assert.equal(restoreRecord({},backups,'chat-b','key'),null);
    chat[0].mes='Другая сцена';chat[0].extra={};captureMessages(restored,chat,()=> 'new');
    world=replay(restored,messages(restored,chat),restored.options);
    assert.equal(world.day,0);assert.equal(world.profiles.a.pregnancy.active,false);
    chat[0].mes='Прошло три дня. Подтвердили беременность.';captureMessages(restored,chat,()=> 'new');
    assert.equal(replay(restored,messages(restored,chat),restored.options).profiles.a.pregnancy.active,true);
});
test('switching observation settings does not erase already captured history',()=>{
    const record=base(), chat=[{mes:marked([{type:'gestation',who:'a',action:'confirmed',weeks:8}])}];
    captureMessages(record,chat,()=> 'm');
    record.options.autoTime=false;record.options.autoEvents=false;
    const world=replay(record,messages(record,chat),record.options);
    assert.equal(world.day,3);assert.equal(world.profiles.a.pregnancy.active,true);
});
test('new conception needs a completed exposure and has a delayed persisted result',()=>{
    const record=base(), world=replay(record,[],record.options);
    const event={type:'exposure',who:'a',id:'event',conceptionPossible:true,unprotected:true};
    applyEvent(world,event);assert.equal(world.profiles.a.exposureIds.length,0);
    applyEvent(world,{...event,completed:true,semenExposure:true});
    assert.equal(world.profiles.a.pregnancy.active,false);
    assert.ok(world.profiles.a.pregnancy.pending);
    const pending=structuredClone(world.profiles.a.pregnancy.pending);
    applyEvent(world,{...event,id:'repeat',completed:true,semenExposure:true});
    assert.deepEqual(world.profiles.a.pregnancy.pending,pending);
    world.profiles.a=normalize(JSON.parse(JSON.stringify(world.profiles.a)));
    advance(world,7);assert.equal(world.profiles.a.pregnancy.active,false);
    advance(world,8);assert.equal(world.profiles.a.pregnancy.active,true);
    assert.equal(cycleAt(world.profiles.a,8),null);
});
test('unqualified ending cannot erase pregnancy and activities cannot become medical statuses',()=>{
    const record=base();record.base.a.pregnancy.active=true;
    const text=marked([{type:'gestation',who:'a',action:'ended'},{type:'status',who:'a',field:'physical',text:'Лежит на диване'}]);
    const world=replay(record,[{id:'m',text}],record.options);
    assert.equal(world.profiles.a.pregnancy.active,true);
    assert.equal(world.profiles.a.observations.physical,undefined);
    assert.equal(medicalStatus('physical','начал целовать'),'');
    assert.equal(medicalStatus('physical','nausea'),'Тошнота');
    assert.equal(healthState(normalize(),0).temperature,'36,6 °C');
    applyEvent(world,{type:'status',who:'a',field:'physical',code:'nausea'});
    assert.equal(healthState(world.profiles.a,world.day).physical,'Тошнота');
});
test('chat keys separate characters and groups and unknown future records remain intact',()=>{
    assert.notEqual(storyKey({chatId:'one',characterId:0,characters:[{avatar:'a'}]}),storyKey({chatId:'one',characterId:0,characters:[{avatar:'b'}]}));
    assert.equal(storyKey({}),null);
    const metadata={key:{version:8,keep:true}};
    assert.equal(restoreRecord(metadata,{a:base()},'a','key'),null);
    assert.equal(metadata.key.keep,true);
});

test('conception and obstetric ages stay distinct at conception and after advancing',()=>{
    const profile=normalize({pregnancy:{active:true,atDay:10,gestationDays:14}});
    assert.equal(pregnancyAt(profile,10).conceptionDays,0);
    assert.equal(pregnancyAt(profile,10).week,2);
    assert.equal(pregnancyAt(profile,20).conceptionWeek,1);
    assert.equal(pregnancyAt(profile,20).conceptionRemainder,3);
});

test('manual pregnancy remains attached to the message when Tavern swaps swipe extras',()=>{
    const record=base(),chat=[{name:'A',send_date:'one',mes:'Первый ответ',swipe_info:[{extra:{}}]}];
    captureMessages(record,chat,()=> 'm');
    record.manual.push({anchor:'m',event:{type:'patch',who:'a',value:{pregnancy:{enabled:true,active:true,gestationDays:42,atDay:0}}}});
    chat[0].mes='Новый ответ';chat[0].send_date='two';chat[0].extra={};
    chat[0].swipe_info.push({extra:{}});
    captureMessages(record,chat,()=> 'wrong');
    assert.equal(chat[0].extra.quietHealthId,'m');
    assert.equal(chat[0].swipe_info[1].extra.quietHealthId,'m');
    assert.equal(replay(record,messages(record,chat),record.options).profiles.a.pregnancy.active,true);
});

test('carrier variants remain distinct from an affected genotype',()=>{
    for (const prefix of ['cftr','hbb']) {
        const carrier=prefix+'Carrier', affected=prefix+'Affected';
        for(let i=0;i<100;i++){
            assert.ok(!drawGenome(String(i),[[carrier],[]]).includes(affected));
            assert.ok(drawGenome(String(i),[[affected],[]]).includes(carrier));
            assert.ok(drawGenome(String(i),[[affected],[affected]]).includes(affected));
        }
        const results=Array.from({length:1000},(_,i)=>drawGenome(String(i),[[carrier],[carrier]]));
        const count=results.filter(g=>g.includes(affected)).length;
        assert.ok(count>170 && count<330);
    }
});

test('a newly added character starts the cycle on the configured day',()=>{
    const p=normalize({age:'21',cycle:{enabled:true}});
    assert.equal(p.cycle.startDay,0);
    assert.equal(cycleAt(p,0).day,1);
});

test('repeated confirmation does not reset a progressing gestational clock',()=>{
    const record=base();
    record.base.a.pregnancy={...record.base.a.pregnancy,active:true,known:true,gestationDays:56,atDay:0};
    const world=replay(record,[],record.options);
    advance(world,3);
    applyEvent(world,{type:'gestation',who:'a',action:'confirmed',weeks:8});
    assert.equal(pregnancyAt(world.profiles.a,world.day).days,59);
});
