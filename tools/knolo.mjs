/** Local Knolo process utilities. Protocol described by upstream pack-share-mount guide.
 * Never calls the Hub, installs a plugin, or reads the real host home.
 */
import {spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdirSync,readFileSync,writeFileSync,copyFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ROOT,BIN,RULES} from './paths.mjs';
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const readJson=file=>JSON.parse(readFileSync(file,'utf8'));
export function writeJson(file,json){writeFileSync(file,JSON.stringify(json,null,2)+'\n');}
export function localEnv(home){
  return {PATH:process.env.PATH||'',HOME:home,USERPROFILE:home,XDG_CONFIG_HOME:path.join(home,'config'),
    XDG_CACHE_HOME:path.join(home,'cache'),XDG_DATA_HOME:path.join(home,'data'),
    ...(process.env.SystemRoot?{SystemRoot:process.env.SystemRoot}:{}),...(process.env.TMP?{TMP:process.env.TMP}:{}),LANG:'C.UTF-8'};
}
export function run(bin,args,home,allowFailure=false){
  const r=spawnSync(process.execPath,[bin,...args],{cwd:ROOT,env:localEnv(home),encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024});
  const result={status:r.status,stdout:r.stdout||'',stderr:r.stderr||'',error:r.error?.message};
  if(!allowFailure&&(r.status!==0||r.error))throw new Error(args.join(' ')+' failed: '+result.stderr+' '+result.stdout+' '+(result.error||''));
  return result;
}
export function buildPack({cards=path.join(ROOT,'cards'),output,tempHome}){
  const ownHome=!tempHome;
  const home=tempHome||mkdtempSync(path.join(tmpdir(),'basketproof-publisher-'));
  mkdirSync(output,{recursive:true});
  const managed=path.join(home,'managed');mkdirSync(managed,{recursive:true});
  const config=path.join(home,'box.config.json');
  try{
    run(BIN.box,['init','--config',config,'--skills',cards,'--managed-skills',managed,'--agent','basketproof-publisher'],home);
    run(BIN.box,['build','--config',config],home);
    const exp=path.join(home,'export');mkdirSync(exp);
    const exportRun=run(BIN.box,['export','--config',config,'--out',exp,'--license','Apache-2.0'],home);
    const p0=path.join(home,'.knolo','box');
    const pin=readJson(path.join(p0,'pins.json')).scopes.skills;
    const source=path.join(p0,'skills.v5');
    const exported=path.join(exp,'skills.v5');
    assert.equal(sha(readFileSync(source)),sha(readFileSync(exported)));
    assert.equal(sha(readFileSync(exported)),pin.sha256);
    copyFileSync(exported,path.join(output,'skills.v5'));
    copyFileSync(path.join(p0,'policy.json'),path.join(output,'policy.json'));
    const record={sha256:pin.sha256,stateRoot:pin.stateRoot,scope:'skills',license:'Apache-2.0'};
    writeJson(path.join(output,'pin.json'),record);
    const ver=run(BIN.cli,['verify',path.join(output,'skills.v5')],home);
    return {pin:record,verification:ver.stdout,exportReport:exportRun.stdout};
  }finally{if(ownHome)rmSync(home,{recursive:true,force:true});}
}
export function mountPack(packDir,home){
  const pin=readJson(path.join(packDir,'pin.json'));
  const pack=path.join(packDir,'skills.v5'),policy=path.join(packDir,'policy.json');
  assert.equal(sha(readFileSync(pack)),pin.sha256);
  const config=path.join(home,'knolo-mcp.json'),audit=path.join(home,'audit');
  mkdirSync(audit,{recursive:true});
  run(BIN.cli,['mount','add','sha256:'+pin.sha256,'--path',pack,'--policy',policy,'--config',config,'--id','skills','--agent','basketproof-receiver','--audit-dir',audit],home);
  return {config,audit,pack,pin,home};
}
export class Mcp{
  constructor(config,home){
    this.process=spawn(process.execPath,[BIN.mcp,'--config',config],{cwd:ROOT,env:localEnv(home),stdio:['pipe','pipe','pipe']});
    this.pending=new Map();this.seq=0;this.errors='';
    this.process.stderr.setEncoding('utf8');this.process.stderr.on('data',s=>{this.errors+=s;});
    this.process.on('error',e=>this.fail(e));
    this.process.on('exit',(c)=>this.fail(new Error('MCP exited '+c+' '+this.errors)));
    this.rl=createInterface({input:this.process.stdout,crlfDelay:Infinity});
    this.rl.on('line',line=>{
      let msg;try{msg=JSON.parse(line);}catch{return;}
      if(!this.pending.has(msg.id))return;
      const item=this.pending.get(msg.id);this.pending.delete(msg.id);clearTimeout(item.timer);
      if(msg.error)item.reject(new Error(JSON.stringify(msg.error)));
      else item.resolve(msg.result);
    });
  }
  fail(err){for(const item of this.pending.values()){clearTimeout(item.timer);item.reject(err);}this.pending.clear();}
  notify(method,params={}){this.process.stdin.write(JSON.stringify({jsonrpc:'2.0',method,params})+'\n');}
  call(method,params={}){
    const id=++this.seq;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('MCP timeout: '+method+' '+this.errors));},30000);
      this.pending.set(id,{resolve,reject,timer});
      this.process.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
    });
  }
  async start(){
    const init=await this.call('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'BasketProof-local',version:'0.1.0'}});
    assert.equal(init.serverInfo.name,'knolo');
    this.notify('notifications/initialized');
    const {tools}=await this.call('tools/list');
    for(const n of ['knolo_search','knolo_get','knolo_verify'])assert(tools.some(t=>t.name===n));
  }
  async tool(name,args){
    const r=await this.call('tools/call',{name,arguments:args});
    if(r.isError)throw new Error(name+' error '+JSON.stringify(r));
    if(!r.structuredContent)throw new Error(name+' lacks structured content '+JSON.stringify(r));
    return r.structuredContent;
  }
  close(){this.rl.close();this.process.stdin.end();this.process.kill();this.fail(new Error('MCP closed'));}
}
export function extractRule(text,id){
  if(typeof text!=='string')throw new Error('RULE_CONTENT_MISSING');
  const matches=[...text.matchAll(/BASKETPROOF_RULE (\{[^\r\n]+\})/g)];
  if(matches.length!==1)throw new Error('RULE_MARKER_MISSING_OR_AMBIGUOUS');
  let rule;try{rule=JSON.parse(matches[0][1]);}catch{throw new Error('RULE_JSON_INVALID');}
  if(rule.id!==id)throw new Error('WRONG_RULE:'+id);
  return rule;
}
export function parseCli(output){
  try{return JSON.parse(output.trim());}catch{throw new Error('CLI JSON expected: '+output.slice(0,200));}
}
export function verifyBundle(bundlePath,mount,allowFailure=false){
  return run(BIN.cli,['receipt','verify',bundlePath,'--pack',mount.pack],mount.home,allowFailure);
}
export function citeBundle(bundlePath,mount){
  return parseCli(run(BIN.cli,['receipt','cite',bundlePath,'--pack',mount.pack],mount.home).stdout);
}
