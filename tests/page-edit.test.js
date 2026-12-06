import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalize,applyEvent} from '../engine.js';
import {pageDraft,pageChanges} from '../page-edit.js';
test('untouched page produces no overrides or pregnancy clock resets',()=>{
 const p=normalize({age:25,pregnancy:{enabled:true,active:true,gestationDays:40,atDay:0}});
 const draft=pageDraft(p,1,'pregnancy');
 assert.deepEqual(pageChanges(draft,p,2,'a'),[]);
 draft.values['pregnancy.findings']='Наблюдение';
 const [event]=pageChanges(draft,p,2,'a');
 assert.equal(event.value.pregnancy.atDay,0);
 assert.equal(event.value.pregnancy.gestationDays,40);
 assert.equal(event.value.pregnancy.findings,'Наблюдение');
});
test('page save validates all fields and changes only edited data',()=>{
 const p=normalize({age:25,notes:'Исходное'});
 const draft=pageDraft(p,0,'dossier');
 draft.values.temperature='99';draft.values.notes='Правка';
 assert.throws(()=>pageChanges(draft,p,0,'a'));
 assert.equal(p.notes,'Исходное');
 draft.values.temperature='37.4';
 const events=pageChanges(draft,p,0,'a');
 assert.equal(events.length,2);
 assert.deepEqual(events[0].value,{notes:'Правка'});
 assert.equal(events[1].text,'37,4 °C');
});
test('concurrent RP updates preserved unless same edited field conflicts',()=>{
 const p=normalize({age:25,notes:'Начало'});
 const draft=pageDraft(p,0,'dossier');
 draft.values.notes='Ручная правка';
 p.allergies='Новая аллергия';
 assert.deepEqual(pageChanges(draft,p,0,'a')[0].value,{notes:'Ручная правка'});
 p.notes='Изменилось в РП';
 assert.throws(()=>pageChanges(draft,p,0,'a'),/изменилась/);
});
test('injury edits follow identity and do not reset healing when only text changes',()=>{
 const p=normalize({injuries:[{id:'wound',zone:'head',text:'Порез',severity:'mild',start:0,duration:5}]});
 const draft=pageDraft(p,0,'dossier');draft.values['injury.0.text']='Небольшой порез';
 const [event]=pageChanges(draft,p,2,'a');
 assert.equal(event.healed,undefined);
 const world={day:2,profiles:{a:p},log:[]};
 applyEvent(world,event);
 assert.equal(p.injuries[0].start,0);
 assert.equal(p.injuries[0].text,'Небольшой порез');
});
test('zero weeks after conception stays zero and ending clears pregnancy',()=>{
 const p=normalize({age:25,pregnancy:{enabled:true}});
 const draft=pageDraft(p,0,'pregnancy');draft.values['pregnancy.active']=true;
 const [event]=pageChanges(draft,p,0,'a');
 assert.equal(event.value.pregnancy.gestationDays,14);
 const next=normalize({...p,...event.value});
 const end=pageDraft(next,0,'pregnancy');end.values['pregnancy.active']=false;
 assert.equal(pageChanges(end,next,0,'a')[0].value.pregnancy.active,false);
 next.pregnancy.active=false;
 assert.throws(()=>pageChanges({...draft,baseline:{...draft.baseline,'pregnancy.active':true},values:{...draft.values,weeks:'3'}},next,0,'a'),/изменилось/);
});

test('pregnancy dating corrected during editing is not overwritten',()=>{
 const p=normalize({age:25,pregnancy:{active:true,gestationDays:40,atDay:0}});
 const draft=pageDraft(p,0,'pregnancy');draft.values.weeks='6';
 p.pregnancy.gestationDays=45;
 assert.throws(()=>pageChanges(draft,p,0,'a'),/уточнён/);
});
