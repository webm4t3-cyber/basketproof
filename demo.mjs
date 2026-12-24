/** Build the primary pack and a single controlled policy variant, from public synthetic data only. */
import path from 'node:path';
import {mkdtempSync,cpSync,readFileSync,writeFileSync,rmSync,existsSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {ROOT} from './tools/paths.mjs';
import {writeJson} from './tools/knolo.mjs';
import {generateRun,negativeControls} from './tools/execute.mjs';
const arg=process.argv.indexOf('--out');
const base=arg>=0?path.resolve(process.argv[arg+1]):path.join(ROOT,'generated-demo');
if(existsSync(base))throw new Error('Output already exists; choose a fresh directory with --out.');
mkdirSync(base,{recursive:true});
const temp=mkdtempSync(path.join(tmpdir(),'basketproof-variant-cards-'));
try{
  const primary=await generateRun(path.join(ROOT,'cards'),path.join(base,'primary'));
  const variantCards=path.join(temp,'cards');cpSync(path.join(ROOT,'cards'),variantCards,{recursive:true});
  const file=path.join(variantCards,'recency','SKILL.md');
  // Change *only* the offer-age rule, not checker code, test data or shipping age.
  const text=readFileSync(file,'utf8').replace('The sample policy uses a 24-hour limit for both.','The sample counterfactual permits up to 36 hours for offer observations and retains 24 hours for shipping terms.')
    .replace('"maxOfferAgeHours":24','"maxOfferAgeHours":36');
  writeFileSync(file,text);
  const variant=await generateRun(variantCards,path.join(base,'variant'));
  assert.notEqual(primary.pin.sha256,variant.pin.sha256);
  assert.notEqual(primary.pin.stateRoot,variant.pin.stateRoot);
  assert.equal(primary.result.result.total,'22.00');
  assert.equal(variant.result.result.total,'21.00');
  assert(primary.result.rejected.some(x=>x.offerId==='A-old'&&x.reasons.includes('OFFER_STALE')));
  assert(variant.result.result.lines.some(x=>x.offerId==='A-old'));
  const verdicts=await negativeControls(path.join(base,'primary'),path.join(base,'variant'));
  const result={primaryPin:primary.pin,variantPin:variant.pin,primaryTotal:primary.result.result.total,
    primaryOfferIds:primary.result.result.lines.map(x=>x.offerId),variantTotal:variant.result.result.total,
    variantOfferIds:variant.result.result.lines.map(x=>x.offerId),changedRule:'maxOfferAgeHours: 24 -> 36 (shipping age unchanged)',
    negatives:verdicts,scope:'Local synthetic comparison only, not a purchase or market-wide price claim.'};
  writeJson(path.join(base,'summary.json'),result);
  console.log(JSON.stringify(result,null,2));
}finally{rmSync(temp,{recursive:true,force:true});}
