import { ageAt, pregnancyAt, clone, ZONES } from './engine.js';
import { healthState, medicalStatus } from './health-state.js';
const textFields=['conditions','allergies','traits','intolerances','family','notes'];
export function pageValues(p,day,tab) {
    const state=healthState(p,day);
    const values={temperature:parseFloat(state.temperature.replace(',','.')).toFixed(1),physical:state.physical,mental:state.mental};
    if(tab==='pregnancy') {
        const term=pregnancyAt(p,day);
        Object.assign(values,{'pregnancy.active':p.pregnancy.active,'pregnancy.findings':p.pregnancy.findings || '',parent:p.pregnancy.parent || '',weeks:String(term?.conceptionWeek || 0),days:String(term?.conceptionRemainder || 0)});
    } else {
        Object.assign(values,{age:String(ageAt(p,day)),height:p.height || '',gender:p.gender,sex:p.sex});
        for(const field of textFields) values[field]=p[field];
        p.injuries.forEach((i,n)=>Object.assign(values,{['injury.'+n+'.text']:i.text,['injury.'+n+'.zone']:i.zone,['injury.'+n+'.healed']:i.healed,['injury.'+n+'.remove']:false}));
        Object.assign(values,{newInjuryText:'',newInjuryZone:'chest',newInjurySeverity:'mild'});
    }
    return values;
}
export function pageDraft(p,day,tab) {
    const baseline=pageValues(p,day,tab);
    return {kind:'page',tab,baseline,values:clone(baseline),injuries:clone(p.injuries),pregnancy:clone(p.pregnancy)};
}
// Validate everything first. Callers commit the returned operations together.
export function pageChanges(draft,p,day,who) {
    const values=draft.values, base=draft.baseline, latest=pageValues(p,day,draft.tab);
    const changed=key=>values[key]!==base[key];
    const verify=key=>{if(changed(key) && latest[key]!==base[key] && latest[key]!==values[key]) throw Error('Эта запись изменилась в РП. Скопируйте свою правку и откройте редактор заново.');};
    const patch={}, events=[];
    for(const field of ['temperature','physical','mental']) if(changed(field)) {
        verify(field);
        const text=medicalStatus(field,values[field]);
        if(!text) throw Error('Проверьте температуру и выбранные состояния.');
        events.push({type:'status',who,field,text});
    }
    if(draft.tab==='pregnancy') {
        for(const key of ['pregnancy.active','pregnancy.findings','parent']) verify(key);
        const termChanged=changed('weeks') || changed('days');
        if(termChanged || changed('pregnancy.active')) {
            if(p.pregnancy.active!==base['pregnancy.active']) throw Error('Состояние беременности изменилось в РП. Откройте редактор заново.');
            if(termChanged && (p.pregnancy.gestationDays!==draft.pregnancy.gestationDays || p.pregnancy.atDay!==draft.pregnancy.atDay)) throw Error('Срок беременности уточнён в РП. Откройте редактор заново.');
            if(values['pregnancy.active'] && !(ageAt(p,day)>=18)) throw Error('Сначала укажите взрослый возраст в досье.');
            const weeks=Number(values.weeks), days=Number(values.days);
            if(!Number.isInteger(weeks) || weeks<0 || weeks>49 || !Number.isInteger(days) || days<0 || days>6) throw Error('Срок: 0–49 полных недель и 0–6 дополнительных дней.');
            patch.pregnancy={...p.pregnancy,active:values['pregnancy.active'],pending:null};
            if(values['pregnancy.active']) Object.assign(patch.pregnancy,{gestationDays:weeks*7+days+14,atDay:day});
            else Object.assign(patch.pregnancy,{known:false,findings:'',parent:'',childGenome:null});
            if(!values['pregnancy.active']) patch.lastChildGenome=p.pregnancy.childGenome;
        }
        if(changed('pregnancy.findings') || changed('parent')) {
            patch.pregnancy ||= {...p.pregnancy};
            if(changed('pregnancy.findings')) patch.pregnancy.findings=String(values['pregnancy.findings']).trim().slice(0,2000);
            if(changed('parent')) patch.pregnancy.parent=values.parent;
        }
    } else {
        for(const key of ['age','height','gender','sex',...textFields]) if(changed(key)) {
            verify(key);
            patch[key]=String(values[key]).trim().slice(0,4000);
        }
        if(changed('height') && values.height!=='' && !(Number(values.height)>0 && Number(values.height)<=350)) throw Error('Рост должен быть в пределах 1–350 см.');
        if(changed('age')) {
            if(values.age!=='' && (!Number.isInteger(Number(values.age)) || Number(values.age)<0 || Number(values.age)>9999)) throw Error('Возраст должен быть целым числом от 0 до 9999.');
            patch.ageDay=day;
        }
        if(changed('gender') && !['unknown','female','male'].includes(values.gender)) throw Error('Проверьте пол персонажа.');
        if(changed('sex') && !['neutral','female','male'].includes(values.sex)) throw Error('Проверьте силуэт.');
        draft.injuries.forEach((injury,n)=>{
            const key=field=>'injury.'+n+'.'+field;
            const fields=['text','zone','healed','remove'].filter(f=>changed(key(f)));
            if(!fields.length) return;
            const current=p.injuries.find(i=>i.id===injury.id);
            if(!current || fields.some(f=>f!=='remove' && current[f]!==injury[f])) throw Error('Повреждение изменилось в РП. Откройте редактор заново.');
            const event={type:'injuryEdit',who,injury:injury.id};
            for(const f of fields) event[f]=values[key(f)];
            if(event.text!==undefined && !event.text.trim()) throw Error('Введите описание повреждения или отметьте его удаление.');
            if(event.zone && !Object.hasOwn(ZONES,event.zone)) throw Error('Неизвестная зона повреждения.');
            events.push(event);
        });
        if(values.newInjuryText.trim()) {
            if(p.injuries.length>=60) throw Error('Лимит 60 повреждений.');
            if(!Object.hasOwn(ZONES,values.newInjuryZone) || !['mild','medium','severe'].includes(values.newInjurySeverity)) throw Error('Проверьте новое повреждение.');
            events.push({type:'injury',who,zone:values.newInjuryZone,severity:values.newInjurySeverity,text:values.newInjuryText.trim().slice(0,500)});
        }
    }
    if(Object.keys(patch).length) events.unshift({type:'patch',who,value:patch});
    return events;
}
