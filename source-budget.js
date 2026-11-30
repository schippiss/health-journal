export function sourceBudget(value) {
 const number=Number(value);
 if(!Number.isInteger(number) || number<1) throw Error('Бюджет источников — положительное целое число.');
 return number;
}
export function sourceBatches(sources,budget) {
 budget=sourceBudget(budget);
 const batches=[];let batch=[],size=0;
 for(const source of sources) for(let start=0;start<source.text.length;start+=budget) {
    const part={...source,text:source.text.slice(start,start+budget)};
    if(batch.length && size+part.text.length>budget) {batches.push(batch);batch=[];size=0;}
    batch.push(part);size+=part.text.length;
 }
 if(batch.length) batches.push(batch);
 return batches;
}
