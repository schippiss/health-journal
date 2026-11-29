export const PHYSICAL_STATES = {
    well: 'Хорошее самочувствие', fatigue: 'Усталость', weakness: 'Слабость',
    nausea: 'Тошнота', headache: 'Головная боль', dizziness: 'Головокружение',
    pain: 'Боль', fever: 'Жар', chills: 'Озноб', breathless: 'Одышка',
    cramps: 'Спазмы', itching: 'Зуд', insomnia: 'Бессонница',
};
export const MENTAL_STATES = {
    calm: 'Спокойствие', anxiety: 'Тревога', distress: 'Сильный стресс',
    panic: 'Паника', low: 'Подавленность', irritability: 'Раздражительность',
    exhaustion: 'Эмоциональное истощение',
};
export function medicalStatus(field, value) {
    const text = String(value || '').trim();
    if (field === 'temperature') {
        const match = text.match(/^(?:температура\s*)?(\d{2}(?:[.,]\d)?)\s*(?:°?\s*[сc]|градус(?:а|ов)?)?$/iu);
        const number = match && Number(match[1].replace(',','.'));
        return number >= 30 && number <= 44 ? number.toFixed(1).replace('.',',')+' °C' : '';
    }
    const states = field === 'physical' ? PHYSICAL_STATES : field === 'mental' ? MENTAL_STATES : {};
    const key = Object.keys(states).find(k => k === text || states[k].toLocaleLowerCase() === text.toLocaleLowerCase());
    return key ? states[key] : '';
}
export function healthState(p, day) {
    const active = p.rules.filter(r => r.active);
    const wounds = p.injuries.filter(i=>!i.healed);
    const current = field => {
        const observation = p.observations[field];
        return observation && day-observation.day < 1 ? medicalStatus(field,observation.text) : '';
    };
    const physical = [];
    for (const rule of active) {
        const symptom = {cold:'Слабость',stomach:'Тошнота',migraine:'Головная боль',tension:'Головная боль',asthma:'Одышка',allergy:'Зуд',dermatitis:'Зуд',insomnia:'Усталость'}[rule.kind];
        if (symptom) physical.push(symptom);
    }
    if (wounds.length) physical.push('Боль');
    if (p.factors.sleepLoss>day) physical.push('Недосып');
    if (p.factors.exertion>day) physical.push('Усталость');
    if (current('physical') && current('physical') !== 'Хорошее самочувствие') physical.push(current('physical'));
    const symptoms=[...new Set(physical)];
    const mental = current('mental') || (active.some(r=>r.kind==='panic')?'Паника':p.factors.stress>day?'Сильный стресс':'Спокойствие');
    let temperature = 36.6;
    const cycleDay=((day-p.cycle.startDay)%p.cycle.length+p.cycle.length)%p.cycle.length;
    if (p.pregnancy.active || p.cycle.enabled && cycleDay>p.cycle.length-14) temperature+=.2;
    const fever = active.find(r=>r.kind==='cold' || r.kind==='stomach');
    if (fever) {
        const duration=Math.max(.1,(fever.until ?? day+1)-fever.onset);
        const progress=Math.min(1,Math.max(0,(day-fever.onset)/duration));
        temperature=36.8+1.5*Math.sin(Math.PI*(.15+.85*progress));
    }
    if (symptoms.includes('Жар')) temperature=Math.max(temperature,38);
    const measured=current('temperature');
    return {
        temperature: measured || temperature.toFixed(1).replace('.',',')+' °C',
        temperatureSource: measured ? 'из РП' : 'модель состояния',
        physical: symptoms[0] || 'Хорошее самочувствие', mental, symptoms,
        severity: wounds.some(i=>i.severity==='severe') || active.some(r=>['dangerous','fatal'].includes(r.category)) ? 'severe' : symptoms.length ? 'affected' : 'well',
    };
}
