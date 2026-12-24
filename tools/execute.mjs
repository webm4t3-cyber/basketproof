// Both the normal build and the independent reviewer execute this same offline path.
import {mkdirSync,mkdtempSync,rmSync,readFileSync,copyFileSync,cpSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {ROOT} from './paths.mjs';
import {Mcp,buildPack,mountPack,readJson,writeJson,verifyBundle,sha} from './knolo.mjs';
import {collectEvidence,loadEvidence,bindOne} from './evidence.mjs';
import {compare} from '../checker.mjs';
import {RULES} from './paths.mjs';
export const fixture=()=>readJson(path.join(ROOT,'fixtures/scenario.json'));
export function decide(data,rules){return compare(data.request,data.offers,data.terms,rules);}
export async function withMount(pack,fn){
  const home=mkdtempSync(path.join(tmpdir(),'basketproof-reader-'));let mcp;
  try{
    const mount=mountPack(pack,home);mcp=new Mcp(mount.config,home);await mcp.start();
    const status=await mcp.tool('knolo_verify',{imageId:'skills'});
    assert(status.results.some(r=>r.valid&&r.stateRoot===mount.pin.stateRoot));
    return await fn(mcp,mount);
  }finally{mcp?.close();rmSync(home,{recursive:true,force:true});}
}
export async function generateRun(cards,base){
  const pack=path.join(base,'pack'),proof=path.join(base,'proof');
  mkdirSync(base,{recursive:true});
  const built=buildPack({cards,output:pack});
  // CLI outputs that include temporary paths are not distributed. The actual
  // verification stdout is path-free JSON and written unmodified.
  writeFileSync(path.join(proofDir(base),'image.verify.json'),built.verification);
  const r=await withMount(pack,async (m,mount)=>collectEvidence(m,mount,proof));
  const result=decide(fixture(),r.rules);
  writeJson(path.join(base,'decision.json'),result);
  return {pin:built.pin,result};
}
function proofDir(base){const p=path.join(base,'proof');mkdirSync(p,{recursive:true});return p;}
export async function checkRun(base){
  const pack=path.join(base,'pack'),proof=path.join(base,'proof');
  return withMount(pack,async(m,mount)=>{
    const data=await loadEvidence(m,mount,proof);
    const calculated=decide(fixture(),data.rules);
    assert.deepEqual(calculated,readJson(path.join(base,'decision.json')));
    return {pin:mount.pin,result:calculated};
  });
}
export async function negativeControls(base,variant){
  const primaryPack=path.join(base,'pack'),primaryProof=path.join(base,'proof');
  const alternatePack=path.join(variant,'pack');
  const wrong=await withMount(primaryPack,async(m,mount)=>{
    // Official verification succeeds: the intact receipt is about IDENTITY.
    const official=verifyBundle(path.join(primaryProof,'identity.receipt.json'),mount);
    const ok=JSON.parse(official.stdout).ok===true;
    let rejected=false,reason;
    try{await bindOne(m,mount,path.join(primaryProof,'identity.receipt.json'),RULES[1]);}
    catch(e){rejected=true;reason=e.message;}
    assert(ok&&rejected&&reason.startsWith('WRONG_QUERY:'));
    return {officialVerification:ok,basketproofAccepted:!rejected,reason};
  });
  const tampered=await withMount(primaryPack,async(m,mount)=>{
    const mutated=path.join(mount.home,'tampered.v5');
    const bytes=Buffer.from(readFileSync(mount.pack));bytes[Math.floor(bytes.length/2)]^=1;writeFileSync(mutated,bytes);
    const rejected=verifyBundle(path.join(primaryProof,'identity.receipt.json'),{...mount,pack:mutated},true);
    assert.notEqual(rejected.status,0);
    return {exitCode:rejected.status,officialRejected:true,originalSha256:mount.pin.sha256,mutatedSha256:sha(bytes)};
  });
  const wrongPin=await withMount(alternatePack,async(m,mount)=>{
    const rejected=verifyBundle(path.join(primaryProof,'recency.receipt.json'),mount,true);
    assert.notEqual(rejected.status,0);
    return {exitCode:rejected.status,officialRejected:true,reason:'The older policy receipt cannot be replayed against the new image pin.'};
  });
  const missing=await withMount(primaryPack,async(m,mount)=>{
    const dir=path.join(mount.home,'missing-proof');mkdirSync(dir);
    for(const card of RULES.filter(r=>r.folder!=='conditions'))copyFileSync(path.join(primaryProof,card.folder+'.receipt.json'),path.join(dir,card.folder+'.receipt.json'));
    let rejected=false;try{await loadEvidence(m,mount,dir);}catch{rejected=true;}
    assert(rejected);return {decision:'ABSTAIN',reason:'The conditions receipt is absent.'};
  });
  return {wrongTopic:wrong,tamperedPack:tampered,oldReceiptAgainstNewPolicy:wrongPin,missingRule:missing};
}
