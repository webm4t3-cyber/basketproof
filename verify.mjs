// Verify the shipped and independently generated artifacts offline; no new publication.
import path from 'node:path';
import assert from 'node:assert/strict';
import {ROOT} from './tools/paths.mjs';
import {checkRun,negativeControls} from './tools/execute.mjs';
const base=process.argv[2]?path.resolve(process.argv[2]):path.join(ROOT,'evidence');
const primary=await checkRun(path.join(base,'primary'));
const variant=await checkRun(path.join(base,'variant'));
assert.equal(primary.result.result.total,'22.00');
assert.equal(variant.result.result.total,'21.00');
const negatives=await negativeControls(path.join(base,'primary'),path.join(base,'variant'));
console.log(JSON.stringify({ok:true,verifiedRules:8,primary:primary.pin,variant:variant.pin,
  primaryTotal:primary.result.result.total,variantTotal:variant.result.result.total,negatives},null,2));
