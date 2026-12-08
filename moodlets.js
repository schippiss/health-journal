// All durations and recovery coefficients below are roleplay parameters.
export const MAGIC_STATES = {enchanted:'Чары', curse:'Порча', hex:'Проклятие'};
export const MOOD_DEFAULTS = {
 'Усталость':12,'Слабость':12,'Тошнота':6,'Головная боль':8,'Головокружение':3,
 'Боль':12,'Жар':8,'Озноб':6,'Одышка':2,'Спазмы':6,'Зуд':8,'Бессонница':12,
 'Тревога':8,'Сильный стресс':12,'Паника':.5,'Подавленность':24,'Раздражительность':6,'Эмоциональное истощение':36,
};
const bounded=(v,min,max,fallback)=>typeof v==='number' && Number.isFinite(v)?Math.max(min,Math.min(max,v)):fallback;
export function observationUntil(obs) {return Number.isFinite(obs?.until)?obs.until:(obs?.day??0)+1;}
export function observedIntensity(obs,day) {
 const initial=bounded(obs.intensity,1,3,2);
 const duration=observationUntil(obs)-obs.day;
 return duration>0 && (day-obs.day)/duration>=.7 ? Math.max(1,initial-1) : initial;
}
export function statusObservation(p,event,day,source,text) {
 const manual=source==='manual';
 p.moodlets ||= [];
 const previous=p.observations[event.field];
 const neutral=text==='Хорошее самочувствие' || text==='Спокойствие';
 // An RP status is an observation, never a full replacement of the profile.
 if(!manual && previous && previous.until>day && Object.hasOwn(MOOD_DEFAULTS,previous.text) && previous.text!==text && !p.moodlets.some(m=>m.field===event.field && m.text===previous.text)) p.moodlets.push({...previous,field:event.field});
 const modern=!manual && (event.moodlet===true || p.moodlets.length>0);
 const existing=p.moodlets.find(m=>m.field===event.field && m.text===text && m.until>day);
 const hours=modern ? bounded(event.hours,.25,72,MOOD_DEFAULTS[text] || 24) : 24;
 let obs={text,origin:manual?'manual':'rp',day,until:day+hours/24,intensity:modern?Math.round(bounded(event.intensity,1,3,2)):2,cause:modern && event.quote ? String(event.cause || '').trim().slice(0,140) : ''};
 if(manual) p.moodlets=p.moodlets.filter(m=>m.field!==event.field);
 else if(existing) {
    // Repeating an ongoing symptom does not restart or shorten its clock.
    obs={...existing,intensity:typeof event.intensity==='number'?Math.round(bounded(event.intensity,1,3,existing.intensity)):existing.intensity,cause:obs.cause || existing.cause};
    delete obs.field;
 }
 if(modern && !neutral && Object.hasOwn(MOOD_DEFAULTS,text)) {
    p.moodlets=p.moodlets.filter(m=>m.until>day && !(m.field===event.field && m.text===text));
    p.moodlets.push({...obs,field:event.field});
    p.moodlets=p.moodlets.slice(-30);
 }
 return obs;
}
export function applyRecovery(p,event,day,source) {
 if(!['sleep','rest','support'].includes(event.kind) || event.completed!==true || !Number.isFinite(event.hours) || event.hours<=0) return false;
 if(source!=='manual' && !event.quote) return false;
 const id=source==='manual'?String(event.id || source):event.episode?String(event.episode).slice(0,120):Math.floor(day)+':'+String(event.quote).slice(0,500);
 const key=event.kind+':'+id;
 p.recoveryIds ||= [];
 if(p.recoveryIds.includes(key)) return false;
 p.recoveryIds.push(key);p.recoveryIds=p.recoveryIds.slice(-200);
 const hours=Math.min(event.kind==='sleep'?12:event.kind==='rest'?6:3,event.hours);
 const reduction=hours*(event.kind==='sleep'?2:event.kind==='rest'?1:.75)/24;
 const labels=event.kind==='sleep'?['Усталость','Бессонница','Раздражительность','Эмоциональное истощение']:event.kind==='rest'?['Усталость','Сильный стресс']:['Тревога','Сильный стресс'];
 const reduce=obs=>{
    if(obs && obs.origin!=='manual' && labels.includes(obs.text) && observationUntil(obs)>day) {
        const end=observationUntil(obs)-reduction;
        obs.until=end<=day+1e-9?day:end;
        if(hours>=1) obs.intensity=Math.max(1,(obs.intensity || 2)-1);
    }
 };
 for(const mood of p.moodlets || []) reduce(mood);
 for(const obs of Object.values(p.observations)) reduce(obs);
 const factors=event.kind==='sleep'?['sleepLoss','exertion']:event.kind==='rest'?['exertion']:['stress'];
 for(const factor of factors) if(p.factors[factor]>day) p.factors[factor]=p.factors[factor]-reduction<=day+1e-9?day:p.factors[factor]-reduction;
 return true;
}
const RULE_SYMPTOMS={cold:'Слабость',stomach:'Тошнота',migraine:'Головная боль',tension:'Головная боль',asthma:'Одышка',allergy:'Зуд',dermatitis:'Зуд',insomnia:'Усталость',panic:'Паника'};
export function moodletsAt(p,day) {
 const result=[];
 const add=(label,field,intensity,cause,until,phase='')=>result.push({label,field,intensity,causes:[cause],until,phase});
 for(const r of p.rules.filter(r=>r.active)) {
    const progress=r.until===null?0:Math.max(0,Math.min(1,(day-r.onset)/Math.max(.001,r.until-r.onset)));
    const phase=r.until===null?'По сюжету':progress<.2?'Начало эпизода':progress<.75?'Выраженные проявления':'Восстановление';
    const peak=['dangerous','fatal'].includes(r.category)?3:2;
    add(RULE_SYMPTOMS[r.kind] || r.name,r.kind==='panic'?'mental':RULE_SYMPTOMS[r.kind]?'physical':'condition',r.until===null?peak:progress<.2 || progress>=.75?1:peak,r.name,r.until,phase);
 }
 for(const wound of p.injuries.filter(i=>!i.healed)) {
    const until=wound.duration===null?null:wound.start+wound.duration;
    if(until!==null && until<=day) continue;
    const recovering=until!==null && day-wound.start>=wound.duration*.75;
    add('Боль','physical',recovering?1:({mild:1,medium:2,severe:3}[wound.severity] || 1),wound.text,until,recovering?'Заживление':'Повреждение');
 }
 for(const [factor,label,field,cause] of [['sleepLoss','Усталость','physical','Недосып'],['exertion','Усталость','physical','Перегрузка'],['stress','Сильный стресс','mental','Стресс в сцене']]) {
    if(p.factors[factor]>day) add(label,field,2,cause,p.factors[factor]);
 }
 const active=(p.moodlets || []).filter(m=>m.day<=day && m.until>day);
 for(const m of active) add(m.text,m.field,observedIntensity(m,day),m.cause || 'Наблюдение в сцене',m.until,observedIntensity(m,day)<m.intensity?'Ослабевает':'');
 for(const field of ['physical','mental']) {
    const obs=p.observations[field];
    if(!obs || observationUntil(obs)<=day || obs.day>day) continue;
    if(obs.origin==='manual') {
        for(let i=result.length-1;i>=0;i--) if(result[i].field===field) result.splice(i,1);
    }
    if(Object.hasOwn(MOOD_DEFAULTS,obs.text) && (obs.origin==='manual' || !active.some(m=>m.field===field && m.text===obs.text))) add(obs.text,field,obs.origin==='manual'?2:observedIntensity(obs,day),obs.origin==='manual'?'Ручная правка':obs.cause || 'Наблюдение в сцене',observationUntil(obs));
 }
 for(const code of p.magic || []) add(MAGIC_STATES[code],'magic',2,'Событие РП',null);
 const merged=new Map();
 for(const m of result) {
    const key=m.field+':'+m.label, existing=merged.get(key);
    if(existing) {
        existing.intensity=Math.max(existing.intensity,m.intensity);
        existing.causes=[...new Set([...existing.causes,...m.causes])];
        existing.until=existing.until===null || m.until===null?null:Math.max(existing.until,m.until);
        if(existing.phase!==m.phase) existing.phase='';
    } else merged.set(key,m);
 }
 return [...merged.values()].sort((a,b)=>b.intensity-a.intensity || a.label.localeCompare(b.label,'ru'));
}
export function moodDuration(until,day) {
 if(until===null) return 'До изменения в истории';
 const minutes=Math.max(1,Math.ceil((until-day)*1440));
 if(minutes<60) return 'Ещё ~'+minutes+' мин';
 const hours=Math.ceil(minutes/60);
 return hours<24?'Ещё ~'+hours+' ч':'Ещё ~'+Math.ceil(hours/24)+' дн.';
}
