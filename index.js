import { sourceBudget, sourceBatches } from './source-budget.js';
import { healthInstruction } from './prompt.js';
import { pageDraft, pageChanges } from './page-edit.js';
import { healthState, medicalStatus } from './health-state.js';
import { familyTraits, drawGenome, freshProfile, profileForNewChat, importProfile, normalize, ruleFrom, clone, clamp, replay, applyEvent, pregnancyAt, ageAt, summary, inheritedRisk, randomAt, GENETIC_TRAITS, FACTORS, ZONES } from './engine.js';
import { sources, requestJSON, validateCandidates } from './integration.js';
import { cardCandidates, generateTraits } from './core.js';
import { replySlot, restoreReplySlot, enableInfectionGuard, captureMessages, messageOptions, replayText, restoreRecord, saveBackup, storyKey } from './persistence.js';
import { primaryTabs } from './dashboard.js';
import { view, connectionOptions } from './views.js';

const KEY = 'quietHealthJournal', PROMPT = 'quiet_health_journal', CLOCK = 'quiet_health_clock';
const demo = !globalThis.SillyTavern && new URLSearchParams(location.search).has('demo');
let demoData = {}; try { if (demo) demoData = JSON.parse(localStorage.getItem('qh-demo-v2') || '{}'); } catch {}
function persistDemo() { localStorage.setItem('qh-demo-v2', JSON.stringify(demoData)); }
const demoCtx = { extensionSettings: demoData.settings ||= {}, chatMetadata: demoData.metadata ||= {}, chat: demoData.chat ||= [], chatId: 'demo', characterId: 0, name1: 'Ваша персона', characters: [{ name: 'Алекс', avatar: 'alex.png', data: { description: 'Алексу 28 лет. У него мигрень, особенно после недосыпа.', personality: 'Спокойный, любит ботанику.', character_book: { entries: [{ name: 'Аллергии Алекса', content: 'Алекс реагирует на пыльцу берёзы: слезятся глаза и появляется насморк.' }] } } }], getWorldInfoNames: () => ['Демонстрационный лорбук'], loadWorldInfo: async () => ({ entries: { 1: { comment: 'Заметки о персонаже', content: 'После недосыпа у Алекса иногда болит голова.' } } }), extensionPrompts: {}, setExtensionPrompt(key, value) { this.extensionPrompts[key] = { value }; }, saveSettingsDebounced: persistDemo, saveMetadataDebounced: persistDemo, saveChat: persistDemo };
const ctx = () => demo ? demoCtx : globalThis.SillyTavern?.getContext();
let scriptModule, settings, record, world, panel, launch, target = '', tab = 'overview', period = 7, zone = '', back = false, busy = false, notice = '', sourceList = [], chosenSources = new Set(), proposals = [], candidatesOwner = '', bookChoice = '', editor = null, saveTimer, activeStory = null;
const sheetNames={...primaryTabs,cycle:'Цикл',pregnancy:'Беременность',settings:'Настройки',scan:'Источники',illness:'Правила заболеваний'};
let sheetTrail=[],renderedEditor=null;
let lastReply = null, replacingReply = null;
let overview = {kind:'',id:'',metric:'temperature',point:null}, overviewOwner;
const uid = () => crypto.randomUUID();
function people() {
    const c = ctx(), group = c.groups?.find(g => String(g.id) === String(c.groupId));
    const chars = group ? (c.characters || []).filter(ch => group.members?.includes(ch.avatar)) : c.characters?.[c.characterId] ? [c.characters[c.characterId]] : [];
    return [...chars.map(ch => ({ key: `char:${ch.avatar || ch.name}`, name: ch.name, card: ch, avatarUrl: !demo && ch.avatar && ch.avatar !== "none" ? "/characters/"+encodeURIComponent(ch.avatar) : "" })), { key: `user:${scriptModule?.user_avatar || c.name1 || 'User'}`, name: c.name1 || 'Вы', user: true, avatarUrl: (scriptModule?.user_avatar || c.userAvatar || c.user_avatar) ? '/User Avatars/'+encodeURIComponent(scriptModule?.user_avatar || c.userAvatar || c.user_avatar) : '' }, ...(c.chatMetadata?.[KEY]?.customPeople || []).map(p => ({ ...p, custom: true }))];
}
const person = () => people().find(p => p.key === target);
const current = () => world?.profiles[target];
const names = () => Object.fromEntries(people().map(p => [p.key, p.name]));
function messages() { const participants=people(); const baseline = new Set(record?.baselineIds); return (ctx().chat || []).map((m, i) => ({ id: m.extra?.quietHealthId || `old-${i}`, speaker: participants.find(p => m.is_user ? p.user : !p.user && p.name === m.name)?.key, text: replayText(record, m), options:messageOptions(record,m), user: !!m.is_user, system: !!m.is_system, skip: baseline.has(m.extra?.quietHealthId) || !!m.is_system })); }
function saveChatLater() {
    clearTimeout(saveTimer); const c = ctx(), id = storyKey(c);
    saveTimer = setTimeout(() => { if (storyKey(ctx()) !== id || !id) return; Promise.resolve(c.saveChat?.()).catch(e => notify(`Не удалось сохранить чат: ${e.message}`)); }, 600);
}
function assignIds() {
    if (captureMessages(record, ctx().chat || [], uid)) saveChatLater();
}
function loadStory(allowEmpty = false) {
    const c = ctx(); if (!c?.chatMetadata) return false;
    if (c.streamingProcessor && !c.streamingProcessor.isFinished) return false;
    const key = storyKey(c);
    if (!key) return false;
    if (!allowEmpty && activeStory===key && record && Object.keys(record.messageArchive || {}).length && !c.chat?.length) return false;
    const restored = restoreRecord(c.chatMetadata, settings.chatBackups, key, KEY);
    if (c.chatMetadata[KEY] && !restored) { notify('Версия сохранённой истории пока не поддерживается.'); return false; }
    if (restored && activeStory !== key && Object.keys(restored.messageArchive || {}).length && !c.chat?.length && !allowEmpty) return false;
    if (activeStory === key && record && (!restored || restored.seed === record.seed)) c.chatMetadata[KEY] = record;
    else record = restored;
    activeStory = key;
    if (!record) record = c.chatMetadata[KEY] = { version: 2, seed: uid(), startDay: 0, base: {}, manual: [], baselineIds: [], options: { autoTime: true, autoEvents: true, ordinary: true, chronic: true, dangerous: false, fatal: false, intensity: 1 } };
    record.options ||= {};
    if (!record.autoHealth) {
        record.autoHealth = true;
        record.options.priorManualThrough = c.chat?.at(-1)?.extra?.quietHealthId;
        record.options.manualIllness = false;
    }
    enableInfectionGuard(record,c.chat || [],uid);
    if (replacingReply) restoreReplySlot(c, replacingReply);
    assignIds();
    lastReply = replySlot(c);
    if (!record.options.illnessSince && !record.options.legacyIllnessMessages) record.options.legacyIllnessMessages = messages().map(m => m.id);
    for (const p of people()) if (!Object.hasOwn(record.base, p.key)) {
        const legacy = settings.profiles?.[p.key] || (p.user && settings.profiles?.[`user:${c.name1}`]);
        record.base[p.key] = legacy ? profileForNewChat(legacy,0) : normalize(freshProfile());
        if (Array.isArray(settings.genomes[p.key])) record.base[p.key].genome = settings.genomes[p.key];
        if (demo && !legacy && !p.user) { record.base[p.key].sex = 'male'; record.base[p.key].gender = 'male'; record.base[p.key].age = '28'; record.base[p.key].conditions = 'Мигрень после недосыпа.'; record.base[p.key].allergies = 'Пыльца берёзы'; record.base[p.key].rules = [ruleFrom('migraine', 'demo-migraine')]; }
    }
    if (!people().some(p => p.key === target)) target = people()[0]?.key || '';
    for (const { key } of people()) {
        record.healthStarted ||= {};
        if (record.healthStarted[key]) continue;
        const anchor = c.chat?.at(-1)?.extra?.quietHealthId || 'start';
        record.manual.push({id: uid(), anchor, label: 'Автоматическое наблюдение', event:{type:'observe', who:key}});
        if (Array.isArray(settings.genomes[key])) record.manual.push({id:uid(),anchor,label:'Сохранённая наследственность',event:{type:'genetics',who:key,genome:settings.genomes[key]}});
        record.healthStarted[key] = true;
    }
    recalc();
    saveBackup(settings.chatBackups, activeStory, record);
    return true;
}
function recalc() {
    world = replay(record, messages(), {...record.options, names: names()});
    for (const [key, profile] of Object.entries(world.profiles)) {
        if (Object.hasOwn(settings.genomes, key)) profile.genome = settings.genomes[key];
    }
    syncPrompt();
}
function save() { if (!record || storyKey(ctx()) !== activeStory) return; saveBackup(settings.chatBackups,activeStory,record); ctx().saveSettingsDebounced?.(); ctx().saveMetadataDebounced?.(); saveChatLater(); }
function addOperation(event, label = 'Ручная правка', merge = '') {
    const anchor = ctx().chat?.at(-1)?.extra?.quietHealthId || 'start', last = record.manual.at(-1);
    if (merge && last?.merge === merge && last.anchor === anchor && !last.disabled && event.type === 'patch') {
        last.event = clone(event);
        applyEvent(world, event);
        syncPrompt();
        save();
        return;
    }
    record.manual.push({ id: uid(), anchor, event: clone(event), label, merge, disabled: false });
    recalc(); save();
}
function patch(value, label, merge = '') { addOperation({ type: 'patch', who: target, value }, label, merge); }
function syncPrompt() {
    if (!world) return;
    const visible = { ...world, profiles: Object.fromEntries(people().map(p => [p.key, world.profiles[p.key]]).filter(([, p]) => p)) };
    ctx().setExtensionPrompt?.(PROMPT, settings.enabled ? summary(visible, names(), settings.limit) : '', 1, 1, false, 0);
    const instruction=healthInstruction(visible,names(),record.options);
    ctx().setExtensionPrompt?.(CLOCK, instruction, 1, 0, false, 0);
}
function render() {
    if (!panel || !world) return;
    collectPageDraft();
    const sameEditor=editor && editor===renderedEditor && overviewOwner===activeStory+'|'+target;
    const draft=sameEditor && editor.kind!=='page' ? [...panel.querySelectorAll('.qh-editor input[id],.qh-editor textarea[id],.qh-editor select[id]')].map(field=>[field.id,field.value,field===document.activeElement]):[];
    const triggers=sameEditor && editor.kind==='rule'?new Set([...panel.querySelectorAll('[data-trigger]:checked')].map(el=>el.dataset.trigger)):null;
    const priorTreatment=overviewOwner===activeStory+'|'+target?panel.querySelector('.md-detail [data-treatment-note]'):null;
    const priorRule=priorTreatment?.closest('article')?.querySelector('[data-illness]')?.dataset.illness;
    const focused=editor?.kind==='page' && panel.contains(document.activeElement) && document.activeElement.dataset.pageField ? {key:document.activeElement.dataset.pageField,start:document.activeElement.selectionStart,end:document.activeElement.selectionEnd} : null;
    const nameScroll = panel.querySelector('.qh-name-tabs')?.scrollLeft || 0;
    const scroll = panel.querySelector('.qh-content')?.scrollTop || 0;
    const shellScroll = panel.querySelector('.qh-shell')?.scrollTop || 0;
    if (['cycle','pregnancy'].includes(tab) && current()?.gender==='male') tab='overview';
    if (tab === 'pregnancy' && !(current()?.pregnancy.active || current()?.pregnancy.enabled || current()?.cycle.enabled)) tab='dossier';
    const geneticsOpen = panel.querySelector('.qh-genetics')?.open;
    const blanksOpen = panel.querySelector('.qh-blank-fields')?.open;
    const moodsOpen=panel.querySelector('.qh-mood-details')?.open;
    const cycleOpen = panel.querySelector('.qh-cycle-strip')?.open;
    const injuryOpen = panel.querySelector('.qh-injury-form')?.open;
    if(overviewOwner!==activeStory+'|'+target) {
        if(overviewOwner) {
            editor=null;
            sheetTrail=[];
            if(!Object.hasOwn(primaryTabs,tab)) tab='overview';
        }
        overview={kind:'',id:'',metric:'temperature',point:null};
        overviewOwner=activeStory+'|'+target;
    }
    panel.dataset.page=tab;
    panel.dataset.theme = settings.theme; panel.dataset.density = settings.density;
    panel.style.setProperty('--qh-size', `${clamp(settings.fontSize, 13, 20, 14)}px`);
    if (/^#[a-f\d]{6}$/i.test(settings.accent || '')) panel.style.setProperty('--qh-accent', settings.accent); else panel.style.removeProperty('--qh-accent');
    panel.innerHTML = view({ p: current(), world, people: people(), overview, target, tab, primaryTab:sheetTrail[0]?.tab || tab, backLabel:sheetNames[sheetTrail.at(-1)?.tab], period, zone:zone || current()?.injuries.find(i=>!i.healed)?.zone || 'chest', back, notice, editor, ctx: ctx(), settings, record, sourceList, chosenSources, proposals, busy, bookChoice, names: names(), messages: tab === 'history' ? messages() : [] });
    renderedEditor=editor;
    if(triggers) for(const el of panel.querySelectorAll('[data-trigger]')) el.checked=triggers.has(el.dataset.trigger);
    if(priorTreatment && overview.kind==='rule' && overview.id===priorRule) {
        const field=panel.querySelector('.md-detail [data-treatment-note]');
        if(field) field.value=priorTreatment.value;
    }
    for(const [id,value,wasFocused] of draft) {
        const field=panel.querySelector('#'+CSS.escape(id));
        if(field){field.value=value;if(wasFocused)field.focus({preventScroll:true});}
    }
    panel.querySelector('.qh-name-tabs').scrollLeft=nameScroll;
    panel.querySelector('.qh-content').scrollTop = scroll;
    panel.querySelector('.qh-shell').scrollTop = shellScroll;
    if (geneticsOpen && panel.querySelector('.qh-genetics')) panel.querySelector('.qh-genetics').open = true;
    if (blanksOpen && panel.querySelector('.qh-blank-fields')) panel.querySelector('.qh-blank-fields').open = true;
    if(moodsOpen && panel.querySelector('.qh-mood-details')) panel.querySelector('.qh-mood-details').open=true;
    if (cycleOpen && panel.querySelector('.qh-cycle-strip')) panel.querySelector('.qh-cycle-strip').open = true;
    if(editor?.kind==='page') panel.querySelectorAll('[data-person],[data-tab],[data-md-open],[data-action=person-add],[data-action=genome],[data-action=sheet-back]').forEach(el=>el.disabled=true);
    panel.querySelectorAll('textarea').forEach(fitText);
    if (injuryOpen && panel.querySelector('.qh-injury-form')) panel.querySelector('.qh-injury-form').open = true;
    if(focused) {
        const field=[...panel.querySelectorAll('[data-page-field]')].find(el=>el.dataset.pageField===focused.key);
        field?.focus({preventScroll:true});
        if(field && focused.start!==null && focused.start!==undefined && ['textarea','text'].includes(field.type)) field.setSelectionRange(focused.start,focused.end);
    }
    if (busy) panel.querySelectorAll('[data-action="fill"],[data-action="ai-scan"],[data-action="ai-genetics"],[data-action="sources"],[data-action="scan-rp"]').forEach(el => el.disabled = true);
}
function collectPageDraft() {
    if(editor?.kind!=='page') return;
    panel?.querySelectorAll('[data-page-field]').forEach(el=>editor.values[el.dataset.pageField]=el.type==='checkbox'?el.checked:el.value);
}
function fitText(field) {
    if (!field.getClientRects().length) return;
    field.style.height = '0';
    const style = getComputedStyle(field);
    const border = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    field.style.height = `${field.scrollHeight + border}px`;
}
function notify(text) { notice = text; const el = panel?.querySelector('.qh-status'); if (el) el.textContent = text; }
async function fillProfile() {
    if (busy) return;
    const owner = target, story = record, subject = person(), meta = {};
    const card = subject?.card || {description:subject?.user ? ctx().powerUserSettings?.persona_description || ctx().extensionSettings?.persona_description : ''};
    busy = true; notify('Читаю карточку и лорбук…'); render();
    try {
        const list = await sources(ctx(), card, bookChoice ? [bookChoice] : []);
        if (!list.length) throw Error('В карточке и связанных источниках нет текста.');
        const items=[], batches=sourceBatches(list,settings.sourceLimit);
        for (const group of batches) {
            if (owner !== target || story !== record) return;
            const result = await requestJSON(ctx(), settings.connection, 'Извлеки только явно указанные факты о выбранном персонаже. Верни {"items":[{"field":"conditions|allergies|intolerances|family|notes","text":"один краткий факт по-русски","source":"точный id источника","rule":"migraine|asthma|allergy|dermatitis|panic или пусто"}]}. family только для прямо названных наследственных особенностей, склонностей и черт внешности. Для явно указанного носительства используй точные записи «Носительство варианта CFTR» или «Носительство варианта HBB» при соответствующем гене. Не выводи наследственность из одиночного диагноза. Пропускай отрицания и гипотезы. Дополнительно верни age числом и menstruates, canConceive как boolean только если прямо указаны. Не угадывай по имени или полу.', {character:subject.name,sources:group});
            items.push(...validateCandidates(result,group).filter(x=>group.some(src=>src.label===x.source)));
            if (Number.isInteger(result.age) && result.age >= 0 && result.age < 10000) meta.age = String(result.age);
            if (typeof result.menstruates === 'boolean') meta.cycle = result.menstruates;
            if (typeof result.canConceive === 'boolean') meta.pregnancy = result.canConceive;
            settings.requests = (settings.requests || 0) + 1;
        }
        if (owner !== target || story !== record) return;
        const p = current(), update = {}, rules = clone(p.rules);
        for (const item of items) {
            const lines = (update[item.field] ?? p[item.field]).split('\n').filter(Boolean);
            if (!lines.includes(item.text)) update[item.field] = [...lines,item.text].join('\n').slice(0,4000);
            if (item.rule && !rules.some(r=>r.kind === item.rule) && rules.length < 30) rules.push(ruleFrom(item.rule,uid()));
        }
        if (rules.length !== p.rules.length) update.rules = rules;
        if (meta.age && !p.age) Object.assign(update,{age:meta.age,ageDay:world.day});
        for (const k of ['cycle','pregnancy']) if (k in meta) update[k] = {...p[k],enabled:meta[k]};
        if (Object.keys(update).length) patch(update,'Заполнение из карточки и лорбука');
        notify(Object.keys(update).length ? 'Медицинские сведения сохранены.' : 'Новых медицинских сведений не найдено.');
    } finally {busy=false; render();}
}
async function ai(generated) {
    if (busy) return;
    const owner = target, story = record, selected = sourceList.filter((_, i) => chosenSources.has(i));
    if (!selected.length && !generated) throw new Error('Загрузите и выберите источники.');
    const size = selected.reduce((n, s) => n + s.text.length, 0);
    if (size > settings.sourceLimit) throw new Error(`Выбрано ${size} символов. Снимите часть источников или увеличьте бюджет.`);
    busy = true; notify('Запрос через выбранный профиль…'); render();
    try {
        const instruction = generated ? `Создай 2–4 мягкие игровые предрасположенности персонажа, совместимые с фактами. Не выдавай их за диагнозы или научный генетический расчёт. ${record.options.dangerous || record.options.fatal ? 'Тяжёлые варианты допускаются только в рамках разрешённых категорий.' : 'Исключи инсульт, смертельные и тяжёлые болезни.'}` : 'Извлеки явно указанные факты здоровья выбранного персонажа. Не приписывай ему сведения других лиц, отрицания или гипотезы. Если фактов нет, верни пустой список. Сохраняй ссылки на id источника.';
        const data = await requestJSON(ctx(), settings.connection, instruction + ' Формат {"items":[{"field":"conditions|allergies|intolerances|traits|notes","text":"русский текст","source":"id источника","rule":"migraine|asthma|allergy|cold|stomach|stroke|serious или пустая строка"}]}. rule — необязательное предложение игрового правила.', { character: person()?.name, profile: current(), sources: selected, allowDangerous: !!record.options.dangerous, allowFatal: !!record.options.fatal });
        settings.requests = (settings.requests || 0) + 1;
        if (target !== owner || record !== story) { notify('Досье изменилось во время запроса. Ответ не применён.'); return; }
        proposals = validateCandidates(data, selected, generated); candidatesOwner = owner;
        notify(proposals.length ? 'Результаты готовы. Проверьте и добавьте нужное.' : 'Подтверждённых сведений не найдено.'); save();
    } finally { busy = false; render(); }
}
async function scanRoleplay() {
    if (busy) return;
    const recentScene = () => messages().filter(m => m.text.trim() && !m.system).slice(-4);
    const scene = recentScene();
    if (!scene.length) throw new Error('В чате пока нет РП-текста.');
    const story = record;
    const owner = target;
    busy = true;
    notify('Проверяю последние сообщения…');
    render();
    try {
        const data = await requestJSON(ctx(), settings.connection,
            'Извлеки только явно полученные в данных сообщениях физические травмы. Не добавляй болезни. Пропусти угрозы, воспоминания, отрицания и повторы уже записанных травм. Используй ключи персонажей и зон из входных данных. Формат {"injuries":[{"who":"ключ персонажа","zone":"ключ зоны","severity":"mild|medium|severe","text":"краткая запись","quote":"точная цитата из сообщения"}]}.',
            { characters: names(), zones: ZONES, wounds: Object.fromEntries(Object.entries(world.profiles).map(([key, p]) => [key, p.injuries.map(({ zone, text }) => ({ zone, text }))])), scene: scene.map(m => ({ user: m.user, text: m.text.split('<!--QH:')[0].slice(-4000) })) });
        if (story !== record || owner !== target || JSON.stringify(scene) !== JSON.stringify(recentScene())) return;
        if (!Array.isArray(data?.injuries)) throw new Error('Профиль вернул ответ без списка повреждений.');
        const entries = data.injuries.slice(0, 20);
        const addedIds = new Set();
        const counts = new Map();
        let added = 0;
        for (const entry of entries) {
            if (!entry || !Object.hasOwn(names(), entry.who) || !Object.hasOwn(ZONES, entry.zone)) continue;
            const { who, zone, severity, text, quote } = entry;
            if (typeof text !== 'string' || !text.trim() || typeof quote !== 'string' || !quote.trim()) continue;
            const matches = scene.filter(m => m.text.split('<!--QH:')[0].slice(-4000).includes(quote));
            if (matches.length !== 1 || quote.length > 500) continue;
            const [message] = matches;
            const id = `scan:${message.id}:${zone}:${Math.floor(randomAt(quote) * 4294967296)}`;
            const wounds = world.profiles[who].injuries;
            if (wounds.length + (counts.get(who) || 0) >= 60 || addedIds.has(who + id) || wounds.some(i => i.id === id || (!i.healed && i.zone === zone && i.text.toLowerCase() === text.trim().toLowerCase()))) continue;
            record.manual.push({ id: uid(), anchor: message.id, label: 'Травма из РП-текста', event: { type: 'injury', id, who, zone, severity, text: text.trim().slice(0, 500), quote } });
            addedIds.add(who + id);
            counts.set(who, (counts.get(who) || 0) + 1);
            added++;
        }
        settings.requests = (settings.requests || 0) + 1;
        save();
        if (added) recalc();
        notify(added ? `Добавлено травм: ${added}` : 'Новых подтверждённых травм в последних сообщениях нет.');
    } finally {
        busy = false;
        render();
    }
}
function selectBodyZone(next,facing) {
    zone=next; back=facing;
    const entries=current().injuries.filter(i=>i.zone===zone);
    const active=entries.filter(i=>!i.healed);
    const selected=active.length===1?active[0]:entries.length===1?entries[0]:null;
    overview.kind=selected?'injury':'';
    overview.section='anatomy';
    overview.id=selected?.id || '';
    editor=null;
    render();
}
async function click(e) {
    const el = e.target.closest('button,[data-zone],[data-md-point]'); if (!el) return;
    try {
        if(editor?.kind==='page' && (el.dataset.tab || el.hasAttribute('data-md-open') || el.dataset.person || ['person-add','genome','sheet-back'].includes(el.dataset.action))) {notify('Сохраните правки или нажмите «Отмена».');return;}
        if(el.hasAttribute('data-md-more')) {
            const box=el.closest('.md-conditions'), expanded=box.classList.toggle('expanded');
            overview.expanded=expanded;
            el.setAttribute('aria-expanded',String(expanded));
            el.textContent=expanded?'Свернуть':'Показать все ›';
            return;
        }
        if (el.hasAttribute('data-md-open')) {
            const source=el.closest('.md-profile,.md-conditions,.md-anatomy,.md-timeline,.md-chart');
            if(!source) return;
            const section=source.className.split(' ')[0].replace('md-','');
            const kind=el.dataset.mdOpen;
            overview.section=kind==='chart'?'chart':section;
            overview.kind=kind;
            overview.id=el.dataset.id || '';
            if(kind==='chart' && ['temperature','pulse'].includes(overview.id)) overview.metric=overview.id;
            overview.point=null;
            editor=null;
            render();
            const opened=panel.querySelector('.md-detail');
            if(opened) {
                opened.scrollIntoView({block:'nearest'});
                opened.querySelector('button')?.focus({preventScroll:true});
            } else {
                const origin=panel.querySelector('.md-'+section+' [data-md-open]');
                origin?.focus({preventScroll:true});
            }
            return;
        }
        if(el.hasAttribute('data-md-point')) {overview.point=Number(el.dataset.mdPoint); render(); panel.querySelector('[data-md-point="'+overview.point+'"]')?.focus({preventScroll:true}); return;}
        if (el.dataset.period) { overview.point=null; period = Number(el.dataset.period); render(); return; }
        if(el.dataset.tab || el.dataset.action==='sheet-back') {
            const returning=el.dataset.action==='sheet-back';
            const prior=returning?sheetTrail.pop():null;
            const next=returning?(prior?.tab || 'overview'):el.dataset.tab;
            if(!Object.hasOwn(sheetNames,next)) return;
            if(!returning) {
                if(Object.hasOwn(primaryTabs,next)) sheetTrail=[];
                else if(next!==tab) sheetTrail.push({tab,scroll:panel.querySelector('.qh-content').scrollTop});
            }
            tab=next; editor=null; notice='';
            if(!returning && Object.hasOwn(primaryTabs,next)) overview.kind='';
            render();
            panel.querySelector('.qh-content').scrollTop=prior?.scroll || 0;
            return;
        }
        if (el.dataset.person) { tab = 'dossier'; target = el.dataset.person; zone = ''; back = false; sourceList = []; proposals = []; editor = null; notice = ''; render(); panel.querySelector('.qh-name-tabs [aria-selected=true]')?.scrollIntoView({block:'nearest',inline:'nearest'}); panel.querySelector('.qh-shell').scrollTop=0; return; }
        if (el.dataset.action === 'patient-switch') {
            const open=panel.classList.toggle('qh-switching');
            panel.querySelectorAll('[data-action=patient-switch]').forEach(button=>button.setAttribute('aria-expanded',String(open)));
            if(open) panel.querySelector('.qh-name-tabs [aria-selected=true]')?.focus();
            return;
        }
        panel.classList.remove('qh-switching');
        if(el.dataset.facing) {const rear=el.dataset.facing==='back'; selectBodyZone(rear?'back':'chest',rear);return;}
        if(el.dataset.zone) {selectBodyZone(el.dataset.zone,el.closest('figure')?.dataset.side==='back');return;}
        if (el.dataset.theme) { settings.theme = el.dataset.theme; settings.accent = ''; save(); render(); return; }
        if (el.dataset.connectionId !== undefined) {
            settings.connection = el.dataset.connectionId;
            save();
            render();
            panel.querySelector('.qh-connections summary')?.focus({ preventScroll: true });
            return;
        }
        const p = current(); if (!p) return;
        if (el.dataset.editField) {
            const field=el.dataset.editField;
            const statusLabels={temperature:'Температура',physical:'Самочувствие',mental:'Ментальное состояние'};
            const textLabels={conditions:'Болезни и особенности',allergies:'Аллергии',traits:'Предрасположенности','pregnancy.findings':'Наблюдения о плоде'};
            if (Object.hasOwn(statusLabels,field)) {
                const state=healthState(p,world.day);
                editor={kind:'status',field,label:statusLabels[field],value:field==='temperature'?parseFloat(state.temperature.replace(',','.')):state[field]};
            } else if (Object.hasOwn(textLabels,field)) {
                const [top,child]=field.split('.');
                editor={kind:'text',field,label:textLabels[field],value:child?p[top][child]:p[top]};
            }
            render();
            panel.querySelector('.qh-editor')?.scrollIntoView({block:'nearest'});
            panel.querySelector('.qh-editor input,.qh-editor select,.qh-editor textarea')?.focus({preventScroll:true});
            return;
        }
        if (el.dataset.heal) { const injury = p.injuries.find(i => i.id === el.dataset.heal); addOperation({ type: 'injuryEdit', who: target, injury: injury.id, healed: !injury.healed }, 'Изменено заживление'); }
        if (el.dataset.removeInjury) addOperation({ type: 'injuryEdit', who: target, injury: el.dataset.removeInjury, remove: true }, 'Удалено повреждение');
        if (el.dataset.editInjury) editor = { kind: 'injury', value: clone(p.injuries.find(i => i.id === el.dataset.editInjury)) };
        if (el.dataset.ruleEdit) editor = { kind: 'rule', value: clone(p.rules.find(r => r.id === el.dataset.ruleEdit)) };
        if (el.dataset.ruleDelete) patch({ rules: p.rules.filter(r => r.id !== el.dataset.ruleDelete) }, 'Удалено правило');
        if (el.dataset.ruleToggle) { const rules = clone(p.rules), r = rules.find(r => r.id === el.dataset.ruleToggle); r.active = !r.active; if (r.active) { r.onset = world.day; r.until = r.duration === null ? null : world.day + r.duration; } else { r.recovered = world.day; r.hazard = 0; r.episode++; } patch({ rules }, `Ручной эпизод: ${r.name}`); }
        if (el.dataset.illness) {
            const r = p.rules.find(rule => rule.id === el.dataset.illness);
            const action = el.dataset.illnessAction;
            if (action === 'roll' && record.options[r.category] === false) throw new Error('Включите эту категорию бросков в настройках.');
            const treatment = action === 'treat' ? el.closest('article')?.querySelector('[data-treatment-note]')?.value.trim() : undefined;
            addOperation({ type: 'illness', who: target, rule: r.id, action, treatment, ...(action === 'roll' && { inheritedRisk: inheritedRisk(p.genome, r.kind) }) },  `${r.name} · ${el.textContent}`);
        }
        if (el.dataset.removeFact) {
            const field=el.dataset.removeFact;
            if (['conditions','allergies'].includes(field)) {
                const lines=p[field].split('\n').filter(Boolean);
                lines.splice(Number(el.dataset.factIndex),1);
                patch({[field]:lines.join('\n')},'Удалена запись');
            }
        }
        if (el.dataset.factor) addOperation({ type: 'factor', who: target, factor: el.dataset.factor, days: clamp(panel.querySelector('#qh-factor-days').value, .05, 30, 1) }, FACTORS[el.dataset.factor]);
        if (el.dataset.op) { const op = record.manual.find(o => o.id === el.dataset.op); op.disabled = !op.disabled; editor=null; recalc(); save(); }
        if (el.dataset.ignoreMessage) { record.ignoredMessages ||= []; const id = el.dataset.ignoreMessage; record.ignoredMessages = record.ignoredMessages.includes(id) ? record.ignoredMessages.filter(v => v !== id) : [...record.ignoredMessages, id]; recalc(); save(); }
        if (el.dataset.dismiss !== undefined) proposals.splice(Number(el.dataset.dismiss), 1);
        if (el.dataset.accept !== undefined) { if (candidatesOwner !== target) throw new Error('Результат относится к другому досье.'); const item = proposals[Number(el.dataset.accept)]; patch({ [item.field]: `${p[item.field]}\n${item.text}`.trim().slice(0, 4000) }, 'Добавлено из скана / генерации'); proposals.splice(Number(el.dataset.accept), 1); }
        if (el.dataset.acceptRule !== undefined) { const item = proposals[Number(el.dataset.acceptRule)]; if (p.rules.length >= 30) throw new Error('Лимит 30 правил.'); editor = { kind: 'rule', value: ruleFrom(item.rule, uid()), isNew: true }; }
        switch (el.dataset.action) {
            case 'measure':
                overview.kind='';
                editor = {kind:'measure'};
                break;
            case 'measure-save': {
                const temp = panel.querySelector('#qh-temperature'), pulse = panel.querySelector('#qh-pulse');
                const extra = {};
                for (const field of panel.querySelectorAll('.qh-editor input')) {
                    if (!field.reportValidity()) return;
                    const key = field.id.slice(3);
                    if (field.value && ['pressure','respiration','saturation'].includes(key)) extra[key] = field.type === 'number' ? field.valueAsNumber : field.value;
                }
                addOperation({type:'measurement', who:target, temperature:temp.valueAsNumber, pulse:pulse.value ? pulse.valueAsNumber : null,...extra}, 'Замер показателей');
                editor = null;
                break;
            }
            case 'scan-rp': await scanRoleplay(); return;
            case 'fill': await fillProfile(); return;
            case 'genome': {
                if (p.genome !== null) break;
                const custom = [...familyTraits(p), ...(panel.querySelector('#qh-genetic-traits')?.value || '').split('\n').map(line => line.trim()).filter(Boolean).slice(0, 12).map(line => `custom:${line.slice(0, 100)}`)];
                const first = panel.querySelector('#qh-parent-first')?.value || '';
                const second = panel.querySelector('#qh-parent-second')?.value || '';
                if ((first || second) && (!first || !second || first === second)) throw new Error('Выберите двух разных родителей.');
                const parents = [first, second].filter(Boolean).map(key => familyTraits(world.profiles[key]));
                if (parents.length && panel.querySelector('#qh-genetic-traits')?.value.trim()) throw new Error('Для наследования используются черты родителей. Очистите поле своих черт или снимите выбор родителей.');
                if (parents.some(genome => !Array.isArray(genome))) throw new Error('Сначала создайте игровые профили обоих родителей.');
                const seed = uid();
                settings.genomes[target] = drawGenome(seed, parents, custom);
                addOperation({type:'genetics',who:target,genome:settings.genomes[target]}, 'Генетический профиль');
                notify('Генетический профиль сохранён.');
                recalc(); save(); break;
            }
            case 'person-add': editor = { kind: 'person', name: '', age: '' }; break;
            case 'person-edit': editor = { kind: 'person', name: person().name, age: ageAt(p, world.day), key: target }; break;
            case 'person-remove': if (person()?.custom && confirm('Убрать вкладку этой RP-персоны? Записи сохранятся в истории, но не будут передаваться в чат.')) { record.customPeople = record.customPeople.filter(x => x.key !== target); target = people()[0].key; editor = null; recalc(); save(); } break;
            case 'close': panel.hidden = true; launch.focus(); return;
            case 'flip': back = !back; break;
            case 'injury': { const text = panel.querySelector('#qh-injury').value.trim(); if (!text) throw new Error('Опишите повреждение.'); if (p.injuries.length >= 60) throw new Error('Лимит 60 повреждений.'); addOperation({ type: 'injury', who: target, id: uid(), zone: panel.querySelector('#qh-zone').value, text, severity: panel.querySelector('#qh-severity').value }, 'Добавлено повреждение'); break; }
            case 'rule-add': { if (p.rules.length >= 30) throw new Error('Лимит 30 правил.'); const kind = panel.querySelector('#qh-rule-kind').value; editor = { kind: 'rule', value: kind === 'custom' ? { ...ruleFrom('migraine', uid()), kind: 'custom', category: 'ordinary', duration: 7, name: '', symptom: '', triggers: [], rate: .01 } : ruleFrom(kind, uid()), isNew: true }; break; }
            case 'editor-cancel': editor = null; break;
            case 'edit-notes': editor={kind:'text',field:'notes',label:'Заметки',value:p.notes}; break;
            case 'page-edit': editor={...pageDraft(p,world.day,tab),owner:target,story:activeStory}; break;
            case 'editor-save': saveEditor(); break;
            case 'advance': { const days = clamp(panel.querySelector('[data-draft="advance"]').value, .01, 3650, 1); addOperation({ type: 'time', day: world.day + days }, `Прошло ${days} дней`); break; }
            case 'undo': { const last = record.manual.findLast(o => !o.disabled); if (last) { last.disabled = true; recalc(); save(); } break; }
            case 'pregnancy-manual': { if (!(ageAt(p, world.day) >= 18)) throw new Error('Укажите взрослый возраст персонажа.'); const g = pregnancyAt(p, world.day); editor = { kind: 'pregnancy', weeks: g?.conceptionWeek ?? 0, days: g?.conceptionRemainder || 0 }; break; }
            case 'pregnancy-end': if (confirm('Убрать беременность из текущего состояния? Запись можно отменить в журнале.')) patch({ lastChildGenome:p.pregnancy.childGenome, pregnancy: { ...p.pregnancy, active: false, pending:null, known: false, findings: '', parent: '', childGenome: null } }, 'Завершена беременность вручную'); break;
            case 'exposure': if (!p.cycle.enabled || !p.pregnancy.enabled || !(ageAt(p, world.day) >= 18)) throw new Error('Включите цикл и игровой шанс; укажите взрослый возраст.'); else if (confirm('Учесть завершённый эпизод с попаданием спермы и возможностью зачатия? Один эпизод добавляйте только один раз.')) addOperation({ type: 'exposure', who: target, id: uid(), unprotected: true, conceptionPossible: true, completed:true, semenExposure:true }, 'Репродуктивный эпизод'); break;
            case 'template': { settings.profiles[target]=profileForNewChat(p,world.day); save(); notify('Постоянная база сохранена для новых чатов.'); break; }
            case 'sources': { const owner = target, story = record; busy = true; render(); try { const list = await sources(ctx(), person()?.card, bookChoice ? [bookChoice] : []); if (owner === target && story === record) { sourceList = list; chosenSources = new Set(list.map((_, i) => i)); proposals = []; candidatesOwner = owner; notify(`Источников: ${list.length}. Исключите записи о других персонажах.`); } } finally { busy = false; } break; }
            case 'ai-scan': await ai(false); return;
            case 'ai-genetics': await ai(true); return;
            case 'local-scan': proposals = sourceList.filter((_, i) => chosenSources.has(i)).flatMap(s => cardCandidates({ description: s.text }).map(text => ({ text, field: 'notes', source: s.label }))); candidatesOwner = target; notify(`Найдено ${proposals.length} фрагментов. Локальный поиск не понимает отрицания.`); break;
            case 'local-genetics': proposals = generateTraits().split('\n').map(text => ({ text, field: 'traits', source: 'Случайная мягкая черта · вымысел' })); candidatesOwner = target; break;
            case 'reset-look': settings.theme = 'paper'; settings.accent = ''; settings.fontSize = 14; settings.density = 'compact'; settings.position = null; positionLaunch(); save(); break;
            case 'export': { const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 2, name: person()?.name, day: world.day, profile: p }, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'health-profile.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); break; }
            case 'import': panel.querySelector('#qh-file').click(); return;
        }
        render();
        if (editor) panel.querySelector('.qh-editor')?.scrollIntoView({block:'nearest'});
        if(el.dataset.action==='edit-notes') panel.querySelector('#qh-edit-text')?.focus({preventScroll:true});
    } catch (error) { busy = false; notify(error.message); render(); }
}
function saveEditor() {
    const p = current(), value = id => panel.querySelector(id).value;
    if(editor.kind==='page') {
        collectPageDraft();
        if(editor.owner!==target || editor.story!==activeStory) throw Error('Открыта другая карта. Правки не применены.');
        const events=pageChanges(editor,p,world.day,target);
        for(const event of events) {
            if(event.type==='patch' && event.value.pregnancy && editor.values.parent!==editor.baseline.parent) {
                const pregnancy=event.value.pregnancy, other=world.profiles[pregnancy.parent];
                if(pregnancy.parent && (!other || pregnancy.parent===target)) throw Error('Выберите другого родителя из этой истории.');
                pregnancy.childGenome=pregnancy.active && other ? drawGenome([record.seed,target,pregnancy.atDay,pregnancy.gestationDays,pregnancy.parent].join(':'),[familyTraits(p),familyTraits(other)]) : null;
            }
        }
        const anchor=ctx().chat?.at(-1)?.extra?.quietHealthId || 'start';
        for(const event of events) { if(event.type==='injury') event.id=uid(); record.manual.push({id:uid(),anchor,event,label:'Ручная правка страницы',disabled:false}); }
        editor=null;
        if(events.length) {recalc();save();}
        notify(events.length?'Правки страницы сохранены.':'Изменений нет.');
        return;
    }
    if (editor.kind === 'status') {
        const text=medicalStatus(editor.field,value('#qh-status-value'));
        if (!text) throw Error('Укажите допустимое медицинское значение.');
        addOperation({type:'status',who:target,field:editor.field,text},'Исправлено · '+editor.label);
        editor=null; return;
    }
    if (editor.kind === 'text') {
        const [top,child]=editor.field.split('.');
        const text=value('#qh-edit-text').trim().slice(0,child?2000:4000);
        patch(child?{[top]:{...p[top],[child]:text}}:{[top]:text},'Исправлено · '+editor.label);
        editor=null; return;
    }
    if (editor.kind === 'person') {
        const name = value('#qh-new-name').trim().slice(0, 80), age = value('#qh-new-age');
        if (!name) throw new Error('Укажите имя.');
        record.customPeople ||= [];
        if (editor.key) { record.customPeople.find(x => x.key === editor.key).name = name; patch({ age, ageDay: world.day }, 'Изменена RP-персона'); }
        else { if (record.customPeople.length >= 30) throw new Error('Можно добавить до 30 RP-персон.'); const key = `rp:${uid()}`; const parent = panel.querySelector('#qh-birth-profile')?.value;
            const inherited = world.profiles[parent]?.pregnancy.childGenome ?? world.profiles[parent]?.lastChildGenome;
            if (Array.isArray(inherited)) settings.genomes[key] = clone(inherited);
            record.customPeople.push({ key, name }); record.base[key] = normalize({ age, ageDay: world.day }); target = key; tab = 'dossier'; loadStory(); save(); }
        editor = null; return;
    }
    if (editor.kind === 'pregnancy') { const days = clamp(value('#qh-weeks'), 0, 49) * 7 + clamp(value('#qh-extra-days'), 0, 6) + (value('#qh-term-basis') === 'conception' ? 14 : 0); patch({ pregnancy: { ...p.pregnancy, active: true, pending:null, gestationDays: days, atDay: world.day } }, 'Беременность указана вручную'); }
    else {
        const r = clone(editor.value), duration = value('#qe-duration'); r.duration = duration === '' ? null : clamp(duration, .05, 3650, 7);
        if (editor.kind === 'injury') { r.text = value('#qe-name').slice(0, 500); r.zone = value('#qe-zone'); if (!r.text.trim()) throw new Error('Опишите повреждение.'); addOperation({ type: 'injuryEdit', who: target, injury: r.id, zone: r.zone, text: r.text, duration: r.duration }, 'Исправлено повреждение'); }
        else { r.complication = value('#qe-complication').trim().slice(0, 120); r.complicationChance = clamp(value('#qe-complication-chance'), 0, 100, 0); r.name = value('#qe-name').trim().slice(0, 120); if (!r.name) throw new Error('Введите название заболевания.'); r.symptom = value('#qe-symptom').slice(0, 500); r.category = value('#qe-category'); r.rate = clamp(value('#qe-rate'), 0, 1, .01); r.triggers = [...panel.querySelectorAll('[data-trigger]:checked')].map(el => el.dataset.trigger); if (r.active && r.duration !== editor.value.duration) r.until = r.duration === null ? null : r.onset + r.duration; patch({ rules: editor.isNew ? [...p.rules, r] : p.rules.map(i => i.id === r.id ? r : i) }, 'Настроено правило заболевания'); }
    }
    editor = null;
}
function editField(el) {
    if(el.readOnly || el.disabled) return;
    const path = el.dataset.field, p = current(); if (!path || !p) return;
    const value = el.type === 'checkbox' ? el.checked : el.type === 'number' && el.value !== '' ? Number(el.value) - (path === 'cycle.startDay' ? 1 : 0) : el.value;
    const [top, child] = path.split('.'), partial = child ? { [top]: { ...p[top], [child]: value } } : { [top]: value };
    if (el.tagName === 'TEXTAREA' && (child ? p[top][child] : p[top]) === value) return;
    if (top === 'age') partial.ageDay = world.day;
    patch(partial, `Правка: ${path}`, `field:${target}:${path}`);
}
async function change(e) {
    if(e.target.matches('[data-md-zone]')) {selectBodyZone(e.target.value,['back','buttocks'].includes(e.target.value)); panel.querySelector('[data-md-zone]')?.focus({preventScroll:true}); return;}
    if(e.target.matches('[data-md-metric]')) {overview.metric=e.target.value; overview.point=null; render(); panel.querySelector('[data-md-metric]')?.focus({preventScroll:true}); return;}
    const el = e.target;
    try {
        if (el.id === 'qh-other-parent') {
            const p = current(), other = world.profiles[el.value];
            if (el.value && other && el.value !== target && p.pregnancy.active) {
                const seed = [record.seed,target,p.pregnancy.atDay,p.pregnancy.gestationDays,el.value].join(':');
                patch({pregnancy:{...p.pregnancy, parent:el.value, childGenome:drawGenome(seed,[familyTraits(p),familyTraits(other)])}}, 'Наследственность ребёнка');
            }
        } else if (el.id === 'qh-person') { tab = 'dossier'; target = el.value; sourceList = []; proposals = []; editor = null; notice = ''; }
        else if (el.id === 'qh-zone') { zone = el.value; return; }
        else if (el.id === 'qh-book') { bookChoice = el.value; return; }
        else if (el.dataset.source !== undefined) { const i = Number(el.dataset.source); if (el.checked) chosenSources.add(i); else chosenSources.delete(i); return; }
        else if (el.dataset.proposalField !== undefined) { proposals[Number(el.dataset.proposalField)].field = el.value; return; }
        else if (el.dataset.field) { editField(el); if (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && el.type !== 'checkbox')) { notify('Сохранено'); return; } }
        else if (el.dataset.setting) { if(el.dataset.setting==='sourceLimit') sourceBudget(el.value); settings[el.dataset.setting] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value; settings.limit = clamp(settings.limit, 300, 6000, 1400); settings.sourceLimit = sourceBudget(settings.sourceLimit); save(); syncPrompt(); }
        else if (el.dataset.option) { record.options[el.dataset.option] = el.type === 'checkbox' ? el.checked : clamp(el.value, .1, 3, 1); recalc(); save(); }
        else if (el.id === 'qh-file') {
            const file = el.files[0], owner = target, story = record; if (!file) return;
            if (file.size > 8*1024*1024) throw new Error('Лимит файла 8 МиБ.');
            const data = JSON.parse(await file.text()); if (![1, 2].includes(data.version) || !data.profile || typeof data.profile!=='object' || Array.isArray(data.profile)) throw new Error('Нужен экспорт досье версии 1 или 2.');
            if (owner !== target || story !== record) throw new Error('Досье изменилось во время чтения файла.');
            if (!confirm(`Заменить состояние «${person()?.name}»? Отменить можно в журнале.`)) return;
            patch(importProfile(data.profile,data.day ?? 0,world.day),'Импортировано досье'); notify('Импортировано.');
        } else return;
        render();
    } catch (error) { notify(error.message); }
}
function positionLaunch() {
    const pos = settings.position || { x: innerWidth - 72, y: innerHeight - 88 };
    launch.style.left = `${clamp(pos.x, 8, Math.max(8, innerWidth - 56))}px`; launch.style.top = `${clamp(pos.y, 8, Math.max(8, innerHeight - 56))}px`;
}
function fitViewport() {
    if (!panel) return;
    // Safari pans its visual viewport while editing. Do not chase that pan
    // with the fixed panel: doing so moves the focused field again.
    const editing = panel.contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox]):not([type=button]),textarea');
    if (editing) return;
    const viewport = window.visualViewport;
    const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
    const x = viewport?.offsetLeft || 0, y = viewport?.offsetTop || 0;
    const mobile = width <= 760 || height <= 500;
    panel.classList.toggle('qh-small-viewport', mobile);
    if (mobile) {
        // Explicit dimensions avoid inherited theme transforms and mobile vh/keyboard clipping.
        Object.assign(panel.style, { left: `${x + 8}px`, top: `${y + 5}px`, width: `${Math.max(0, width - 16)}px`, height: `${Math.max(0, height - 10)}px`, right: 'auto', bottom: 'auto', transform: 'none' });
    } else {
        for (const key of ['left', 'top', 'width', 'height', 'right', 'bottom', 'transform']) panel.style.removeProperty(key);
    }
}
function setupDrag() {
    let start, moved = false;
    launch.addEventListener('pointerdown', e => { if (e.button !== 0) return; const r = launch.getBoundingClientRect(); start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top }; moved = false; launch.setPointerCapture(e.pointerId); });
    launch.addEventListener('pointermove', e => { if (!start) return; const dx = e.clientX - start.x, dy = e.clientY - start.y; if (Math.hypot(dx, dy) > 6) moved = true; if (moved) { settings.position = { x: start.left + dx, y: start.top + dy }; positionLaunch(); } });
    launch.addEventListener('pointerup', () => { if (moved) save(); start = null; });
    launch.addEventListener('pointercancel', () => { start = null; moved = true; });
    launch.addEventListener('click', () => { if (moved) { moved = false; return; } if (!panel.hidden) { panel.hidden = true; launch.setAttribute('aria-expanded', 'false'); launch.focus(); return; } if (!loadStory()) { notify('Откройте чат персонажа.'); return; } panel.hidden = false; fitViewport(); render(); launch.setAttribute('aria-expanded', 'true'); panel.querySelector('.qh-close').focus({ preventScroll: true }); });
    launch.addEventListener('keydown', e => { if (e.altKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); const r = launch.getBoundingClientRect(); settings.position = { x: r.left + (e.key === 'ArrowRight' ? 20 : e.key === 'ArrowLeft' ? -20 : 0), y: r.top + (e.key === 'ArrowDown' ? 20 : e.key === 'ArrowUp' ? -20 : 0) }; positionLaunch(); save(); } });
    addEventListener('resize', () => { positionLaunch(); fitViewport(); });
    window.visualViewport?.addEventListener('resize', fitViewport);
    window.visualViewport?.addEventListener('scroll', fitViewport);
}
async function init() {
    if (!ctx()?.extensionSettings || document.getElementById('qh-panel')) return;
    if (!demo) { try { scriptModule = await import('../../../../script.js'); } catch { /* Fallback to persona name on older versions. */ } }
    settings = ctx().extensionSettings[KEY] ||= {};
    for (const [k, v] of Object.entries({ profiles: {}, genomes: {}, chatBackups: {}, theme: 'paper', accent: '', fontSize: 14, density: 'compact', connection: '', enabled: true, limit: 1400, sourceLimit: 12000, position: null })) if (settings[k] === undefined) settings[k] = v;
    try {settings.sourceLimit=sourceBudget(settings.sourceLimit);} catch {settings.sourceLimit=12000;}
    if (settings.theme === 'rose') { settings.theme='paper'; settings.accent=''; }
    settings.roseRevision = true;
    loadStory();
    panel = document.createElement('section'); panel.id = 'qh-panel'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Досье здоровья'); document.body.append(panel);
    panel.addEventListener('error', event => {
        if (event.target.matches?.('.qh-avatar-frame img')) event.target.remove();
    }, true);
    panel.addEventListener('click', click); panel.addEventListener('change', change);
    panel.addEventListener('focusout', () => setTimeout(fitViewport, 180));
    panel.addEventListener('toggle', e => {
        if (!e.target.open) return;
        if (e.target.matches('.qh-connections')) {
            e.target.querySelector('div').innerHTML = connectionOptions(ctx(), settings.connection);
        }
        e.target.querySelectorAll('textarea').forEach(fitText);
    }, true);
    addEventListener('resize', () => panel.querySelectorAll('textarea').forEach(fitText));
    panel.addEventListener('input', e => { if (e.target.tagName === 'TEXTAREA') fitText(e.target); if (e.target.dataset.proposal !== undefined) proposals[Number(e.target.dataset.proposal)].text = e.target.value; if (e.target.dataset.field && e.target.tagName === 'TEXTAREA') editField(e.target); });
    panel.addEventListener('keydown', e => {
        if(e.target.hasAttribute('data-md-point') && ['Enter',' '].includes(e.key)){e.preventDefault();click(e);return;}
        if (e.target.dataset.person && ['ArrowLeft','ArrowRight'].includes(e.key)) {
            e.preventDefault();
            const tabs=[...panel.querySelectorAll('[data-person]')];
            const next=tabs[(tabs.indexOf(e.target)+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length];
            next.click();
            panel.querySelector('.qh-name-tabs [aria-selected=true]')?.focus({preventScroll:true});
            return;
        }
        if (e.key === 'Escape') { panel.hidden = true; launch.focus(); } if (e.target.dataset.zone && ['Enter', ' '].includes(e.key)) { e.preventDefault(); selectBodyZone(e.target.dataset.zone,e.target.closest('figure')?.dataset.side==='back'); panel.querySelector(`figure[data-side="${back?'back':'front'}"] [data-zone="${zone}"]`)?.focus(); } });
    launch = document.createElement('button'); launch.id = 'qh-launch'; launch.title = 'Досье здоровья · перемещение мышью, пальцем или Alt + стрелки'; launch.setAttribute('aria-label', 'Открыть досье здоровья'); launch.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 33C15 29 5 22 5 14C5 5 16 4 20 11C24 4 35 5 35 14C35 22 25 29 20 33Z" fill="currentColor"/><g transform="rotate(-35 20 20)"><rect x="9" y="15" width="23" height="10" rx="3" fill="#f3ead7" stroke="#43554a"/><path d="M17 16v8m7-8v8" stroke="#788576"/><circle cx="13" cy="20" r="1" fill="#788576"/><circle cx="28" cy="20" r="1" fill="#788576"/></g></svg>'; document.body.append(launch); positionLaunch(); setupDrag();
    const c = ctx(), events = c.eventTypes || c.event_types || {};
    for (const name of ['CHAT_CHANGED', 'CHARACTER_EDITED', 'USER_NAME_CHANGED', 'PERSONA_CHANGED']) if (events[name]) c.eventSource?.on(events[name], () => { sourceList = []; proposals = []; editor = null; notice = ''; if (loadStory() && !panel.hidden) render(); });
    for (const name of ['MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED', 'MESSAGE_SENT', 'USER_MESSAGE_RENDERED', 'MESSAGE_EDITED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED']) if (events[name]) c.eventSource?.on(events[name], () => { if (loadStory(name === 'MESSAGE_DELETED')) { save(); if (!panel.hidden) render(); } });
    if (events.GENERATION_STARTED) c.eventSource?.on(events.GENERATION_STARTED, (type, _options, dryRun) => {
        if (!dryRun) replacingReply = type === 'regenerate' || type === 'swipe' ? lastReply : null;
    });
    if (events.GENERATION_ENDED) c.eventSource?.on(events.GENERATION_ENDED, () => {
        // Some hosts render the final token before marking the stream finished.
        const key = storyKey(ctx());
        setTimeout(() => {
            if (storyKey(ctx()) !== key) return;
            if (loadStory()) { save(); if (!panel.hidden) render(); }
            replacingReply = null;
        }, 0);
    });
    if (events.GENERATION_AFTER_COMMANDS) c.eventSource?.on(events.GENERATION_AFTER_COMMANDS, () => loadStory());
    fitViewport(); save(); if (demo && world) { panel.hidden = false; render(); }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
