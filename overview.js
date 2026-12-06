import { ageAt, cycleAt, pregnancyAt, storyDay, ZONES } from './engine.js';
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
    if(h.mental!=='Спокойствие') reasons.push(h.mental);
    if(h.temperatureSource!=='расчёт' && parseFloat(h.temperature.replace(',','.'))>=38) reasons.push(h.temperature);
    const severe=h.severity==='severe' || active.some(r=>r.complicated);
    return {label:severe?'Ухудшение':reasons.length?'Требует наблюдения':'Стабильное',tone:severe?'danger':reasons.length?'active':'done',reasons:[...new Set(reasons)]};
}
function profile(d,h,status) {
    const pulse=d.p.measurements?.at(-1)?.pulse;
    const values=[['temperature','Температура',h.temperatureSource==='расчёт'?'—':h.temperature],['pulse','Пульс',pulse?pulse+' уд/мин':'—'],['physical','Самочувствие',h.physical.replace('Хорошее самочувствие','Хорошее')],['mind','Психика',h.mental]];
    const date=storyDay(d.world.day);
    const updated=d.world.log.filter(e=>e.who===d.target).at(-1)?.day ?? d.p.measurements?.at(-1)?.day;
    return '<section class="md-profile">'+heading('Кратко о состоянии','summary')+'<div class="md-id">'+identity(d)+'</div><div class="md-status">'+open('status','',badge(status.label,status.tone)+' ⓘ')+'</div><p class="md-reason">'+escape(status.reasons.slice(0,2).join(' · ') || 'Активных жалоб в карте нет.')+'<br>Общее состояние — '+escape(status.label.toLowerCase())+'.</p><div class="md-metrics">'+values.map(([key,title,val])=>open(Object.hasOwn(series,key)?'chart':'status',key,icon(key)+'<b>'+escape(val)+'</b><small>'+title+'</small>')).join('')+'</div><div class="md-datestamp"><span class="qh-stamp">'+date+'</span><small>Обновлено · '+(updated==null?'—':storyDay(updated))+'</small></div></section>';
}
function conditions(d,h) {
    const rows=[];
    const row=(kind,id,symbol,title,description,status)=>open(kind,id,icon(symbol)+'<span><b>'+escape(title)+'</b><small>'+escape(description)+'</small></span>'+status+'<i>›</i>','md-record');
    for(const i of d.p.injuries.filter(i=>!i.healed)) rows.push(row('injury',i.id,'illness',i.text,ZONES[i.zone]+' · '+storyDay(i.start),injuryBadge(i,d.world.day)));
    for(const r of d.p.rules.filter(r=>r.active)) rows.push(row('rule',r.id,'symptoms',r.name,r.symptom || storyDay(r.onset),diagnosisBadge(r)));
    for(const m of h.moodlets) rows.push(row('status','','pulse',m.label,m.causes.join(' · '),badge('Симптом','active')));
    for(const a of d.p.allergies.split('\n').filter(Boolean)) rows.push('<button class="md-record" data-tab="dossier">'+icon('dossier')+'<span><b>'+escape(a)+'</b><small>Аллергия</small></span>'+badge('Учтено','quiet')+'<i>›</i></button>');
    const more=rows.length>2?'<button data-md-more aria-expanded="false">Показать все ›</button>':'';
    return '<section class="md-conditions">'+heading('Активные состояния','symptoms','<span class="md-count">'+rows.length+'</span>'+more)+'<div class="md-records">'+(rows.join('') || empty('Нет записей'))+'</div></section>';
}
function body(d) {
    const injuries=d.p.injuries.filter(i=>i.zone===d.zone).sort((a,b)=>Number(a.healed)-Number(b.healed));
    const figure=(back)=>'<figure data-selected="'+(back===d.back)+'">'+atlasFigure(d.p,d.zone,back)+'<figcaption>'+(back?'Сзади':'Спереди')+'</figcaption></figure>';
    const options=Object.entries(ZONES).map(([k,v])=>'<option value="'+k+'" '+(k===d.zone?'selected':'')+'>'+v+'</option>').join('');
    const faces=['front','back'].map((side,i)=>'<button data-facing="'+side+'" aria-pressed="'+(Boolean(i)===d.back)+'">'+(i?'Сзади':'Спереди')+'</button>').join('');
    const legend=['Новое','Активное','Заживает','Старое','Рубец'].map((name,i)=>'<span data-legend="'+i+'">'+name+'</span>').join('');
    return '<section class="md-anatomy">'+heading('Состояние тела','body',tab('body','Подробнее →'))+'<div class="md-faces">'+faces+'</div><div class="md-anatomy-page"><div class="md-plate">'+figure(false)+figure(true)+'</div><div class="md-selection"><label><span>Локализация</span><select data-md-zone aria-label="Локализация">'+options+'</select></label>'+ (injuries.map(i=>'<article><h4>'+escape(i.text)+'</h4>'+injuryBadge(i,d.world.day)+'<dl><dt>Степень</dt><dd>'+levels[i.severity]+'</dd><dt>Дата</dt><dd>'+storyDay(i.start)+'</dd></dl>'+open('injury',i.id,'Открыть запись →')+'</article>').join('') || empty('Нет записей'))+'</div><div class="md-legend">'+legend+'</div></div></section>';
}
function graph(d,detail=false) {
    const key=d.overview.metric,[name,unit]=series[key];
    const samples=(d.p.measurements || []).filter(m=>Number.isFinite(m[key]) && (!d.period || m.day>=Math.floor(d.world.day)-d.period+1));
    if(!detail) {
        const records=(d.p.measurements || []).filter(m=>!d.period || m.day>=Math.floor(d.world.day)-d.period+1);
        const periods=[1,7,30,0].map(n=>'<button data-period="'+n+'" aria-pressed="'+(n===d.period)+'">'+(n?n+'д':'Все')+'</button>').join('');
        return '<section class="md-chart">'+heading('<span class="md-pc">График показателей</span><span class="md-phone">Показатели</span>','metrics','<div class="md-segment">'+periods+'</div>')+(records.length?open('chart',key,combinedGraph(records),'md-open-plot'):empty('Нет замеров за этот период')+'<button data-action="measure">Измерить показатели</button>')+'</section>';
    }
    const tools='<div class="md-chart-tools"><label>Показатель<select data-md-metric>'+Object.entries(series).map(([k,[n]])=>'<option value="'+k+'" '+(k===key?'selected':'')+'>'+n+'</option>').join('')+'</select></label><div class="md-segment">'+[1,7,30,0].map(v=>'<button data-period="'+v+'" aria-pressed="'+(v===d.period)+'">'+(v?v+'д':'Все')+'</button>').join('')+'</div></div>';
    let plot=empty('За выбранный период измерений нет.');
    if(samples.length) {
        const vals=samples.map(m=>m[key]),low=Math.min(...vals),high=Math.max(...vals);
        const range=samples.at(-1).day-samples[0].day;
        const coords=samples.map(m=>[range?4+292*(m.day-samples[0].day)/range:150,high===low?40:70-60*(m[key]-low)/(high-low)]);
        const point=Math.min(d.overview.point ?? samples.length-1,samples.length-1),m=samples[point];
        plot='<div class="md-plot"><b>'+escape(m[key])+' <small>'+unit+'</small></b><span>'+storyDay(m.day)+'</span><svg viewBox="0 0 300 80" aria-label="'+name+'" role="img"><path d="M0 10h300M0 40h300M0 70h300"/><polyline points="'+coords.map(p=>p.join(',')).join(' ')+'"/>'+coords.map(([x,y],i)=>'<circle data-md-point="'+i+'" tabindex="0" role="button" aria-label="'+storyDay(samples[i].day)+' · '+vals[i]+' '+unit+'" cx="'+x+'" cy="'+y+'" r="'+(i===point?4:2.6)+'"/>').join('')+'</svg><small>'+storyDay(samples[0].day)+'</small><small>'+storyDay(samples.at(-1).day)+'</small></div>';
    }
    return '<section class="md-chart">'+heading('Динамика показателей','metrics')+tools+plot+'<div class="md-section-foot"><button data-action="measure">Записать замер</button>'+(detail?'':open('chart',key,'Все измерения ›'))+'</div>'+(detail?samples.slice().reverse().map(m=>'<p class="md-line">'+storyDay(m.day)+' <b>'+m[key]+' '+unit+'</b></p>').join(''):'')+'</section>';
}
function eventButton(e,index) {
    const ref=e.related || {};
    const action=ref.injury?['injury',ref.injury]:ref.rule?['rule',ref.rule]:['event',index];
    const category=ref.injury?'Травма':ref.rule?'Заболевание':ref.sample?'Замер':'Наблюдение';
    return open(...action,'<small>'+storyDay(e.day)+' <em>'+category+'</em></small><span>'+escape(e.text)+'</span>','md-event');
}
function footerTiles(d) {
    const p=d.p,cycle=cycleAt(p,d.world.day),g=pregnancyAt(p,d.world.day);
    const term=g?g.week+' нед. '+g.remainder+' дн.':p.pregnancy.pending?'Ожидается результат':'Не отмечена';
    const cycleCard=p.gender!=='male' && cycle?'<button class="md-tile md-cycle" data-tab="cycle"><b>'+icon('cycle')+'Менструальный цикл</b><div class="md-cycle-ring" style="--phase:'+100*cycle.day/p.cycle.length+'%"><span>День<strong>'+cycle.day+'</strong>из '+p.cycle.length+'</span></div><span class="md-cycle-text"><small>Фаза</small>'+escape(cycle.phase)+'<small>Вероятность беременности</small>'+(cycle.fertile?'Повышенная':'Низкая')+'</span><small class="md-phone">День '+cycle.day+' из '+p.cycle.length+'</small><progress max="'+p.cycle.length+'" value="'+cycle.day+'"></progress><i>Подробнее →</i></button>':'';
    const pregnancy=p.gender!=='male' && (g || p.pregnancy.enabled)?'<button class="md-tile md-preg" data-tab="pregnancy"><b>'+icon('pregnancy')+'Беременность</b><span class="md-term">'+term+'</span><i>Подробнее →</i></button>':'';
    return '<div class="md-tiles">'+cycleCard+pregnancy+'<button data-action="edit-notes" class="md-tile md-notes"><b>'+icon('dossier')+'Заметки</b><span>'+escape(p.notes || 'Нет записей')+'</span></button></div>';
}
function detail(d,h,status) {
    const {kind,id}=d.overview;
    if(kind==='chart') return graph(d,true);
    const event=d.world.log[Number(id)];
    if(kind==='event' && event?.who===d.target) {
        const m=event.related?.sample;
        return heading(escape(event.text),'history')+'<p>'+storyDay(event.day)+'</p>'+(m?'<p>'+escape(m.temperature)+' °C · '+escape(m.pulse ?? '—')+' уд/мин</p>'+open('chart','temperature','Открыть график ›'):'');
    }
    if(kind==='status') return heading(status.label,'pulse')+'<ul>'+(status.reasons.length?status.reasons:['Активных жалоб в карте нет']).map(r=>'<li>'+escape(r)+'</li>').join('')+'</ul>'+conditions(d,h);
    const wound=kind==='injury', item=(wound?d.p.injuries:d.p.rules).find(r=>r.id===id);
    if(!item) return empty('Запись отсутствует в этой ветке.');
    const events=d.world.log.filter(e=>e.who===d.target && e.related?.[kind]===id);
    return heading(escape(wound?item.text:item.name),wound?'body':'symptoms')+(wound?injuryBadge(item,d.world.day):diagnosisBadge(item))+'<p>'+escape(wound?ZONES[item.zone]+' · '+levels[item.severity]:item.symptom)+'</p><h4>История записи</h4>'+(events.map(e=>'<p class="md-line"><small>'+storyDay(e.day)+'</small> '+escape(e.text)+'</p>').join('') || empty('Нет событий'))+(wound?'<button data-edit-injury="'+escape(id)+'">Редактировать запись</button>':tab('illness','Открыть лечение ›'));
}
export function overviewPage(d,editorHtml) {
    const h=healthState(d.p,d.world.day),status=healthDetails(d,h);
    const patient=escape(d.names[d.target]);
    const events=d.world.log.map((e,i)=>({e,i})).filter(({e})=>e.who===d.target).slice(-3).reverse();
    const toolbar=(t,n,s)=>'<button data-tab="'+t+'" aria-label="'+n+'" title="'+n+'">'+icon(s)+'</button>';
    const picker='<div class="qh-name-tabs" role="tablist">'+d.people.map(p=>'<button role="tab" data-person="'+escape(p.key)+'" aria-selected="'+(p.key===d.target)+'">'+escape(p.name)+'</button>').join('')+'<button data-action="person-add">＋</button></div>';
    const desk='<aside class="md-rail"><button class="md-rail-brand" data-action="patient-switch"><span>Медицинская<br>карта</span></button><div class="md-passport"><button class="md-who" data-action="patient-switch">'+identity(d)+'</button><div class="md-rail-condition"><b>'+icon('pulse')+' Текущее состояние</b>'+open('status','',badge(status.label,status.tone))+'</div>'+clinicalReadings(d)+'<button class="md-measure" data-action="measure">Измерить показатели</button></div><nav>'+navigation(d,'side')+'</nav><button data-action="export">↓ Экспорт карты</button></aside>';
    const head='<header class="md-head"><button data-action="patient-switch">'+icon('body')+'<span>Медицинская<br>карта</span></button><nav class="md-tabs">'+navigation(d,'top')+'</nav><div>'+toolbar('history','История','history')+toolbar('metrics','Показатели','metrics')+toolbar('settings','Настройки','settings')+'<button data-action="close" class="qh-close" aria-label="Закрыть">×</button></div></header>';
    const timeline='<section class="md-timeline">'+heading('Последние события','history',tab('history','Все события →'))+(events.map(({e,i})=>eventButton(e,i)).join('') || empty('Нет записей'))+'</section>';
    const overview='<div class="md-grid">'+profile(d,h,status)+conditions(d,h)+body(d)+timeline+graph(d)+footerTiles(d)+'</div>';
    const content=d.overview.kind?'<article class="md-detail"><button data-md-open="">‹ К обзору</button><small>'+patient+'</small>'+detail(d,h,status)+'</article>':overview;
    return picker+'<div class="qh-shell md-cover">'+desk+'<div class="md-sheet">'+head+'<div class="qh-status" role="status">'+escape([d.notice,...d.world.warnings].filter(Boolean).join(' '))+'</div><main class="qh-content md-content">'+editorHtml+content+'</main><nav class="md-bottom">'+navigation(d,'bottom')+'</nav></div></div>';
}
