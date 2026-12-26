/** Deterministic stress regression; synthetic data only. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import path from 'node:path';
import {compare} from './checker.mjs';
import {compare as baseline} from './checker.baseline.mjs';
import {ROOT,RULES} from './tools/paths.mjs';
import {extractRule} from './tools/knolo.mjs';

const rules=Object.fromEntries(RULES.map(r=>[r.folder,extractRule(readFileSync(path.join(ROOT,'cards',r.folder,'SKILL.md'),'utf8'),r.id)]));
const fixture=JSON.parse(readFileSync(path.join(ROOT,'fixtures/scenario.json'),'utf8'));
let state=0x5c31f230;
function rnd(n){state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)%n;}
const money=n=>(n/100).toFixed(2);
function scenario(count,stores,kind="random"){
  const d={request:{...fixture.request,lines:[]},offers:[],terms:[]};
  for(let s=0;s<stores;s++){
    let fee=rnd(400),shipping=rnd(3000),threshold=rnd(10000);
    if(kind==="ties")fee=shipping=threshold=0;
    if(kind==="max"){fee=shipping=999999999;threshold=999999999;}
    d.terms.push({...fixture.terms[0],id:"terms-"+s,seller:"S"+s,shipping:money(shipping),orderFee:money(fee),freeThreshold:rnd(4)===0?null:money(threshold)});
  }
  for(let l=0;l<count;l++){
    const productId="P"+l,quantity=kind==="max"?100000:1+rnd(12);
    d.request.lines.push({productId,unit:"piece",quantity,allowSurplus:kind!=="exact"});
    for(let s=0;s<stores;s++){
      const offer={...fixture.offers[0],id:productId+"-S"+s,productId,seller:"S"+s,packUnits:kind==="max"?1:kind==="ties"||kind==="exact"?quantity:1+rnd(6),
                   price:money(kind==="max"?999999999:kind==="ties"?100:rnd(6000)),stockPacks:kind==="max"?100000:30};
      if(kind==="bad"&&rnd(5)===0){
        if(rnd(2))offer.observedAt="2026-12-01T10:00:00Z";else offer.condition="membership";
      }
      d.offers.push(offer);
    }
  }
  return d;
}
function outcome(fn,d,policy=rules){
  try{return {output:fn(d.request,d.offers,d.terms,policy)};}
  catch(e){return {error:e.message};}
}
const stats={seed:"0x5c31f230",comparedCases:0,completeCases:0,abstentions:0,rejectedInputs:0,combinationsVisited:0,original_ms:0,optimized_ms:0};
function check(d,policy=rules){
  let t=performance.now();const a=outcome(baseline,d,policy);stats.original_ms+=performance.now()-t;
  t=performance.now();const b=outcome(compare,d,policy);stats.optimized_ms+=performance.now()-t;
  assert.deepEqual(b,a,"Mismatch at case "+stats.comparedCases);
  stats.comparedCases++;
  if(b.error)stats.rejectedInputs++;
  else if(b.output.completeSearch){stats.completeCases++;stats.combinationsVisited+=b.output.visited;}
  else{stats.abstentions++;assert.equal(b.output.result,undefined);}
  return b;
}
for(let i=0;i<1000;i++){
  const n=1+rnd(7),m=1+rnd(5);
  check(scenario(n,m,["random","ties","exact","bad"][rnd(4)]));
}
for(let i=0;i<20;i++)check(scenario(5,10,i%2?"random":"ties"));
for(let i=0;i<10;i++)check(scenario(8,4,i%2?"random":"max"));
for(let i=0;i<10;i++){
  const d=scenario(8,5);const v=check(d);assert.equal(v.output.status,"ABSTAIN_SEARCH_LIMIT");
}
for(let i=0;i<10;i++){
  const d=scenario(1,250,i%2?"random":"max");
  assert.equal(check(d).output.visited,250);
}
for (const mutate of [
  d=>d.offers.push({...d.offers[0]}),
  d=>d.terms.push({...d.terms[0]}),
  d=>d.request.lines.push({...d.request.lines[0]}),
  d=>{d.request.currency="XXX";},
  d=>{d.request.lines[0].quantity=100001;},
  d=>{d.offers[0].price="NaN";},
  d=>{d.terms[0].shipping=null;},
  d=>{d.offers[0].observedAt="2026-02-31T12:00:00Z";},
  d=>{d.offers.forEach(o=>o.stockPacks=0);},
  d=>{d.offers=[];},
  d=>d.offers.push(...Array.from({length:250},(_,i)=>({...d.offers[0],id:"extra"+i}))),
  d=>{d.request.lines=[];}
]){
  const d=scenario(3,3);mutate(d);check(d);
}
const p=structuredClone(rules);p.basket.maxCombinations=0;check(scenario(2,2),p);
const noRule=structuredClone(rules);delete noRule.identity;check(scenario(2,2),noRule);
// A term can make a larger subtotal cheaper: must not prune this branch.
const cross=scenario(2,2,"ties");
cross.terms[0].shipping="20.00";cross.terms[0].freeThreshold="2.00";
cross.terms[1].shipping="5.00";cross.terms[1].freeThreshold=null;
const r=check(cross);assert.equal(r.output.result.total,"2.00");assert.equal(r.output.result.orders[0].seller,"S0");
stats.speedup=stats.original_ms/stats.optimized_ms;stats.node=process.version;
writeFileSync("stress-results.json",JSON.stringify(stats,null,2)+"\n");
console.log(JSON.stringify(stats,null,2));
