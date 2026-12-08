const effects = [
    ['enchanted','start',['заколдован','заколдована','под чарами']],
    ['enchanted','resolved',['расколдован','расколдована','свободен от чар','свободна от чар']],
    ['hex','start',['проклят','проклята']],
    ['hex','resolved',['свободен от проклятия','свободна от проклятия']],
    ['curse','start',['под действием порчи']],
    ['curse','resolved',['свободен от порчи','свободна от порчи']],
];
// Conservative fallback for ordinary replies that omit the service marker.
export function sceneStatuses(text, people, speaker) {
    const events = [];
    for (const sentence of String(text).split(/(?<=[.!?])\s+|\n/u)) {
        if (/[?]|\bif\b|(?:если|вдруг|казалось|вчера|раньше|кажется|возможно|вспомнил|было бы)/iu.test(sentence)) continue;
        const lower = sentence.toLocaleLowerCase();
        const named = Object.entries(people).filter(([,name]) => name && lower.includes(name.toLocaleLowerCase()));
        const who = named.length === 1 ? named[0][0] : !named.length && /^(?:[«*—\s]*)(?:я |у меня |мне |моя )/iu.test(sentence) ? speaker : null;
        if (!who) continue;
        if(/чар|колд|порч|прокля/iu.test(lower)) {
            const statement=lower.trim().replace(/^[«*—\s]+|[.!»*\s]+$/gu,'');
            const subjects=[people[who]?.toLowerCase(),who===speaker?'я':''].filter(Boolean);
            for(const [code,action,phrases] of effects) {
                if(subjects.some(person=>phrases.some(phrase=>statement===person+' '+phrase))) events.push({who,type:'magic',action,code,quote:sentence});
            }
        }
        const temp = sentence.match(/(?:температур[ауы]|термометр|градусник)[^.!?\d]{0,32}?(3[0-9]|4[0-4])([.,]\d)?(?!\d)/iu);
        if (temp && !/(?:не|ниже|выше|до)\s*$/iu.test(temp[0].slice(0,temp[0].indexOf(temp[1])))) events.push({who,type:'status',field:'temperature',text:temp[1]+(temp[2] || '').replace('.',',')+' °C'});
        for (const [pattern,field,label] of [ [/успокоил(?:ась|ся)|мне спокойно/iu,'mental','Спокойствие'], [/тревожится|тревожусь|мне тревожно/iu,'mental','Тревога'], [/устал(?:а)?(?:[.!*,\s]|$)/iu,'physical','Усталость'], [/чувству(?:ю|ет) себя хорошо/iu,'physical','Хорошее самочувствие'] ]) {
            if (pattern.test(sentence) && !/(?:^|\s)не\s/iu.test(sentence)) {
                events.push({who,type:'status',field,text:label,quote:sentence});
                if(label==='Спокойствие' && /успокоил(?:ась|ся)/iu.test(sentence)) for(const code of ['anxiety','panic']) events.push({who,type:'status',field:'mental',code,action:'resolved',quote:sentence});
            }
        }
    }
    return events;
}
