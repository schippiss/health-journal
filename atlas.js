import { ZONES } from './engine.js';

const paths = {
    head:'M36 1H69L65 16H40Z', chest:'M32 16H72L67 33H38Z',
    abdomen:'M38 33H67L71 48H34Z',
    armA:'M32 16L39 21L28 39L13 56H2L17 34Z',
    armB:'M72 16L67 21L78 40L91 56H100L88 34Z',
    legA:'M33 46L53 49L50 70L45 97L24 100L32 88L31 68Z',
    legB:'M53 49L72 46L73 69L74 89L85 100L61 100L55 73Z'
};
export function atlasFigure(p,selected,back) {
    const side=back?'back':'front';
    const zones={head:'head',chest:back?'back':'chest',abdomen:back?'buttocks':'abdomen',armA:back?'leftArm':'rightArm',armB:back?'rightArm':'leftArm',legA:back?'leftLeg':'rightLeg',legB:back?'rightLeg':'leftLeg'};
    const regions=Object.entries(zones).map(([part,key])=>{
        const hurt=p.injuries.some(i=>i.zone===key && !i.healed);
        return '<path class="qh-region" tabindex="0" role="button" aria-label="'+ZONES[key]+'" aria-pressed="'+(selected===key)+'" data-zone="'+key+'" data-hurt="'+hurt+'" d="'+paths[part]+'"><title>'+ZONES[key]+'</title></path>';
    }).join('');
    return '<svg class="qh-atlas" viewBox="0 0 100 265" aria-label="Карта тела '+(back?'сзади':'спереди')+'"><image href="'+new URL('./assets/atlas-'+side+'.png',import.meta.url).href+'" width="100" height="265" preserveAspectRatio="none"/><defs><mask id="qh-skin-'+side+'" mask-type="alpha"><image href="'+new URL('./assets/atlas-'+side+'.png',import.meta.url).href+'" width="100" height="265" preserveAspectRatio="none"/></mask></defs><g mask="url(#qh-skin-'+side+')"><g transform="scale(1 2.65)">'+regions+'</g></g></svg>';
}
