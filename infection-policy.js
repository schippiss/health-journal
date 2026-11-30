import {infectionContact} from './clinical-evidence.js';
export const infectionRule=kind=>kind==='cold' || kind==='stomach';
export function registerContact(p,event,day,source) {
 const kind=source==='manual'?(event.route==='food'?'stomach':'cold'):infectionContact(event.quote,event.route);
 if(!kind) return false;
 p.infectionExposures ||= [];
 const id=String(event.episode || (source==='manual'?event.id || day:Math.floor(day)+':'+event.quote)).slice(0,550)+':'+kind;
 if(p.infectionExposures.some(e=>e.id===id)) return false;
 const delay=kind==='cold'?1:.5; // conservative game minimum, not a clinical estimate
 const duration=Number.isFinite(event.days)?Math.max(.05,Math.min(30,event.days)):1;
 p.infectionExposures.push({id,kind,at:day,ready:day+delay,until:day+delay+duration});
 p.infectionExposures=p.infectionExposures.slice(-200);
 return true;
}
export function infectionWindow(p,kind,day) {
 const exposures=(p.infectionExposures || []).filter(e=>e.kind===kind);
 return {
    active:exposures.some(e=>e.ready<=day && e.until>day),
    boundaries:exposures.flatMap(e=>[e.ready,e.until]).filter(t=>t>day)
 };
}
