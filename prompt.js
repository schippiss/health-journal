import { ageAt } from './engine.js';
export function healthInstruction(world,names,options) {
 if(!options.autoTime && !options.autoEvents) return '';
 const lines=[
  'Health tracker. End the normal reply with <!--QH:'+JSON.stringify({v:4,day:world.day,timeQuote:'',events:[]})+'-->. No extra reply.',
  options.autoTime?'day is absolute story time (1h=1/24d), not message count. Change only for explicit elapsed time; timeQuote copies its exact words from this exchange. The given day already includes user time skips: never add them twice.':'Keep day unchanged.',
 ];
 if(!options.autoEvents) return lines.concat('Keep events empty.').join('\n');
 lines.push('Characters '+JSON.stringify(names)+'. Read the latest user turn + reply. Record new established medical facts once, attributed to the affected person. Skip negation, hypotheticals, memories, plans and activities. Never invent diagnoses from symptoms. quote means exact words from this exchange; never display quotes in the card. Events are chronological; optional at is absolute event day within a time skip.');
 lines.push(
 'Each event: who (key), type, fields below. Text in Russian.',
 'status: field=physical, code=well|fatigue|weakness|nausea|headache|dizziness|pain|fever|chills|breathless|cramps|itching|insomnia; or field=mental, code=calm|anxiety|distress|panic|low|irritability|exhaustion. Optional intensity=1..3, hours only if established; cause only if explicitly linked in quote. Report changes, not a replacement snapshot: omitted symptoms remain active. Multiple symptoms may coexist; calm/well never clears other symptoms. Use action=resolved with the symptom code and quote only when that specific symptom explicitly ends. Repeated mention does not reset its timer. For explicitly stated temperature only: field=temperature,text="38.2"; otherwise tracker calculates it.',
 'magic: code=enchanted (чары)|curse (порча)|hex (проклятие),action=start|resolved,quote. Only established effects or actual removal.',
 'recovery: kind=sleep|rest|support,completed=true,hours=actual duration,episode=stable id,quote. Only a completed rest/sleep or received emotional support, never lying down, intentions or offered help. Omit when duration is unknown. Never repeat an episode.',
 'injury: zone=head|chest|abdomen|back|buttocks|leftArm|rightArm|leftLeg|rightLeg,text,severity=mild|medium|severe; optional duration in days. Include user-stated injuries; avoid existing duplicates.',
 'healed: injury=existing id,quote of actual healing. Never infer recovery from silence.',
 'condition: action=start|treat|recover,kind=cold|stomach|allergy|asthma|migraine|custom,name,rule=existing id if known,quote. Treatment must concern an established illness and actually occur, not a purchase or plan. Recovery needs quote explicitly ending the episode. For unnamed illness use custom, name=Недомогание.',
 'fact: field=conditions|allergies|intolerances,text,quote. Enduring facts only.',
 'factor: factor=stress|sleepLoss|exertion|allergen|infection|rest,days. Only established circumstances.',
 'No infection from wind, open windows, cold air or rivers. infection factor requires quote + route=respiratory (contagious contact) or food (consumed contaminated food/water). Tracker delays onset. Infection condition start needs a quoted established diagnosis, never inferred from weather or chills.'
 );
 const profiles=Object.entries(world.profiles).filter(([key])=>Object.hasOwn(names,key));
 const reproductive=profiles.some(([,p])=>p.gender!=='male' && ageAt(p,world.day)>=18 && (p.cycle.enabled || p.pregnancy.enabled || p.pregnancy.active));
 if(reproductive) lines.push(
 'Reproduction (enabled adults only): exposure requires an explicitly completed conception-capable episode with semen exposure, not intercourse starting/continuing. Fields: unprotected=true,conceptionPossible=true,completed=true,semenExposure=true,episode=stable id,parent=other biological parent key if explicit,quote. Once per episode; tracker rolls the outcome.',
 'gestation: action=confirmed|ended,quote. weeks and basis=conception|obstetric only when stated. Repeated mention never restarts pregnancy; dated=true only for explicitly corrected examination dating. Ending needs confirmed outcome=birth|loss|termination. fetal: text=confirmed finding,quote. Never infer pregnancy or fetal pathology from symptoms.'
 );
 const known={};
 for(const [key,p] of profiles) {
    const injuries=p.injuries.filter(i=>!i.healed).slice(-10).map(i=>({id:i.id,zone:i.zone,text:i.text.slice(0,70)}));
    const illnesses=p.rules.filter(r=>r.active || !r.id.startsWith('auto-')).slice(0,12).map(r=>({id:r.id,name:r.name,active:r.active}));
    if(injuries.length || illnesses.length) known[key]={injuries,illnesses};
 }
 if(Object.keys(known).length) lines.push('Existing '+JSON.stringify(known));
 return lines.join('\n');
}
