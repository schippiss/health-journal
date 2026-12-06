import {test} from 'node:test';
import assert from 'node:assert/strict';
import {captureMessages, replySlot, restoreReplySlot, replayText} from '../persistence.js';
import {normalize, replay, pregnancyAt} from '../engine.js';
import {healthState} from '../health-state.js';

test('whole reply replacement keeps manual status and exact pregnancy days; old scene facts stay with their variant',()=>{
    const ctx={chatId:'same',chat:[{mes:'Начало',is_user:true},{name:'А',mes:'Порез.<!--QH:'+JSON.stringify({v:4,day:0,events:[{type:'injury',who:'a',zone:'head',text:'Порез',quote:'Порез'}]})+'-->'}]};
    const record={seed:'s',base:{a:normalize({age:25})},manual:[],options:{autoEvents:true,autoTime:true}};
    let id=0;
    const capture=()=>captureMessages(record,ctx.chat,()=>String(++id));
    const world=()=>replay(record,ctx.chat.map(m=>({id:m.extra.quietHealthId,text:replayText(record,m),user:!!m.is_user})),record.options);
    capture();
    const slot=replySlot(ctx);
    const anchored=event=>({anchor:slot.id,event:{who:'a',...event}});
    record.manual.push(anchored({type:'patch',value:{pregnancy:{active:true,atDay:0,gestationDays:61}}}),anchored({type:'status',field:'mental',code:'anxiety'}),anchored({type:'measurement',temperature:37.4,pulse:76}));
    assert.equal(world().profiles.a.injuries.length,1);
    ctx.chat.pop();
    ctx.chat.push({name:'А',mes:'Всё тихо.',send_date:'new'});
    assert.equal(restoreReplySlot(ctx,slot),true);
    capture();
    ctx.chat.push({is_user:true,mes:'Продолжай.'},{name:'А',mes:'Следующий ответ.'});
    capture();
    const w=world(), p=w.profiles.a;
    assert.equal(pregnancyAt(p,w.day).days,61);
    assert.equal(healthState(p,w.day).mental,'Тревога');
    assert.equal(p.injuries.length,0);
    assert.deepEqual(p.measurements,[{day:0,temperature:37.4,pulse:76}]);
    assert.equal(restoreReplySlot({...ctx,chatId:'other'},slot),false);
});

