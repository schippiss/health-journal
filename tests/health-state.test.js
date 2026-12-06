import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, replay } from '../engine.js';
import { healthState } from '../health-state.js';

test('manual physical correction overrides derived symptoms, expires and survives normalization',()=>{
    const p=normalize({injuries:[{id:'cut',zone:'head',text:'Порез',severity:'severe'}],
        observations:{physical:{text:'well',day:0.25,origin:'manual'},temperature:{text:'37.4',day:0.25,origin:'manual'}}});
    assert.equal(healthState(p,.5).physical,'Хорошее самочувствие');
    assert.equal(healthState(p,.5).temperatureSource,'вручную');
    assert.equal(healthState(normalize(JSON.parse(JSON.stringify(p))),.5).severity,'well');
    assert.equal(healthState(p,1.25).physical,'Боль');
    assert.equal(healthState(p,1.25).severity,'severe');
    assert.equal(healthState(p,1.25).temperatureSource,'расчёт');
});
test('new RP observation replaces manual correction; undo restores original observation',()=>{
    const scene=(id,text)=>({id,text:'Осмотр<!--QH:'+JSON.stringify({v:3,day:0,events:[{type:'status',who:'a',field:'mental',text}]})+'-->'});
    const messages=[scene('first','anxiety')];
    const record={base:{a:{}},manual:[{id:'edit',anchor:'first',event:{type:'status',who:'a',field:'mental',text:'calm'}}]};
    const options={autoEvents:true};
    let p=replay(record,messages,options).profiles.a;
    assert.equal(p.observations.mental.origin,'manual');
    assert.equal(healthState(p,0).mental,'Спокойствие');
    p=replay(record,[...messages,scene('next','panic')],options).profiles.a;
    assert.equal(p.observations.mental.origin,'rp');
    assert.equal(healthState(p,0).mental,'Паника');
    record.manual[0].disabled=true;
    p=replay(record,messages,options).profiles.a;
    assert.equal(healthState(p,0).mental,'Тревога');
    assert.equal(p.observations.mental.origin,'rp');
});
