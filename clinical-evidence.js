// Conservative filters for explicit Russian/English medical events.
const doubtful=text=>/(?:если|возможно|кажется|казалось|похоже|подозр|может быть|собира(?:лся|лась)|планиру|не\s+(?:был|была|болел|заболел|контактировал|прош|исчез|ел|пил)|\b(?:if|might|plans? to|did not|not infected)\b)/iu.test(text);
const ambient=text=>/(?:сквозняк|открыт[^.]{0,16}окн|холодн[^.]{0,16}(?:ветер|воздух|вод)|прохлад|мимо реки|open window|cold wind|draft)/iu.test(text);
const respiratory=text=>/(?:ОРВИ|грипп|респираторн[^.]{0,24}инфекц|простуд|influenza|respiratory infection|\bflu\b)/iu.test(text);
const gastrointestinal=text=>/(?:кишечн[^.]{0,24}инфекц|гастроэнтерит|пищев[^.]{0,15}отравлен|gastroenteritis|food poisoning)/iu.test(text);
export const infectionNameKind=name=>respiratory(String(name || ''))?'cold':gastrointestinal(String(name || ''))?'stomach':'';
export function infectionContact(quote,route='') {
 const text=String(quote || '').trim();
 if(!text || doubtful(text)) return '';
 const contact=/(?:контактировал|контакт с|общал(?:ся|ась)|рядом с|ухаживал|кашлянул[^.]{0,24}(?:на|в лицо)|close contact|caring for|coughed on)/iu.test(text);
 const contagious=/(?:заразн|инфицирован|ОРВИ|грипп|infected|contagious|\bflu\b)/iu.test(text);
 const ate=/(?:съел|съела|выпил|выпила|пил[аи]?\s|ел[аи]?\s|проглот|ate|drank|consumed)/iu.test(text);
 const contaminated=/(?:испорчен|заражён|заражен|загрязнён|загрязнен|contaminated|spoiled)/iu.test(text);
 if((!route || route==='respiratory') && contact && contagious) return 'cold';
 if((!route || route==='food') && ate && contaminated) return 'stomach';
 return '';
}
export function establishedInfection(kind,quote) {
 const text=String(quote || '').trim();
 if(!text || doubtful(text)) return false;
 const named=kind==='cold'?respiratory(text):gastrointestinal(text);
 if(!named || !/(?:диагност|подтвержд|заболел|болеет|болел|болела|подхватил|у него|у неё|у нее|у персонажа|diagnos|confirmed|has the flu|fell ill)/iu.test(text)) return false;
 // A weather-based inference is not a diagnosis, even when called a "cold".
 if(ambient(text) && !/(?:диагност|подтвержд|diagnos|confirmed)/iu.test(text)) return false;
 return true;
}
const symptomWords={
 'Усталость':/устал|fatigue/iu,'Слабость':/слабост|weakness/iu,'Тошнота':/тошнот|тошнить|nausea/iu,
 'Головная боль':/голов[^.]{0,18}бол|headache/iu,'Головокружение':/головокруж|dizz/iu,'Боль':/боль|болеть|pain/iu,
 'Жар':/жар|лихорад|fever/iu,'Озноб':/озноб|chills/iu,'Одышка':/одышк|breathless/iu,'Спазмы':/спазм|cramp/iu,
 'Зуд':/зуд|itch/iu,'Бессонница':/бессонниц|insomnia/iu,
 'Тревога':/тревог|тревож|anxiety/iu,'Сильный стресс':/стресс|stress/iu,'Паника':/паник|panic/iu,
 'Подавленность':/подавлен|low mood/iu,'Раздражительность':/раздражительн|irritab/iu,'Эмоциональное истощение':/истощен|истощён|exhaustion/iu
};
export function resolvedSymptom(label,quote) {
 const text=String(quote || '');
 if(!text || doubtful(text) || /(?:не|не\s+совсем|почти)\s+(?:прош|исчез|отступ|прекрат)/iu.test(text)) return false;
 if(['Тревога','Паника'].includes(label) && /(?:успокоил(?:ся|ась)|calmed down)/iu.test(text) && !/(?:не\s+успоко|not.*calm)/iu.test(text)) return true;
 return !!symptomWords[label]?.test(text) && /(?:прошл[аои]|исчезл|отступил|прекратил|перестал[^.]{0,24}(?:тошнить|болеть|тревож)|больше не|resolved|subsided|gone|no longer)/iu.test(text);
}

export function explicitRecovery(quote,injury=false) {
 const text=String(quote || '');
 if(!text || doubtful(text) || /(?:не|ещё не|еще не)\s+(?:зажил|выздоров|прош|восстанов)/iu.test(text)) return false;
 return injury?/(?:зажил|рана закрылась|wound healed|fully healed)/iu.test(text):/(?:выздоровел|выздоровела|болезнь отступила|(?:приступ|эпизод|мигрень|простуда|инфекция|головная боль)[^.]{0,30}(?:прош|закончил|прекрат|заверш)|recovered|illness resolved)/iu.test(text);
}
