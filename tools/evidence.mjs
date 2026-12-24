/**
 * Bind a verified Knolo query receipt to the exact rule expected by the consumer.
 * A valid receipt for a different question is NOT valid decision evidence.
 * Read content via the same locally mounted image and check the returned object and range.
 */
import path from 'node:path';
import {mkdirSync} from 'node:fs';
import {RULES,BIN} from './paths.mjs';
import {extractRule,readJson,writeJson,sha,run,parseCli,verifyBundle,citeBundle} from './knolo.mjs';

export async function collectEvidence(mcp,mount,out){
  mkdirSync(out,{recursive:true});
  for(const card of RULES){
    const search=await mcp.tool('knolo_search',{query:card.query,imageIds:['skills'],limit:8});
    const receipt=search.receipts.find(x=>x.imageId==='skills');
    if(!receipt)throw new Error('RECEIPT_MISSING:'+card.id);
    // Retrieval uses only fixed public policy queries, never customer data.
    const dest=path.join(out,card.folder+'.receipt.json');
    run(BIN.cli,['receipt','export',receipt.receiptId,'--config',mount.config,'--out',dest,'--redact'],mount.home);
  }
  return loadEvidence(mcp,mount,out,true);
}
export async function bindOne(mcp,mount,receiptPath,card){
  const verified=parseCli(verifyBundle(receiptPath,mount).stdout);
  if(!verified.ok||verified.decision!=='allow'||verified.integrity!=='record-and-replay'||
     verified.stateRoot!==mount.pin.stateRoot||verified.byteSha256!==mount.pin.sha256||
     verified.principal!=='box:reader')throw new Error('INTEGRITY_OR_AUTHORIZATION_ERROR:'+card.id);
  const bundle=readJson(receiptPath),r=bundle.receipt;
  // Do not trust a caller-supplied label: replay checks the plan and hits; bind to
  // the exact static topic AND actual authorized result object/range.
  const planTerms=r.queryResult?.plan?.textQuery?.terms?.map(t=>t.text);
  const expectedTerms=card.query.split(/\s+/);
  if(r.query!==card.query||r.imageId!=='skills'||r.queryResult?.plan?.textQuery?.mode!=='all'||
     JSON.stringify(planTerms)!==JSON.stringify(expectedTerms))throw new Error('WRONG_QUERY:'+card.id);
  const hits=new Set((r.queryResult?.hits||[]).map(h=>h.objectId));
  const allowed=new Set((r.authorization?.allowedHits||[]).map(h=>h.objectId));
  const matches=[];
  for(const returned of r.returned||[]){
    if(!hits.has(returned.objectId)||!allowed.has(returned.objectId))continue;
    const data=await mcp.tool('knolo_get',{imageId:r.imageId,objectId:returned.objectId,stateRoot:verified.stateRoot});
    if(data.stateRoot!==verified.stateRoot||data.objectId!==returned.objectId||data.start!==returned.start||data.end!==returned.end)
      throw new Error('RETRIEVAL_MISMATCH:'+card.id);
    if(!data.content.includes('BASKETPROOF_RULE'))continue;
    const expectedSource='source: cards/'+card.folder+'/SKILL.md';
    // Path and unique marker must agree. More than one matching rule is ambiguous.
    if(!data.content.startsWith(expectedSource+'\n'))continue;
    const rule=extractRule(data.content,card.id);
    matches.push({rule,content:data.content,objectId:data.objectId,start:data.start,end:data.end});
  }
  if(matches.length!==1)throw new Error('RULE_COVERAGE_MISSING_OR_AMBIGUOUS:'+card.id);
  const matched=matches[0],citation=citeBundle(receiptPath,mount);
  if(citation.version!=='knolo-verified-answer-v1'||citation.pack.byteSha256!==mount.pin.sha256||citation.pack.stateRoot!==mount.pin.stateRoot)
    throw new Error('CITATION_PIN_MISMATCH:'+card.id);
  return {rule:matched.rule,ruleId:card.id,query:card.query,objectId:matched.objectId,range:[matched.start,matched.end],
    contentSha256:sha(Buffer.from(matched.content,'utf8')),verified,citation,relativeSource:'cards/'+card.folder+'/SKILL.md'};
}
export async function loadEvidence(mcp,mount,dir,writeReports=false){
  const rules={},proofs={};
  for(const card of RULES){
    const bundlePath=path.join(dir,card.folder+'.receipt.json');
    const proof=await bindOne(mcp,mount,bundlePath,card);
    rules[card.folder]=proof.rule;proofs[card.folder]=proof;
    if(writeReports){
      writeJson(path.join(dir,card.folder+'.verify.json'),proof.verified);
      writeJson(path.join(dir,card.folder+'.cite.json'),proof.citation);
      writeJson(path.join(dir,card.folder+'.binding.json'),{ruleId:proof.ruleId,query:proof.query,objectId:proof.objectId,range:proof.range,contentSha256:proof.contentSha256,relativeSource:proof.relativeSource,rule:proof.rule});
    }
  }
  return {rules,proofs};
}
