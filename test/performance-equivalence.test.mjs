import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {compare} from '../checker.mjs';
import {compare as baseline} from '../checker.baseline.mjs';
import {ROOT,RULES} from '../tools/paths.mjs';
import {extractRule} from '../tools/knolo.mjs';

export const rules=Object.fromEntries(RULES.map(r=>[r.folder,extractRule(readFileSync(path.join(ROOT,'cards',r.folder,'SKILL.md'),'utf8'),r.id)]));
const fixture=JSON.parse(readFileSync(path.join(ROOT,'fixtures/scenario.json'),'utf8'));
export function scenario(lines,sellers,seed=12,tied=false){
  let r=seed;
  const next=n=>{r=(Math.imul(r,1664525)+1013904223)>>>0;return r%n;};
  const money=n=>(n/100).toFixed(2);
  const d={request:{...fixture.request,lines:[]},offers:[],terms:[]};
  for(let s=0;s<sellers;s++)d.terms.push({...fixture.terms[0],seller:'S'+s,id:'T'+s,shipping:tied?'0.00':money(next(1000)),orderFee:tied?'0.00':money(next(300)),freeThreshold:tied?null:money(next(10000))});
  for(let l=0;l<lines;l++){
    const productId='P'+l,quantity=1+next(5);
    d.request.lines.push({productId,unit:'piece',quantity,allowSurplus:true});
    for(let s=0;s<sellers;s++)d.offers.push({...fixture.offers[0],id:productId+'-S'+s,seller:'S'+s,productId,
      packUnits:tied?quantity:1+next(5),stockPacks:20,price:tied?'1.00':money(next(3000))});
  }
  return d;
}
export function run(fn,d){return fn(d.request,d.offers,d.terms,rules);}
test('100 diverse deterministic fixtures: exact full output equivalence',()=>{
  for(let seed=1;seed<=100;seed++){const d=scenario(4,4,seed);assert.deepEqual(run(compare,d),run(baseline,d));}
});
test('100000-combination bound: exact result and full coverage',()=>{
  const d=scenario(5,10,153);const n=run(compare,d);assert.equal(n.visited,100000);assert.deepEqual(n,run(baseline,d));
});
test('65536 combinations with ties: identical selected identifiers',()=>{
  const d=scenario(8,4,2,true);const n=run(compare,d);assert.equal(n.visited,65536);assert.deepEqual(n,run(baseline,d));
});
