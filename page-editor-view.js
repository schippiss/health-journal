import { PHYSICAL_STATES, MENTAL_STATES } from './health-state.js';
import { ZONES } from './engine.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function pageEditor(editor,data) {
 const v=editor.values;
 const input=(key,label,type='text',attrs='')=>'<label>'+label+'<input data-page-field="'+key+'" type="'+type+'" value="'+esc(v[key])+'" '+attrs+'></label>';
 const area=(key,label,max=4000)=>'<label>'+label+'<textarea data-page-field="'+key+'" maxlength="'+max+'">'+esc(v[key])+'</textarea></label>';
 const select=(key,label,options)=>'<label>'+label+'<select data-page-field="'+key+'">'+Object.entries(options).map(([value,name])=>'<option value="'+esc(value)+'" '+(v[key]===value?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>';
 const check=(key,label)=>'<label class="qh-check"><input type="checkbox" data-page-field="'+key+'" '+(v[key]?'checked':'')+'>'+label+'</label>';
 const physical=Object.fromEntries(Object.values(PHYSICAL_STATES).map(t=>[t,t]));
 if(!Object.hasOwn(physical,v.physical)) physical[v.physical]=v.physical;
 const mental=Object.fromEntries(Object.values(MENTAL_STATES).map(t=>[t,t]));
 const buttons='<div class="qh-page-save"><button type="button" data-action="editor-save" class="primary">Сохранить</button><button type="button" data-action="editor-cancel">Отмена</button><small>Изменения пока только в черновике</small></div>';
 const statuses='<fieldset><legend>Текущее состояние</legend><div class="qh-row">'+input('temperature','Температура, °C','number','min="30" max="44" step="0.1"')+select('physical','Самочувствие',physical)+select('mental','Ментальное состояние',mental)+'</div><small>Правка показателя действует до нового наблюдения о нём, максимум одни игровые сутки.</small></fieldset>';
 let fields='';
 if(editor.tab==='pregnancy') {
    const parents=Object.fromEntries(data.people.filter(p=>p.key!==data.target).map(p=>[p.key,p.name]));
    fields='<fieldset><legend>Беременность</legend>'+check('pregnancy.active','Беременность отмечена')+'<small>Срок после зачатия. Акушерский срок рассчитывается отдельно: +2 недели.</small><div class="qh-row">'+input('weeks','Полных недель','number','min="0" max="49"')+input('days','Дополнительных дней','number','min="0" max="6"')+'</div>'+area('pregnancy.findings','Особенности развития и наблюдения',2000)+select('parent','Второй родитель',{'':'Не указан',...parents})+'<small>Изменение второго родителя пересчитает игровую наследственность ребёнка. Снятие отметки беременности завершит её в карте.</small></fieldset>';
 } else {
    fields='<fieldset><legend>Досье</legend><div class="qh-row">'+input('age','Возраст','number','min="0" max="9999"')+input('height','Рост, см','number','min="1" max="350" step="0.1"')+select('gender','Пол',{unknown:'Не указан',female:'Женский',male:'Мужской'})+select('sex','Силуэт',{neutral:'Схематичный',female:'Женский',male:'Мужской'})+'</div>'+[['conditions','Болезни и особенности'],['allergies','Аллергии'],['traits','Предрасположенности · заметки'],['intolerances','Пищевые ограничения'],['family','Семейные и внешние черты'],['notes','Личные заметки']].map(([k,l])=>area(k,l)).join('')+'</fieldset>';
    fields+='<fieldset><legend>Повреждения</legend>'+editor.injuries.map((i,n)=>'<div class="qh-edit-wound">'+area('injury.'+n+'.text','Описание',500)+select('injury.'+n+'.zone','Область',ZONES)+check('injury.'+n+'.healed','Зажило')+check('injury.'+n+'.remove','Удалить ошибочную запись')+'</div>').join('')+'<details><summary>＋ Добавить повреждение</summary>'+input('newInjuryText','Описание','text','maxlength="500"')+select('newInjuryZone','Область',ZONES)+select('newInjurySeverity','Тяжесть',{mild:'Лёгкая',medium:'Умеренная',severe:'Серьёзная'})+'</details></fieldset>';
 }
 return '<section class="qh-editor qh-page-editor"><h3>Правка страницы · '+esc(data.names[data.target])+'</h3>'+buttons+statuses+fields+buttons+'</section>';
}
