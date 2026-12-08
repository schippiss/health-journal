import { ageAt, storyDay } from './engine.js';
import { icon } from './chart-icons.js';
import { healthState } from './health-state.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const primaryTabs={overview:'Обзор',dossier:'Досье',history:'История'};
export function navigation(d) {
    return Object.entries(primaryTabs).map(([key,label])=>'<button data-tab="'+key+'" aria-current="'+(key===d.primaryTab?'page':'false')+'"><span aria-hidden="true">'+icon(key)+'</span>'+label+'</button>').join('');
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
export function clinicalReadings(d,sidebar=false) {
    const last = d.p.measurements?.at(-1) || {};
    const readings = [['Давление',last.pressure],['Дыхание',last.respiration && last.respiration+' /мин'],['Сатурация',last.saturation && last.saturation+'%']];
    let values=readings.filter(([,value])=>value);
    if(!sidebar) {
        const h=healthState(d.p,d.world.day);
        values=[['Температура',h.temperatureSource==='расчёт'?'—':h.temperature],['Пульс',last.pulse && last.pulse+' уд/мин'],...readings];
    }
    if(!values.length) return '';
    return '<dl class="qh-clinical">'+values.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value || '—')+'</dd></div>').join('')+'</dl>';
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
