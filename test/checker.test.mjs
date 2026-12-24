import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {compare,cents,money} from '../checker.mjs';
import {ROOT,RULES} from '../tools/paths.mjs';
import {extractRule} from '../tools/knolo.mjs';

const read=()=>JSON.parse(readFileSync(path.join(ROOT,'fixtures/scenario.json'),'utf8'));
const policy=()=>Object.fromEntries(RULES.map(r=>[r.folder,extractRule(readFileSync(path.join(ROOT,'cards',r.folder,'SKILL.md'),'utf8'),r.id)]));
const go=(d=read(),r=policy())=>compare(d.request,d.offers,d.terms,r);
function rejected(d,id,code){
  const res=go(d);
  assert(res.rejected.some(x=>x.offerId===id&&x.reasons.includes(code)),JSON.stringify(res.rejected));
}
function offer(d,id){return d.offers.find(o=>o.id===id);}
function terms(d,id){return d.terms.find(t=>t.id===id);}

test('landed basket, not individual cheapest price: B two offers at 22 euros',()=>{
  const r=go();assert.equal(r.status,'LOWEST_ADMITTED_TOTAL_FOR_REVIEW');assert(r.completeSearch);
  assert.equal(r.visited,4);assert.equal(r.result.total,'22.00');
  assert.deepEqual(r.result.lines.map(l=>l.offerId),['B-filter','B-bag']);
  assert.equal(r.result.orders[0].shippingCents,0);assert.equal(r.result.sellerCount,1);
  assert.equal(r.result.lines[0].units,4);
});
test('unrelated lookalike with numeric-looking identifier is not admitted',()=>{
  const r=go();assert(r.unrelatedOffers.includes('lookalike'));
  assert(!r.admitted.some(a=>a.offerId==='lookalike'));
});
test('unknown shipping is not zero',()=>rejected(read(),'C-filter','TERMS_FEES_UNKNOWN_OR_INVALID'));
test('stale cheap quote excluded',()=>rejected(read(),'A-old','OFFER_STALE'));
test('membership price excluded',()=>rejected(read(),'B-member','CONDITIONAL_PRICE'));
test('same data with 36h counterfactual policy: 21 euros',()=>{
  const p=policy();p.recency.maxOfferAgeHours=36;const r=go(read(),p);
  assert.equal(r.result.total,'21.00');assert(r.result.lines.some(l=>l.offerId==='A-old'));
});
test('exact recency boundary accepted; one second older excluded',()=>{
  let d=read();offer(d,'A-old').observedAt='2026-12-23T12:00:00Z';assert(go(d).admitted.some(x=>x.offerId==='A-old'));
  d=read();offer(d,'A-old').observedAt='2026-12-23T11:59:59Z';rejected(d,'A-old','OFFER_STALE');
});
test('future quote rejected',()=>{let d=read();offer(d,'A-filter').observedAt='2026-12-24T12:00:01Z';rejected(d,'A-filter','OFFER_TIME_FUTURE');});
test('malformed dates including invalid day and implicit local timestamps rejected',()=>{
  for(const s of ['2026-02-31T12:00:00Z','2026-12-24 10:00','2026-12-24T10:00:00+00:00','bad']){
    let d=read();offer(d,'A-filter').observedAt=s;rejected(d,'A-filter','OFFER_TIME_INVALID');
  }
});
test('missing source rejected',()=>{let d=read();offer(d,'A-filter').source='';rejected(d,'A-filter','OFFER_SOURCE_MISSING');});
test('regional, currency, delivery zone mismatches excluded independently',()=>{
  for(const patch of [{market:'FR'},{zone:'DE-ISLAND'},{currency:'USD'}]){
    let d=read();Object.assign(offer(d,'A-filter'),patch);rejected(d,'A-filter','OFFER_SCOPE_MISMATCH');
  }
});
test('gross price must be explicit, not guessed',()=>{let d=read();offer(d,'B-bag').taxIncluded=false;rejected(d,'B-bag','TAX_NOT_INCLUSIVE');});
test('stock status and pack inventory independently required',()=>{
  let d=read();offer(d,'A-filter').status='unknown';rejected(d,'A-filter','STOCK_NOT_CONFIRMED');
  d=read();offer(d,'A-filter').stockPacks=1;rejected(d,'A-filter','INSUFFICIENT_STOCK');
  d=read();delete offer(d,'A-filter').stockPacks;rejected(d,'A-filter','INSUFFICIENT_STOCK');
});
test('explicit unknown, fractional or negative amounts not silently normalized',()=>{
  for(const amount of ['1,25','1.2','-1.00','1e3','1.234',1.25,null,'']){
    let d=read();offer(d,'B-bag').price=amount;rejected(d,'B-bag','OFFER_PRICE_UNKNOWN_OR_INVALID');
  }
});
test('currency values use integer cents, exact display',()=>{
  assert.equal(cents('0.10')+cents('0.20'),30);assert.equal(money(30),'0.30');
  assert.equal(cents('123.45'),12345);assert.equal(cents('0.00'),0);
  assert.equal(money(0),'0.00');
});
test('unconditional zero price distinct from unknown',()=>{
  let d=read();offer(d,'B-bag').price='0.00';assert(go(d).admitted.some(x=>x.offerId==='B-bag'&&x.lineCents===0));
  d=read();delete offer(d,'B-bag').price;rejected(d,'B-bag','OFFER_PRICE_UNKNOWN_OR_INVALID');
});
test('wrong unit and invalid pack size rejected',()=>{
  let d=read();offer(d,'A-filter').unit='kg';rejected(d,'A-filter','PRODUCT_OR_UNIT_MISMATCH');
  d=read();offer(d,'A-filter').packUnits=0;rejected(d,'A-filter','PACK_QUANTITY_INVALID');
});
test('surplus requires explicit opt-in and reports extras',()=>{
  let d=read();d.request.lines[0].quantity=3;
  const r=go(d);assert(r.rejected.some(x=>x.offerId==='A-filter'&&x.reasons.includes('SURPLUS_NOT_PERMITTED')));
  d.request.lines[0].allowSurplus=true;
  const result=go(d);assert.equal(result.result.extraUnits,1);assert.equal(result.result.lines[0].units,4);
});
test('terms must also be fresh and scoped to the same destination',()=>{
  let d=read();terms(d,'T-B').observedAt='2026-12-23T10:00:00Z';rejected(d,'B-filter','TERMS_STALE');
  d=read();terms(d,'T-B').zone='DE-ISLAND';rejected(d,'B-filter','TERMS_MISSING');
});
test('missing order fee or threshold is not equivalent to explicit zero or null',()=>{
  for(const field of ['orderFee','freeThreshold']){
    let d=read();delete terms(d,'T-B')[field];rejected(d,'B-filter','TERMS_FEES_UNKNOWN_OR_INVALID');
  }
});
test('contradictory shipping terms reject seller',()=>{
  let d=read();d.terms.push({...terms(d,'T-B'),id:'T-B-2',shipping:'8.00'});
  rejected(d,'B-bag','TERMS_CONFLICT');
});
test('identical terms can safely be deduplicated and retain latest evidence',()=>{
  let d=read();d.terms.push({...terms(d,'T-B'),id:'T-B-2',observedAt:'2026-12-24T10:00:00Z'});
  const r=go(d);assert.equal(r.result.orders[0].termsId,'T-B-2');assert.equal(r.result.total,'22.00');
});
test('fixed order fee charged once per chosen seller',()=>{
  let d=read();terms(d,'T-B').orderFee='1.25';
  const r=go(d);assert.equal(r.result.total,'23.25');assert.equal(r.result.orders[0].orderFeeCents,125);
});
test('free threshold exact equality includes free shipping',()=>assert.equal(go().result.orders[0].shippingCents,0));
test('free threshold one cent higher applies shipping',()=>{
  let d=read();terms(d,'T-B').freeThreshold='22.01';
  assert.equal(go(d).result.total,'27.00');assert.equal(go(d).result.orders[0].shippingCents,500);
});
test('explicit zero free threshold always applies and null means no waiver',()=>{
  let d=read();terms(d,'T-B').freeThreshold='0.00';assert.equal(go(d).result.orders[0].shippingCents,0);
  d=read();terms(d,'T-B').freeThreshold=null;assert.equal(go(d).result.orders[0].shippingCents,500);
});
test('incomplete basket abstains rather than inventing missing item',()=>{
  let d=read();d.request.lines.push({productId:'MISSING',unit:'piece',quantity:1,allowSurplus:false});
  assert.equal(go(d).status,'NO_COMPARABLE_BASKET');assert.deepEqual(go(d).missing,['MISSING']);assert(!go(d).result);
});
test('combinatorial budget returns explicit abstention, never partial optimum',()=>{
  let p=policy();p.basket.maxCombinations=3;
  const r=go(read(),p);assert.equal(r.status,'ABSTAIN_SEARCH_LIMIT');assert.equal(r.completeSearch,false);assert(!r.result);
});
test('malformed or unsupported policy rejected without fallback constants',()=>{
  const p=policy();delete p.conditions;assert.throws(()=>go(read(),p),/MISSING_RULES/);
  const x=policy();x.conditions.grossOnly=false;assert.throws(()=>go(read(),x),/UNSUPPORTED_RULE/);
  const v=policy();v.recency.version=2;assert.throws(()=>go(read(),v),/UNSUPPORTED_RULE/);
});
test('bad request, duplicate line/offer and wrong currency rejected',()=>{
  let d=read();d.request.lines.push(d.request.lines[0]);assert.throws(()=>go(d),/REQUEST_LINE_INVALID/);
  d=read();d.offers.push(d.offers[0]);assert.throws(()=>go(d),/OFFER_ID_MISSING_OR_DUPLICATED/);
  d=read();d.request.currency='JPY';assert.throws(()=>go(d),/REQUEST_SCOPE_INVALID/);
});
test('tie break prefers fewer surplus units, then fewer sellers',()=>{
  const d=read();d.request.lines=[{productId:'000427',unit:'piece',quantity:3,allowSurplus:true}];
  const a=offer(d,'A-filter'),b=offer(d,'B-filter');
  a.packUnits=3;a.price='10.00';b.packUnits=4;b.price='10.00';
  terms(d,'T-A').shipping='0.00';terms(d,'T-B').shipping='0.00';
  const r=go(d);assert.equal(r.result.lines[0].offerId,'A-filter');assert.equal(r.result.extraUnits,0);
});
test('exact delivered-price tie prefers fewer seller orders before offer IDs',()=>{
  let d=read();d.offers=d.offers.filter(o=>['A-filter','A-bag','B-filter','B-bag'].includes(o.id));
  offer(d,'A-filter').price='5.00';offer(d,'B-filter').price='10.00';
  offer(d,'A-bag').price='12.00';offer(d,'B-bag').price='12.00';
  for(const t of d.terms.filter(t=>t.seller!=='C')){t.shipping='0.00';t.orderFee='0.00';}
  const out=go(d);assert.equal(out.result.total,'22.00');assert.equal(out.result.sellerCount,1);
  assert.deepEqual(out.result.lines.map(x=>x.offerId),['A-filter','A-bag']);
});
test('duplicate seller term IDs rejected to preserve provenance',()=>{
  const d=read();d.terms.push({...d.terms[0]});
  assert.throws(()=>go(d),/TERMS_INVALID_OR_DUPLICATED/);
});
test('order/permutation independent selected result on exact tie',()=>{
  let d=read();const a=go(d);
  d.offers.reverse();d.terms.reverse();let b=go(d);
  assert.deepEqual(a.result,b.result);
});
test('rule ID extraction refuses wrong or duplicated JSON markers',()=>{
  const txt=readFileSync(path.join(ROOT,'cards/identity/SKILL.md'),'utf8');
  assert.throws(()=>extractRule(txt,'BP-BASKET-1'),/WRONG_RULE/);
  assert.throws(()=>extractRule(txt+'\n'+txt,'BP-IDENTITY-1'),/RULE_MARKER_MISSING_OR_AMBIGUOUS/);
});
test('seeded independent enumeration agrees on 100 synthetic cases',()=>{
  let rand=0x1edc6a;
  function next(n){rand=(Math.imul(rand,1664525)+1013904223)>>>0;return rand%n;}
  // Use two exact line choices at two sellers with all terms admitted.
  // Compute an independent 2x2 integer-cent oracle, not the checker cost helper.
  for(let trial=0;trial<100;trial++){
    const d=read();d.offers=d.offers.filter(o=>['A-filter','A-bag','B-filter','B-bag'].includes(o.id));d.terms=d.terms.filter(t=>['T-A','T-B'].includes(t.id));
    const prices=new Map();
    for(const o of d.offers){const v=next(1000)+1;prices.set(o.id,v);o.price=(v/100).toFixed(2);}
    const ship={},fee={},threshold={};
    for(const t of d.terms){const seller=t.seller;ship[seller]=next(600);fee[seller]=next(200);threshold[seller]=next(2500);t.shipping=(ship[seller]/100).toFixed(2);t.orderFee=(fee[seller]/100).toFixed(2);t.freeThreshold=(threshold[seller]/100).toFixed(2);}
    let best=Infinity;
    for(const f of ['A','B'])for(const b of ['A','B']){
      const cart={};cart[f]=(cart[f]||0)+prices.get(f+'-filter')*(f==='A'?2:1);
      cart[b]=(cart[b]||0)+prices.get(b+'-bag');
      const value=Object.entries(cart).reduce((sum,[seller,subtotal])=>sum+subtotal+fee[seller]+(subtotal>=threshold[seller]?0:ship[seller]),0);
      best=Math.min(best,value);
    }
    const r=go(d);assert.equal(r.result.totalCents,best,'trial '+trial);assert.equal(r.visited,4);
  }
});
