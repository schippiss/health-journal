import { ageAt, storyDay, cycleAt, pregnancyAt, ZONES } from './engine.js';
import { icon } from './chart-icons.js';
import { atlasFigure } from './atlas.js';
import { healthState } from './health-state.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link = (tab, label) => '<button data-tab="'+tab+'">'+label+'</button>';
const measure = '<button class="qh-measure" data-action="measure">Измерить показатели</button>';
const labels = {overview:'Обзор',dossier:'Досье',body:'Состояние тела',symptoms:'Симптомы и болезни',illness:'Лечение',metrics:'Показатели',mental:'Психологическое состояние',cycle:'Женское здоровье',pregnancy:'Беременность',history:'История',settings:'Дополнительно'};

export function navigation(d, where) {
    const keys = where==='bottom' ? ['overview','dossier','history','settings'] : where==='top' ? ['overview','dossier','body','illness','metrics','history','settings'] : Object.keys(labels);
    return keys.filter(key=>key!=='cycle' || d.p?.gender!=='male').filter(key=>key!=='pregnancy' || d.p?.gender!=='male' && (d.p?.pregnancy.active || d.p?.pregnancy.enabled || d.p?.cycle.enabled)).map(key=>'<button data-tab="'+key+'" aria-current="'+(key===d.tab?'page':'false')+'"><span aria-hidden="true">'+icon(key)+'</span>'+(where==='top' && key==='settings'?'•••':labels[key])+'</button>').join('');
}
const yearForm = new Intl.PluralRules('ru');
function years(age) { return age+' '+({one:'год',few:'года',many:'лет',other:'лет'}[yearForm.select(age)]); }
export function identity(d) {
    const age=ageAt(d.p,d.world.day);
    const sex={female:'Ж',male:'М'}[d.p.gender];
    const person=d.people.find(person=>person.key===d.target);
    const initials=(person?.name || '').split(/\s+/).filter(Boolean).slice(0,2).map(word=>word[0]).join('');
    const photo='<span class="qh-avatar-frame qh-portrait"><span aria-hidden="true">'+esc(initials)+'</span>'+(person?.avatarUrl?'<img src="'+esc(person.avatarUrl)+'" alt="Аватар · '+esc(person.name)+'">':'')+'</span>';
    return photo+'<div class="qh-identity"><h3>'+esc(d.names[d.target])+'</h3><small>'+esc([age!==''?years(age):'',sex,d.p.height?d.p.height+' см':''].filter(Boolean).join(' · '))+'</small></div>';
}
function vitals(d) {
    const h=healthState(d.p,d.world.day), pulse=d.p.measurements?.at(-1)?.pulse;
    const temp=h.temperatureSource==='расчёт'?'—':h.temperature;
    const cells=[['temperature','Температура',temp],['pulse','Пульс',pulse?pulse+' уд/мин':'—'],['physical','Самочувствие',h.physical.replace('Хорошее самочувствие','Хорошее')],['mind','Психика',h.mental]];
    return '<div class="qh-reading">'+cells.map(([symbol,title,value])=>'<div><i>'+icon(symbol)+'</i><b>'+esc(value)+'</b><small>'+title+'</small></div>').join('')+'</div>';
}
function condition(d) {
    const h=healthState(d.p,d.world.day);
    if (h.severity==='severe') return 'Ухудшение';
    if (d.p.rules.some(r=>r.active) || d.p.injuries.some(i=>!i.healed) || h.symptoms.length || h.mental!=='Спокойствие' || parseFloat(h.temperature.replace(',','.'))>=38) return 'Требует наблюдения';
    return 'Стабильное';
}
export function clinicalReadings(d) {
    const last = d.p.measurements?.at(-1) || {};
    const values = [['Температура',healthState(d.p,d.world.day).temperatureSource==='расчёт'?'—':healthState(d.p,d.world.day).temperature],['Пульс',last.pulse && last.pulse+' уд/мин'],['Давление',last.pressure],['Дыхание',last.respiration && last.respiration+' /мин'],['Сатурация',last.saturation && last.saturation+'%']];
    return '<dl class="qh-clinical">'+values.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value || '—')+'</dd></div>').join('')+'</dl>';
}
export function patientRail(d) {
    return '<aside class="qh-rail"><button data-action="patient-switch" aria-label="Выбрать пациента" aria-expanded="false" class="qh-rail-title">⚕<b>Медицинская карта ⌄</b></button><div class="qh-rail-paper">'+identity(d)+'<h4>Текущее состояние</h4><strong>● '+condition(d)+'</strong>'+clinicalReadings(d)+measure+'<nav>'+navigation(d,'side')+'</nav><button data-action="export">↓ Экспорт карты</button></div></aside>';
}
function card(cls,title,action,html) {
    return '<section class="qh-box '+cls+'"><div class="qh-box-head"><h3>'+title+'</h3>'+action+'</div>'+html+'</section>';
}
function injuryState(injury,day) {
    if (injury.healed) return {label:'Восстановлено',tone:'old'};
    if (day-injury.start<1) return {label:'Новое',tone:'new'};
    return {label:'Активное',tone:'active'};
}
const legend='<div class="qh-key">'+[['new','Новое'],['active','Активное'],['healing','Заживает'],['old','Старое'],['scar','Рубец']].map(([tone,label])=>'<span class="qh-dot '+tone+'">'+label+'</span>').join('')+'</div>';
export function bodyPanel(d) {
    const focus=d.p.injuries.filter(i=>i.zone===d.zone);
    const selected=focus.find(i=>!i.healed) || focus[0];
    const zone=esc(ZONES[d.zone]);
    let details='<b>'+zone+'</b><small>Нет записей</small>';
    if(selected) {
        const status=injuryState(selected,d.world.day);
        details='<b>'+esc(selected.text)+'</b><small class="qh-dot '+status.tone+'">'+status.label+'</small><dl><dt>Локализация</dt><dd>'+zone+'</dd><dt>Степень</dt><dd>'+({mild:'Лёгкая',medium:'Умеренная',severe:'Тяжёлая'}[selected.severity] || '—')+'</dd><dt>Дата</dt><dd>'+storyDay(selected.start)+'</dd></dl><button data-edit-injury="'+esc(selected.id)+'">Открыть запись →</button>';
    }
    const faces=['front','back'].map((side,i)=>'<button data-facing="'+side+'" aria-pressed="'+(Boolean(i)===d.back)+'">'+(i?'Сзади':'Спереди')+'</button>').join('');
    return card('qh-body-box','Состояние тела',link(d.tab==='body'?'dossier':'body','Подробнее →'),'<div class="qh-faces">'+faces+'</div><div class="qh-body-area"><div class="qh-pair">'+atlasFigure(d.p,d.zone,false)+atlasFigure(d.p,d.zone,true)+'</div><div class="qh-location">'+details+'</div>'+legend+'</div>');
}

export function combinedGraph(series) {
    const start=series[0].day, end=series.at(-1).day;
    const traces=[['temperature','Температура','°C','#8b4043'],['pulse','Пульс','уд/мин','#71677e']];
    const drawn=traces.map(([key,label,unit,color])=>{
        const data=series.filter(m=>Number.isFinite(m[key]));
        if(!data.length) return '';
        const vals=data.map(m=>m[key]), low=Math.min(...vals), high=Math.max(...vals);
        const yMin=low==high?low-1:low, yMax=low==high?high+1:high;
        const coords=data.map(m=>[end===start?132:31+201*(m.day-start)/(end-start),69-54*(m[key]-yMin)/(yMax-yMin)]);
        const axis=key==='temperature'?5:239;
        return '<g fill="'+color+'"><text x="'+axis+'" y="16">'+yMax.toFixed(key==='temperature'?1:0)+'</text><text x="'+axis+'" y="70">'+yMin.toFixed(key==='temperature'?1:0)+'</text><polyline fill="none" stroke="'+color+'" points="'+coords.map(c=>c.join(',')).join(' ')+'"/>'+coords.map(([x,y],i)=>'<circle tabindex="0" cx="'+x+'" cy="'+y+'" r="2.5"><title>'+storyDay(data[i].day)+' · '+label+' '+vals[i]+' '+unit+'</title></circle>').join('')+'</g>';
    }).join('');
    return '<div class="qh-plot"><svg viewBox="0 0 264 90" role="img" aria-label="Динамика температуры и пульса"><path d="M30 14h203M30 42h203M30 70h203M31 12v59M81 12v59M131 12v59M181 12v59M232 12v59" stroke="currentColor" opacity=".19" fill="none"/>'+drawn+'<text x="28" y="84">Д'+(Math.floor(start)+1)+'</text>'+(end>start?Array.from({length:Math.min(6,Math.max(1,Math.floor(end)-Math.floor(start)))},(_,i)=>{const n=Math.min(6,Math.max(1,Math.floor(end)-Math.floor(start))),at=(i+1)/n;return '<text text-anchor="middle" x="'+(31+201*at)+'" y="84">Д'+(1+Math.round(start+(end-start)*at))+'</text>';}).join(''):'')+'</svg><div><small>● Температура, °C</small>'+(series.some(m=>m.pulse!=null)?'<small>● Пульс, уд/мин</small>':'')+'</div></div>';
}
export function metrics(d) {
    const days=d.period ?? 7;
    const samples=(d.p.measurements || []).filter(m=>!days || m.day>=Math.floor(d.world.day)-days+1);
    const range=[1,7,30,0].map(n=>'<button data-period="'+n+'" aria-pressed="'+(days===n)+'">'+(n?n+'д':'Все')+'</button>').join('');
    const body=samples.length?combinedGraph(samples):'<p class="qh-no-record">Нет замеров за этот период</p>';
    return card('qh-metric-box','<span class="qh-wide-label">График показателей</span><span class="qh-narrow-label">Показатели</span>','<div class="qh-range">'+range+'</div>',body+(d.tab==='metrics'?clinicalReadings(d)+measure:!samples.length?measure:''));
}
function reproductiveTiles(d) {
    const p=d.p,day=d.world.day;
    if(p.gender==='male') return '';
    const c=cycleAt(p,day),g=pregnancyAt(p,day);
    const cycle=c?card('qh-cycle-tile','Менструальный цикл',link('cycle','›'),'<div class="qh-cycle-read"><div class="qh-wheel" style="--cycle-progress:'+100*c.day/p.cycle.length+'%"><div>День <b>'+c.day+'</b>из '+p.cycle.length+'</div></div><div><small>Фаза</small>'+esc(c.phase)+'<small>Вероятность беременности</small>'+(c.fertile?'Повышенная':'Низкая')+'</div></div><small class="qh-phone-term">День '+c.day+' из '+p.cycle.length+'</small><progress value="'+c.day+'" max="'+p.cycle.length+'"></progress>'):'';
    const term=g?g.week+' нед. '+g.remainder+' дн.':p.pregnancy.pending?'Ожидается результат':'Не отмечена';
    return cycle+(g || p.pregnancy.enabled?card('qh-preg-tile','Беременность',link('pregnancy','›'),'<div class="qh-term-read"><span aria-hidden="true">❧</span><div>'+term+'<small>'+(g?'Акушерский срок':'Нет записи о подтверждении')+'</small></div></div>'):'');
}
function activeEntries(d,h) {
    const rows=[];
    for(const i of d.p.injuries.filter(i=>!i.healed)) rows.push([i.text,ZONES[i.zone]+' · '+storyDay(i.start),injuryState(i,d.world.day).label,'active','data-edit-injury="'+esc(i.id)+'"']);
    for(const r of d.p.rules.filter(r=>r.active)) rows.push([r.name,r.symptom,'Активно','new','data-tab="illness"']);
    for(const a of d.p.allergies.split('\n').filter(Boolean)) rows.push([a,'Аллергия','Учтено','old','data-tab="dossier"']);
    for(const m of h.moodlets) rows.push([m.label,m.causes.join(' · '),'Симптом','active','data-tab="symptoms"']);
    const items=rows.map(([title,sub,badge,tone,attrs])=>'<button class="qh-entry" '+attrs+'><i aria-hidden="true">✥</i><span><b>'+esc(title)+'</b><small>'+esc(sub)+'</small></span><em class="qh-dot '+tone+'">'+badge+'</em></button>');
    const count='<small class="qh-count">'+rows.length+'</small>';
    const more=items.length>2?'<button data-action="toggle-states" aria-expanded="false" class="qh-all-states">Показать все ›</button>':'';
    return card('qh-active-box','Активные состояния',count+more,items.length?'<div class="qh-entries">'+items.join('')+'</div>':'<p>Нет записей</p>');
}
export function dashboard(d) {
    const {p,world}=d,h=healthState(p,world.day);
    const events=world.log.filter(e=>e.who===d.target).slice(-3).reverse();
    const latest=Math.max(-1,...events.map(e=>e.day),...Object.values(p.observations).map(o=>o.day),...(p.measurements || []).map(m=>m.day),...p.injuries.map(i=>i.start));
    const status=condition(d);
    const described=h.symptoms[0] || p.injuries.find(i=>!i.healed)?.text || p.rules.find(r=>r.active)?.name;
    const reason=described?esc(described)+'. Общее состояние — '+status.toLowerCase()+'.': status==='Стабильное'?'Общее состояние стабильное. Активных жалоб нет.':'Общее состояние требует наблюдения.';
    const patient=card('qh-summary-box','Кратко о состоянии','', '<div class="qh-mobile-id">'+identity(d)+'</div><p class="qh-brief">'+reason+'</p><details class="qh-condition"><summary>∿　'+status+'　ⓘ</summary><small>'+reason+'</small></details>'+vitals(d)+'<div class="qh-date"><b>▦　'+storyDay(world.day)+'</b><small>Обновлено · '+(latest<0?'—':storyDay(latest))+'</small></div>');
    const timeline=card('qh-events-box','Последние события',link('history','Все события →'),events.map(e=>'<button data-tab="history" class="qh-event"><small>'+storyDay(e.day)+'</small>'+esc(e.text)+'</button>').join('') || '<p>Нет записей</p>');
    return '<div class="qh-dashboard">'+patient+activeEntries(d,h)+bodyPanel(d)+timeline+metrics(d)+'<div class="qh-lower">'+reproductiveTiles(d)+card('qh-notes-box','Заметки','<button data-action="edit-notes" aria-label="Править заметки">✎</button>','<p>'+esc(p.notes || 'Нет записей')+'</p>')+'</div></div>';
}
