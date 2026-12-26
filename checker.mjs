/**
 * BasketProof: purely local, deterministic offer admission and delivered-cost optimization.
 * A rule set must be supplied by the proof layer. No network, purchasing, or market claims.
 */
const MAX_CENTS=1000000000;
const MAX_INPUT_OFFERS=250;
const string=x=>typeof x==='string' && x.length>0;
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
export function cents(value){
  if(typeof value!=='string'||!/^(?:0|[1-9]\d{0,6})\.\d{2}$/.test(value))throw new Error('MONEY_FORMAT');
  const [whole,fraction]=value.split('.');
  const n=Number(whole)*100+Number(fraction);
  if(!int(n,0,MAX_CENTS))throw new Error('MONEY_RANGE');
  return n;
}
export function money(value){
  if(!Number.isSafeInteger(value)||value<0)throw new Error('MONEY_RANGE');
  return String(Math.floor(value/100))+'.'+String(value%100).padStart(2,'0');
}
function utc(s){
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s))return null;
  const time=Date.parse(s);
  if(!Number.isFinite(time)||new Date(time).toISOString()!==s.replace('Z','.000Z'))return null;
  return time;
}
function validatePolicy(r){
  if(!r||typeof r!=='object')throw new Error('MISSING_RULES');
  const {identity:i,recency:t,conditions:c,basket:b}=r;
  if(!i||!t||!c||!b)throw new Error('MISSING_RULES');
  const expected=[
    [i,'BP-IDENTITY-1',['exactProduct','exactUnit','allowSurplusOnlyByRequest','requireStock','oneOfferPerLine']],
    [c,'BP-CONDITIONS-1',['grossOnly','unconditionalOnly','requireExactZone','requireKnownFees','rejectConflictingTerms']],
    [b,'BP-BASKET-1',['orderFeeOnce','shippingOnce']],
    [t,'BP-RECENCY-1',['requireSource','requireExplicitUtc']]
  ];
  for(const [rule,id,flags] of expected)
    if(rule.id!==id||rule.version!==1||flags.some(k=>rule[k]!==true))throw new Error('UNSUPPORTED_RULE:'+id);
  if(t.futureAllowed!==false||!int(t.maxOfferAgeHours,1,168)||!int(t.maxTermsAgeHours,1,168))throw new Error('UNSUPPORTED_RECENCY');
  if(!int(i.maxLines,1,8)||!int(i.maxPackUnits,1,100000))throw new Error('UNSUPPORTED_IDENTITY');
  if(!Array.isArray(c.currencies)||!c.currencies.length||c.currencies.some(x=>!['EUR','GBP','USD'].includes(x)))throw new Error('UNSUPPORTED_CURRENCY');
  if(!int(b.maxCombinations,1,100000)||b.shippingBasis!=='seller-merchandise-subtotal'||JSON.stringify(b.tieBreak)!==JSON.stringify(['totalCents','extraUnits','sellerCount','offerIds']))throw new Error('UNSUPPORTED_BASKET');
  return r;
}
function sameScope(x,req){
  return x?.market===req.market&&x?.zone===req.zone&&x?.currency===req.currency;
}
function recencyReasons(obj,asOf,max,kind){
  const out=[];
  if(!string(obj?.source))out.push(kind+'_SOURCE_MISSING');
  const when=utc(obj?.observedAt);
  if(when===null)out.push(kind+'_TIME_INVALID');
  else if(when>asOf)out.push(kind+'_TIME_FUTURE');
  else if(asOf-when>max*3600000)out.push(kind+'_STALE');
  return out;
}
function assertRequest(req,p){
  if(!req||!string(req.market)||!string(req.zone)||!p.conditions.currencies.includes(req.currency)||utc(req.asOf)===null)throw new Error('REQUEST_SCOPE_INVALID');
  if(!Array.isArray(req.lines)||!int(req.lines.length,1,p.identity.maxLines))throw new Error('REQUEST_LINE_LIMIT');
  const seen=new Set();
  for(const line of req.lines){
    if(!string(line.productId)||!string(line.unit)||!int(line.quantity,1,p.identity.maxPackUnits)||typeof line.allowSurplus!=='boolean'||seen.has(line.productId))throw new Error('REQUEST_LINE_INVALID_OR_DUPLICATED');
    seen.add(line.productId);
  }
  return utc(req.asOf);
}
function getTerms(req,terms,p,asOf){
  const examined=new Map(),ids=new Set();
  if(!Array.isArray(terms)||terms.length>MAX_INPUT_OFFERS)throw new Error('TERMS_LIMIT');
  for(const t of terms){
    if(!t||!string(t.seller)||!string(t.id)||ids.has(t.id))throw new Error('TERMS_INVALID_OR_DUPLICATED');
    ids.add(t.id);
    if(!sameScope(t,req))continue;
    const reasons=recencyReasons(t,asOf,p.recency.maxTermsAgeHours,'TERMS');
    let shipping,orderFee,threshold;
    try{shipping=cents(t.shipping);orderFee=cents(t.orderFee);threshold=t.freeThreshold===null?null:cents(t.freeThreshold);}
    catch{reasons.push('TERMS_FEES_UNKNOWN_OR_INVALID');}
    const result={id:t.id,seller:t.seller,source:t.source,observedAt:t.observedAt,shipping,orderFee,threshold,reasons};
    const items=examined.get(t.seller)||[];items.push(result);examined.set(t.seller,items);
  }
  const resolved=new Map();
  for(const [seller,items] of examined){
    if(items.some(t=>t.reasons.length)){
      resolved.set(seller,{reasons:[...new Set(items.flatMap(t=>t.reasons))].sort()});continue;
    }
    const a=items[0];
    if(items.some(t=>t.shipping!==a.shipping||t.orderFee!==a.orderFee||t.threshold!==a.threshold)){
      resolved.set(seller,{reasons:['TERMS_CONFLICT']});continue;
    }
    const newest=items.sort((a,b)=>a.observedAt>b.observedAt?-1:a.observedAt<b.observedAt?1:a.id<b.id?-1:a.id>b.id?1:0)[0];
    resolved.set(seller,newest);
  }
  return resolved;
}
function evaluate(offer,line,req,p,asOf,termMap){
  const errors=[];
  if(offer.productId!==line.productId||offer.unit!==line.unit)errors.push('PRODUCT_OR_UNIT_MISMATCH');
  if(!sameScope(offer,req))errors.push('OFFER_SCOPE_MISMATCH');
  errors.push(...recencyReasons(offer,asOf,p.recency.maxOfferAgeHours,'OFFER'));
  if(offer.taxIncluded!==true)errors.push('TAX_NOT_INCLUSIVE');
  if(offer.condition!=='unconditional')errors.push('CONDITIONAL_PRICE');
  if(offer.status!=='in_stock')errors.push('STOCK_NOT_CONFIRMED');
  let packs,extra,price;
  if(!int(offer.packUnits,1,p.identity.maxPackUnits))errors.push('PACK_QUANTITY_INVALID');
  else{
    packs=Math.ceil(line.quantity/offer.packUnits);extra=packs*offer.packUnits-line.quantity;
    if(extra&&!line.allowSurplus)errors.push('SURPLUS_NOT_PERMITTED');
    if(!int(offer.stockPacks,0,p.identity.maxPackUnits)||offer.stockPacks<packs)errors.push('INSUFFICIENT_STOCK');
  }
  try{price=cents(offer.price);}catch{errors.push('OFFER_PRICE_UNKNOWN_OR_INVALID');}
  const terms=termMap.get(offer.seller);
  if(!terms)errors.push('TERMS_MISSING');
  else errors.push(...terms.reasons);
  if(!string(offer.seller))errors.push('SELLER_MISSING');
  if(errors.length)return {offerId:offer.id,productId:line.productId,reasons:[...new Set(errors)].sort()};
  const lineCents=price*packs;
  if(!Number.isSafeInteger(lineCents))return {offerId:offer.id,productId:line.productId,reasons:['AMOUNT_OVERFLOW']};
  return {offerId:offer.id,productId:line.productId,seller:offer.seller,packUnits:offer.packUnits,packs,units:packs*offer.packUnits,
    extra,lineCents,source:offer.source,observedAt:offer.observedAt,terms};
}
function cost(lines){
  const sellers=new Map();let total=0,extraUnits=0;
  for(const line of lines){
    const s=sellers.get(line.seller)||{seller:line.seller,subtotalCents:0,shippingCents:0,orderFeeCents:0,terms:line.terms};
    s.subtotalCents+=line.lineCents;
    sellers.set(line.seller,s);extraUnits+=line.extra;
  }
  for(const s of sellers.values()){
    const t=s.terms;
    s.shippingCents=t.threshold!==null&&s.subtotalCents>=t.threshold?0:t.shipping;
    s.orderFeeCents=t.orderFee;
    s.totalCents=s.subtotalCents+s.shippingCents+s.orderFeeCents;
    total+=s.totalCents;
  }
  if(!Number.isSafeInteger(total))throw new Error('AMOUNT_OVERFLOW');
  return {lines,orders:[...sellers.values()].sort((a,b)=>a.seller<b.seller?-1:a.seller>b.seller?1:0),totalCents:total,extraUnits,sellerCount:sellers.size,
    offerIds:lines.map(l=>l.offerId).sort()};
}
function better(a,b){
  if(!b)return true;
  for(const k of ['totalCents','extraUnits','sellerCount'])if(a[k]!==b[k])return a[k]<b[k];
  for(let i=0;i<a.offerIds.length;i++)if(a.offerIds[i]!==b.offerIds[i])return a.offerIds[i]<b.offerIds[i];
  return false;
}
export function compare(request,offers,terms,rules){
  const p=validatePolicy(rules),asOf=assertRequest(request,p);
  if(!Array.isArray(offers)||offers.length>MAX_INPUT_OFFERS)throw new Error('OFFER_LIMIT');
  const ids=new Set();
  for(const o of offers){
    if(!o||!string(o.id)||ids.has(o.id))throw new Error('OFFER_ID_MISSING_OR_DUPLICATED');
    ids.add(o.id);
  }
  const t=getTerms(request,terms,p,asOf),choices=[],rejected=[];
  for(const l of request.lines){
    const lineChoices=[];
    // Only candidates named for this product enter; unrelated products are counted but not alternatives.
    for(const o of offers.filter(o=>o.productId===l.productId)){
      const checked=evaluate(o,l,request,p,asOf,t);
      if(checked.reasons)rejected.push(checked);else lineChoices.push(checked);
    }
    choices.push(lineChoices);
  }
  const scope={market:request.market,zone:request.zone,currency:request.currency,asOf:request.asOf};
  const admitted=choices.flat().map(({terms,...x})=>({...x,termsId:terms.id}));
  const base={scope,admitted,rejected,unrelatedOffers:offers.filter(o=>!request.lines.some(l=>l.productId===o.productId)).map(o=>o.id),
    limitations:'Synthetic or supplied observations only; never a market-wide best-price or live stock claim. No order is placed.'};
  const missing=request.lines.filter((_,i)=>!choices[i].length).map(l=>l.productId);
  if(missing.length)return {...base,status:'NO_COMPARABLE_BASKET',missing,completeSearch:false};
  let combinations=1;
  for(const c of choices){
    combinations*=c.length;
    if(combinations>p.basket.maxCombinations)return {...base,status:'ABSTAIN_SEARCH_LIMIT',completeSearch:false,combinationsLowerBound:combinations};
  }
  let best=null,visited=0;
  // A teljes keresés megmarad, de nem építjük újjá minden levélnél
  // az összes rendelést. A szállítási küszöb elérése akár negatív
  // költségkülönbséget is eredményezhet, ezért nincs hibás mohó metszés.
  const selected=new Array(choices.length),subtotals=new Map();
  const orderTotal=(subtotal,t)=>subtotal+t.orderFee+(t.threshold!==null&&subtotal>=t.threshold?0:t.shipping);
  const walk=(idx,total,extra)=>{
    if(idx===choices.length){
      visited++;
      if(best&&(total>best.totalCents||(total===best.totalCents&&(
        extra>best.extraUnits||(extra===best.extraUnits&&subtotals.size>best.sellerCount)))))return;
      const c=cost(selected.slice());
      if(better(c,best))best=c;
      return;
    }
    for(const candidate of choices[idx]){
      const {seller,lineCents,terms}=candidate,old=subtotals.get(seller);
      const next=(old??0)+lineCents;
      const delta=orderTotal(next,terms)-(old===undefined?0:orderTotal(old,terms));
      subtotals.set(seller,next);selected[idx]=candidate;
      walk(idx+1,total+delta,extra+candidate.extra);
      if(old===undefined)subtotals.delete(seller);else subtotals.set(seller,old);
    }
  };
  walk(0,0,0);
  const {lines,orders,totalCents,extraUnits,sellerCount}=best;
  return {...base,status:'LOWEST_ADMITTED_TOTAL_FOR_REVIEW',completeSearch:true,visited,
    result:{totalCents,total:money(totalCents),extraUnits,sellerCount,
      lines:lines.map(({terms,...l})=>({...l,termsId:terms.id})),
      orders:orders.map(({terms,...o})=>({...o,termsId:terms.id,termsSource:terms.source,termsObservedAt:terms.observedAt}))}};
}
