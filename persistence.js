import { hash } from './engine.js';
const copy = value => JSON.parse(JSON.stringify(value));
const narrative = text => String(text || '').replace(/<!--QH:[\s\S]*?-->/g, '').trim();
const signature = text => text.length+':'+hash(text)+':'+hash('health:'+text);
export function storyKey(ctx) {
    const group = ctx.groups?.find(g => String(g.id) === String(ctx.groupId));
    const character = ctx.characters?.[ctx.characterId];
    const id = ctx.chatId ?? group?.chat_id ?? character?.chat;
    if (id === undefined || id === null || id === '') return null;
    return JSON.stringify([group ? 'group' : 'character', group?.id ?? character?.avatar ?? ctx.characterId, id]);
}
export function usableRecord(value) {
    return value?.version === 2 && value.base && typeof value.base === 'object' && Array.isArray(value.manual) && value.seed;
}
export function restoreRecord(metadata, backups, key, field) {
    if (!key) return null;
    const stored = metadata[field];
    if (usableRecord(stored)) return stored;
    if (stored && stored.version !== 2) return null;
    if (usableRecord(backups[key])) {
        metadata[field] = copy(backups[key]);
        return metadata[field];
    }
    return null;
}
// A variant is identified by its narrative. Removing the hidden marker preserves
// its event, while replacing the narrative invalidates that event.
export function captureMessages(record, chat, makeId) {
    record.messageArchive ||= {};
    const byStamp=new Map(), byText=new Map();
    const addIndex=(map,key,id)=>{
        const ids=map.get(key) || [];
        if (!ids.includes(id)) ids.push(id);
        map.set(key,ids);
    };
    for (const [id,entry] of Object.entries(record.messageArchive)) {
        if (entry.stamp) addIndex(byStamp,JSON.stringify([entry.user,entry.name,entry.stamp]),id);
        for (const variant of entry.variants) {
            if (!variant.signature) variant.signature=signature(variant.text || '');
            delete variant.text;
            addIndex(byText,JSON.stringify([entry.user,entry.name,variant.signature]),id);
        }
    }
    const used = new Set();
    let changed = false;
    for (const message of chat) {
        message.extra ||= {};
        let id = message.extra.quietHealthId;
        const stamp=message.send_date ? String(message.send_date) : '';
        const text = signature(narrative(message.mes));
        if (!id || used.has(id)) {
            const variants=[...new Set((message.swipe_info || []).map(v=>v?.extra?.quietHealthId).filter(key=>record.messageArchive[key] && !used.has(key)))];
            if (variants.length===1) id=variants[0];
        }
        if (!id || used.has(id)) {
            const candidates=(stamp && byStamp.get(JSON.stringify([!!message.is_user,message.name || '',stamp]))) || byText.get(JSON.stringify([!!message.is_user,message.name || '',text])) || [];
            const matches=candidates.filter(key=>!used.has(key));
            id = matches.length === 1 ? matches[0] : makeId();
            message.extra.quietHealthId = id;
            changed = true;
        }
        if (message.extra.quietHealthId!==id) { message.extra.quietHealthId=id; changed=true; }
        for (const swipe of message.swipe_info || []) {
            if (!swipe) continue;
            swipe.extra ||= {};
            if (swipe.extra.quietHealthId!==id) { swipe.extra.quietHealthId=id; changed=true; }
        }
        used.add(id);
        const entry = record.messageArchive[id] ||= {user:!!message.is_user,name:message.name || '',stamp,variants:[]};
        let variant = entry.variants.find(v => v.signature === text);
        const marker = String(message.mes || '').match(/<!--QH:[\s\S]*?-->/g)?.at(-1);
        if (!variant) {
            variant = {signature:text,marker:marker || '',options:Object.fromEntries(['autoTime','autoEvents','ordinary','chronic','dangerous','fatal','intensity','infectionGuard'].filter(key=>record.options?.[key]!==undefined).map(key=>[key,record.options[key]]))};
            entry.variants.push(variant);
        } else if (marker && marker !== variant.marker) {
            variant.marker = marker;
        }
    }
    return changed;
}
export function messageOptions(record, message) {
    return record.messageArchive?.[message.extra?.quietHealthId]?.variants.find(v=>v.signature===signature(narrative(message.mes)))?.options;
}
export function replayText(record, message) {
    const text = String(message.mes || '');
    if (text.includes('<!--QH:')) return text;
    const entry = record.messageArchive?.[message.extra?.quietHealthId];
    const variant = entry?.variants.find(v => v.signature === signature(narrative(text)));
    return variant?.marker ? text + '\n' + variant.marker : text;
}
export function saveBackup(backups, key, record) {
    if (key && usableRecord(record)) backups[key] = copy(record);
}

export function enableInfectionGuard(record,chat,makeId) {
 if(record.infectionGuardRevision===1) return;
 // Freeze historical random episodes before enabling the policy for new messages.
 record.options ||= {};
 record.options.infectionGuard=false;
 captureMessages(record,chat,makeId);
 for(const entry of Object.values(record.messageArchive || {})) for(const variant of entry.variants) {
    variant.options ||= {...record.options};
    if(variant.options.infectionGuard===undefined) variant.options.infectionGuard=false;
 }
 record.options.infectionGuard=true;
 record.infectionGuardRevision=1;
}

/** Regeneration may replace the whole assistant message, including its id and swipe_info. */
export function replySlot(ctx) {
    const chat = ctx.chat || [], index = chat.length - 1, last = chat[index];
    const id = last?.extra?.quietHealthId;
    if (!id || last.is_user || last.is_system) return null;
    return {key:storyKey(ctx), index, id, name:last.name, previous:chat[index-1]?.extra?.quietHealthId};
}
export function restoreReplySlot(ctx, slot) {
    if (!slot || slot.key !== storyKey(ctx) || ctx.chat.length !== slot.index + 1) return false;
    const message = ctx.chat[slot.index];
    if (message.is_user || message.is_system || message.name !== slot.name || ctx.chat[slot.index-1]?.extra?.quietHealthId !== slot.previous) return false;
    message.extra ||= {};
    message.extra.quietHealthId = slot.id;
    return true;
}
