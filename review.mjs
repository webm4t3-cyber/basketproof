/** Reusable offline CLI: validate evidence, then compare a caller-supplied JSON file.
 * No input values are used as MCP search terms. No request transmits data externally.
 */
import path from 'node:path';
import {ROOT} from './tools/paths.mjs';
import {readJson} from './tools/knolo.mjs';
import {withMount,decide} from './tools/execute.mjs';
import {loadEvidence} from './tools/evidence.mjs';
const input=process.argv[2];const runDir=process.argv[3]||path.join(ROOT,'evidence/primary');
if(!input){
  process.stderr.write('Usage: node review.mjs scenario.json [verified-run-directory]\n');
  process.exitCode=2;
} else {
  let phase='INPUT';
  try{
    const data=readJson(path.resolve(input));
    phase='POLICY_EVIDENCE';
    const result=await withMount(path.join(runDir,'pack'),async(m,mount)=>{
      const {rules,proofs}=await loadEvidence(m,mount,path.join(runDir,'proof'));
      phase='COMPARISON';
      const out=decide(data,rules);
      return {...out,policyPin:mount.pin,ruleEvidence:Object.fromEntries(Object.entries(proofs).map(([k,p])=>[k,{
        ruleId:p.ruleId,receiptId:p.verified.receiptId,citationDigest:p.citation.bundleSha256,
        objectId:p.objectId,contentSha256:p.contentSha256}]))};
    });
    console.log(JSON.stringify(result,null,2));
    if(!result.completeSearch)process.exitCode=2;
  }catch(e){
    // No unsafe default, no partial selection; limit error text to safe identifiers
    // because raw caller data and private paths must not be printed into diagnostics.
    console.log(JSON.stringify({status:'ABSTAIN_'+phase,reason:phase==='COMPARISON'?'Invalid request or unsupported policy.':'Input or complete verified policy unavailable.'}));
    process.exitCode=2;
  }
}
