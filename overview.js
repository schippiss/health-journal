import { moodDuration } from './moodlets.js';
import { cycleAt, pregnancyAt, storyDay, ZONES } from './engine.js';
import { healthState } from './health-state.js';
import { atlasFigure } from './atlas.js';
import { icon } from './chart-icons.js';
import { identity, navigation, clinicalReadings, combinedGraph } from './dashboard.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tab = (key,label) => '<button data-tab="'+key+'">'+label+'</button>';
const open = (key,id,label,cls='') => '<button class="'+cls+'" data-md-open="'+key+'" data-id="'+escape(id)+'">'+label+'</button>';
const badge = (label,tone) => '<span class="md-badge" data-tone="'+tone+'">'+escape(label)+'</span>';
const empty = text => '<p class="md-empty">'+text+'</p>';
const heading = (name,symbol,action='') => '<div class="md-section-head"><h3>'+icon(symbol)+name+'</h3>'+action+'</div>';
const levels = {mild:'Лёгкая',medium:'Умеренная',severe:'Тяжёлая'};
const series = {temperature:['Температура','°C'],pulse:['Пульс','уд/мин']};

function injuryBadge(i,day) {
    if(i.healed) return badge('Восстановлено','done');
    if(i.severity==='severe') return badge('Тяжёлая травма','danger');
    return day-i.start<1 ? badge('Новое','changed') : badge('Активно','active');
}
function diagnosisBadge(r) {
    if(!r.active) return badge('Завершено','done');
    return r.complicated || ['dangerous','fatal'].includes(r.category) ? badge('Осложнение / риск','danger') : badge('Активно','active');
}
function healthDetails(d,h) {
    const active=d.p.rules.filter(r=>r.active), injuries=d.p.injuries.filter(i=>!i.healed);
    const reasons=[...injuries.map(i=>i.text),...active.map(r=>r.name),...h.symptoms];
    reasons.push(...h.moodlets.filter(m=>m.field==='magic').map(m=>m.label));
    if(h.mental!=='Спокойствие') reasons.push(h.mental);
    if(h.temperatureSource!=='расчёт' && parseFloat(h.temperature.replace(',','.'))>=38) reasons.push(h.temperature);
    const severe=h.severity==='severe' || active.some(r=>r.complicated);
    return {label:severe?'Ухудшение':reasons.length?'Требует наблюдения':'Стабильное',tone:severe?'danger':reasons.length?'active':'done',reasons:[...new Set(reasons)]};
}
function profile(d,h,status,inline) {
    const chips=[];
    const chip=(kind,id,symbol,label)=>open(kind,id,icon(symbol)+'<span>'+escape(label)+'</span>','md-mood');
    const fever=h.temperatureSource!=='расчёт' && parseFloat(h.temperature.replace(',','.'))>=38;
    if(fever) chips.push(chip('status','','temperature','Жар · '+h.temperature));
    const rules=d.p.rules.filter(r=>r.active);
    for(const m of h.moodlets) {
        if(fever && m.label==='Жар' || rules.some(r=>r.name===m.label)) continue;
        const symbol={mental:'mind',physical:'physical',magic:'summary'}[m.field] || 'symptoms';
        chips.push(chip('mood',m.field+':'+m.label,symbol,m.label));
    }
    for(const r of rules) chips.push(chip('rule',r.id,'symptoms',r.name));
    if(d.p.pregnancy.known && pregnancyAt(d.p,d.world.day)) chips.push(tab('pregnancy',icon('pregnancy')+'<span>Беременность</span>'));
    const moods=chips.length?'<div class="md-moods">'+chips.join('')+'</div>':'';
    const date=storyDay(d.world.day);
    const updated=d.world.log.findLast(e=>e.who===d.target)?.day ?? d.p.measurements?.at(-1)?.day;
    return '<section class="md-profile">'+heading('Кратко о состоянии','summary')+'<div class="md-id">'+identity(d)+'</div><div class="md-status">'+open('status','',badge(status.label,status.tone)+' ⓘ')+'</div>'+open('status','','Общее состояние — '+escape(status.label.toLowerCase())+' ⓘ','md-reason')+moods+'<div class="md-datestamp"><span class="qh-stamp">'+date+'</span><small>Обновлено · '+(updated==null?'—':storyDay(updated))+'</small></div>'+inline+'</section>';
}
function conditions(d,inline='') {
    const rows=[];
    const row=(kind,id,symbol,title,description,status)=>open(kind,id,icon(symbol)+'<span><b>'+escape(title)+'</b><small>'+escape(description)+'</small></span>'+status+'<i>›</i>','md-record');
    for(const i of d.p.injuries.filter(i=>!i.healed)) rows.push(row('injury',i.id,'illness',i.text,ZONES[i.zone]+' · '+storyDay(i.start),injuryBadge(i,d.world.day)));
    for(const r of d.p.rules.filter(r=>r.active)) rows.push(row('rule',r.id,'symptoms',r.name,r.symptom || storyDay(r.onset),diagnosisBadge(r)));
    /* Moodlets are shown in the profile above. */
    for(const a of d.p.allergies.split('\n').filter(Boolean)) rows.push('<div class="md-record">'+icon('dossier')+'<span><b>'+escape(a)+'</b><small>Аллергия</small></span>'+badge('Учтено','quiet')+'</div>');
    const more=rows.length>2?'<button data-md-more aria-expanded="'+!!d.overview.expanded+'">'+(d.overview.expanded?'Свернуть':'Показать все ›')+'</button>':'';
    return '<section class="md-conditions'+(d.overview.expanded?' expanded':'')+'">'+heading('Активные состояния','symptoms','<span class="md-count">'+rows.length+'</span>'+more)+'<div class="md-records">'+(rows.join('') || empty('Нет записей'))+'</div>'+inline+'</section>';
}
function body(d,inline) {
    const injuries=d.p.injuries.filter(i=>i.zone===d.zone).sort((a,b)=>Number(a.healed)-Number(b.healed));
    const figure=(back)=>'<figure data-side="'+(back?'back':'front')+'" data-selected="'+(back===d.back)+'">'+atlasFigure(d.p,d.zone,back)+'<figcaption>'+(back?'Сзади':'Спереди')+'</figcaption></figure>';
    const options=Object.entries(ZONES).map(([k,v])=>'<option value="'+k+'" '+(k===d.zone?'selected':'')+'>'+v+'</option>').join('');
    const faces=['front','back'].map((side,i)=>'<button data-facing="'+side+'" aria-pressed="'+(Boolean(i)===d.back)+'">'+(i?'Сзади':'Спереди')+'</button>').join('');
    const legend=['Новое','Активное','Заживает','Старое','Рубец'].map((name,i)=>'<span data-legend="'+i+'">'+name+'</span>').join('');
    return '<section class="md-anatomy">'+heading('Состояние тела','body')+'<div class="md-faces">'+faces+'</div><div class="md-anatomy-page"><div class="md-plate">'+figure(false)+figure(true)+'</div><div class="md-selection"><label><span>Локализация</span><select data-md-zone aria-label="Локализация">'+options+'</select></label>'+ (injuries.map(i=>'<article><h4>'+escape(i.text)+'</h4>'+injuryBadge(i,d.world.day)+'<dl><dt>Степень</dt><dd>'+levels[i.severity]+'</dd><dt>Дата</dt><dd>'+storyDay(i.start)+'</dd></dl>'+(inline && d.overview.id===i.id?'':open('injury',i.id,'Открыть запись →'))+'</article>').join('') || empty('Нет записей'))+'</div><div class="md-legend">'+legend+'</div></div>'+inline+'</section>';
}
function graph(d,detail=false,inline='') {
    const key=d.overview.metric,[name,unit]=series[key];
    if(!detail) {
        const records=(d.p.measurements || []).filter(m=>!d.period || m.day>=Math.floor(d.world.day)-d.period+1);
        const periods=[1,7,30,0].map(n=>'<button data-period="'+n+'" aria-pressed="'+(n===d.period)+'">'+(n?n+'д':'Все')+'</button>').join('');
        return '<section class="md-chart">'+heading('<span class="md-pc">График показателей</span><span class="md-phone">Показатели</span>','metrics','<div class="md-segment">'+periods+'</div>')+(records.length?open('chart',key,combinedGraph(records),'md-open-plot'):empty('Нет замеров за этот период'))+(d.editor?.kind!=='measure'?'<button data-action="measure">Записать замер</button>':'')+inline+'</section>';
    }
    const samples=(d.p.measurements || []).filter(m=>Number.isFinite(m[key]) && (!d.period || m.day>=Math.floor(d.world.day)-d.period+1));
    const tools='<div class="md-chart-tools"><label>Показатель<select data-md-metric>'+Object.entries(series).map(([k,[n]])=>'<option value="'+k+'" '+(k===key?'selected':'')+'>'+n+'</option>').join('')+'</select></label><div class="md-segment">'+[1,7,30,0].map(v=>'<button data-period="'+v+'" aria-pressed="'+(v===d.period)+'">'+(v?v+'д':'Все')+'</button>').join('')+'</div></div>';
    let plot=empty('За выбранный период измерений нет.');
    if(samples.length) {
        const vals=samples.map(m=>m[key]),low=Math.min(...vals),high=Math.max(...vals);
        const range=samples.at(-1).day-samples[0].day;
        const coords=samples.map(m=>[range?4+292*(m.day-samples[0].day)/range:150,high===low?40:70-60*(m[key]-low)/(high-low)]);
        const point=Math.min(d.overview.point ?? samples.length-1,samples.length-1),m=samples[point];
        plot='<div class="md-plot"><b>'+escape(m[key])+' <small>'+unit+'</small></b><span>'+storyDay(m.day)+'</span><svg viewBox="0 0 300 80" aria-label="'+name+'" role="img"><path d="M0 10h300M0 40h300M0 70h300"/><polyline points="'+coords.map(p=>p.join(',')).join(' ')+'"/>'+coords.map(([x,y],i)=>'<circle data-md-point="'+i+'" tabindex="0" role="button" aria-label="'+storyDay(samples[i].day)+' · '+vals[i]+' '+unit+'" cx="'+x+'" cy="'+y+'" r="'+(i===point?4:2.6)+'"/>').join('')+'</svg><small>'+storyDay(samples[0].day)+'</small><small>'+storyDay(samples.at(-1).day)+'</small></div>';
    }
    return '<section class="md-chart">'+heading('Динамика показателей','metrics')+tools+plot+'<div class="md-section-foot"><button data-action="measure">Записать замер</button></div>'+clinicalReadings(d)+samples.slice().reverse().map(m=>'<p class="md-line">'+storyDay(m.day)+' <b>'+m[key]+' '+unit+'</b></p>').join('')+'</section>';
}
function eventButton(e,index) {
    const ref=e.related || {};
    const action=ref.injury?['injury',ref.injury]:ref.rule?['rule',ref.rule]:['event',index];
    const category=ref.injury?'Травма':ref.rule?'Заболевание':ref.sample?'Замер':'Наблюдение';
    return open(...action,'<small>'+storyDay(e.day)+' <em>'+category+'</em></small><span>'+escape(e.text)+'</span>','md-event');
}
function footerTiles(d,notesForm) {
    const p=d.p,cycle=cycleAt(p,d.world.day),g=pregnancyAt(p,d.world.day);
    const term=g?g.week+' нед. '+g.remainder+' дн.':p.pregnancy.pending?'Ожидается результат':'Не отмечена';
    const cycleCard=p.gender!=='male' && cycle?'<button class="md-tile md-cycle" data-tab="cycle"><b>'+icon('cycle')+'Менструальный цикл</b><div class="md-cycle-ring" style="--phase:'+100*cycle.day/p.cycle.length+'%"><span>День<strong>'+cycle.day+'</strong>из '+p.cycle.length+'</span></div><span class="md-cycle-text"><small>Фаза</small>'+escape(cycle.phase)+'<small>Вероятность беременности</small>'+(cycle.fertile?'Повышенная':'Низкая')+'</span><small class="md-phone">День '+cycle.day+' из '+p.cycle.length+'</small><progress max="'+p.cycle.length+'" value="'+cycle.day+'"></progress><i>Подробнее →</i></button>':'';
    const pregnancy=p.gender!=='male' && (g || p.pregnancy.enabled || p.cycle.enabled)?'<button class="md-tile md-preg" data-tab="pregnancy"><b>'+icon('pregnancy')+'Беременность</b><span class="md-term">'+term+'</span><i>Подробнее →</i></button>':'';
    return '<div class="md-tiles">'+cycleCard+pregnancy+(notesForm?'<section class="md-tile md-notes">'+notesForm+'</section>':'<button data-action="edit-notes" class="md-tile md-notes"><b>'+icon('dossier')+'Заметки</b><span>'+escape(p.notes || 'Нет записей')+'</span></button>')+'</div>';
}
function detail(d,status,healthSummary,h) {
    const {kind,id}=d.overview;
    if(kind==='chart') return graph(d,true);
    const event=d.world.log[Number(id)];
    if(kind==='event' && event?.who===d.target) {
        const m=event.related?.sample;
        return heading(escape(event.text),'history')+'<p>'+storyDay(event.day)+'</p>'+(m?'<p>'+escape(m.temperature)+' °C · '+escape(m.pulse ?? '—')+' уд/мин</p>'+open('chart','temperature','Открыть график ›'):'');
    }
    if(kind==='mood') {
        const m=h.moodlets.find(item=>item.field+':'+item.label===id);
        return m?heading(escape(m.label),m.field==='magic'?'summary':'pulse')+'<p>'+escape(m.causes.join(' · '))+'</p><small>'+escape([m.phase,moodDuration(m.until,d.world.day)].filter(Boolean).join(' · '))+'</small>':empty('Состояние прошло.');
    }
    if(kind==='status') return heading(status.label,'pulse')+healthSummary+'<ul>'+(status.reasons.length?status.reasons:['Активных жалоб в карте нет']).map(r=>'<li>'+escape(r)+'</li>').join('')+'</ul>';
    const wound=kind==='injury', item=(wound?d.p.injuries:d.p.rules).find(r=>r.id===id);
    if(!item) return empty('Запись отсутствует в этой ветке.');
    const events=d.world.log.filter(e=>e.who===d.target && e.related?.[kind]===id);
    let action='';
    if(wound) action='<button data-edit-injury="'+escape(id)+'">Редактировать запись</button>';
    else if(item.active && item.treatmentDay===Math.floor(d.world.day)) action=badge('Лечение отмечено сегодня','done');
    else if(item.active && item.until!==null) action='<label>Лечение в сцене<input data-treatment-note maxlength="160" placeholder="Что сделал персонаж?"></label><button data-illness="'+escape(id)+'" data-illness-action="treat">Отметить лечение</button>';
    return heading(escape(wound?item.text:item.name),wound?'body':'symptoms')+(wound?injuryBadge(item,d.world.day):diagnosisBadge(item))+'<p>'+escape(wound?ZONES[item.zone]+' · '+levels[item.severity]:item.symptom)+'</p><h4>История записи</h4>'+(events.map(e=>'<p class="md-line"><small>'+storyDay(e.day)+'</small> '+escape(e.text)+'</p>').join('') || empty('Нет событий'))+action;
}
export function journalPage(d,editorHtml,pageHtml,healthSummary='') {
    const h=healthState(d.p,d.world.day),status=healthDetails(d,h);
    const picker='<div class="qh-name-tabs" role="tablist" aria-label="Персонажи">'+d.people.map(p=>'<button role="tab" data-person="'+escape(p.key)+'" aria-selected="'+(p.key===d.target)+'">'+escape(p.name)+'</button>').join('')+'<button data-action="person-add">＋</button></div>';
    const desk='<aside class="md-rail"><div class="md-rail-brand"><span>Медицинская<br>карта</span></div><div class="md-passport"><button class="md-who" data-action="patient-switch">'+identity(d)+'</button><div class="md-rail-condition"><b>'+icon('pulse')+' Текущее состояние</b>'+badge(status.label,status.tone)+'</div>'+clinicalReadings(d,true)+'</div></aside>';
    const head='<header class="md-head"><button data-action="patient-switch">'+icon('body')+'<span>Медицинская<br>карта</span></button><nav class="md-tabs">'+navigation(d)+'</nav><div><button class="md-settings" data-tab="settings" aria-label="Настройки" title="Настройки">'+icon('settings')+'</button><button data-action="close" class="qh-close" aria-label="Закрыть">×</button></div></header>';
    let content=pageHtml;
    if(d.tab==='overview') {
        const notesForm=d.editor?.kind==='text' && d.editor.field==='notes'?editorHtml:'';
        const measureForm=d.editor?.kind==='measure'?editorHtml:'';
        const injuryForm=d.editor?.kind==='injury' && d.overview.kind==='injury'?editorHtml:'';
        if(notesForm || measureForm || injuryForm) editorHtml='';
        const inline=section=>{
            if(!d.overview.kind || section!==d.overview.section) return '';
            return '<article class="md-detail"><button class="md-collapse" data-md-open="" aria-label="Свернуть подробности">×</button>'+detail(d,status,healthSummary,h)+injuryForm+'</article>';
        };
        const chart=d.overview.kind==='chart' && d.overview.section==='chart'?'<section class="md-chart">'+inline('chart')+'</section>':graph(d,false,measureForm);
        const events=[];
        for(let i=d.world.log.length-1;i>=0 && events.length<3;i--) {
            if(d.world.log[i].who===d.target) events.push({e:d.world.log[i],i});
        }
        const timeline='<section class="md-timeline">'+heading('Последние события','history',tab('history','Все события →'))+(events.map(({e,i})=>eventButton(e,i)).join('') || empty('Нет записей'))+inline('timeline')+'</section>';
        content='<div class="md-grid">'+profile(d,h,status,inline('profile'))+conditions(d,inline('conditions'))+body(d,inline('anatomy'))+timeline+chart+footerTiles(d,notesForm)+'</div>';
    }
    return picker+'<div class="qh-shell md-cover">'+desk+'<div class="md-sheet">'+head+'<div class="qh-status" role="status">'+escape([d.notice,...d.world.warnings].filter(Boolean).join(' '))+'</div><main class="qh-content md-content">'+editorHtml+content+'</main><nav class="md-bottom">'+navigation(d)+'</nav></div></div>';
}
