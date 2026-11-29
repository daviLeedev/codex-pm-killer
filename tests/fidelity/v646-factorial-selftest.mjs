import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),root=await fs.mkdtemp(path.join(os.tmpdir(),'pmk-factorial-'));
try{
 const groups=['A0','A1','B0','B1'].map((id,i)=>({id,seedSha256:'a'.repeat(64),goldSha256:'b'.repeat(64),evaluatorSha256:'c'.repeat(64),environmentSha256:'d'.repeat(64),model:'same',reasoning:'medium',wallLimitSeconds:960,frameId:'fixture',browser:'same',sessionId:'native-'+id,promptSha256:(id.endsWith('0')?'e':'f').repeat(64),skillSha:id.startsWith('B')?'1'.repeat(64):null,realFigma:true,realVue:true,completed:true,inboundContextRecorded:true,elapsedSeconds:100+i,usage:'UNAVAILABLE',match:[65,74,76,77][i],mismatch:[14,5,3,2][i],notEvaluable:1,majorErrors:0,requiredMissing:0,rgbMae:10-i,assetAcquired:8,assetRequired:8,osIsolationVerified:false}));
 const input=path.join(root,'in.json'),out=path.join(root,'out.json');
 async function run(g,expected){await fs.writeFile(input,JSON.stringify({schemaVersion:1,track:'E2E',groups:g}));const r=spawnSync(process.execPath,[path.join(repo,'benchmarks/factorial/summarize.mjs'),'--input',input,'--out',out],{encoding:'utf8'});assert.equal(r.status,expected,r.stderr)}
 await run(groups,0);const r=JSON.parse(await fs.readFile(out,'utf8'));assert.equal(r.contrasts.match.skillEffectMinimal,11);assert.equal(r.contrasts.match.skillEffectDetailed,3);assert.equal(r.contrasts.match.interaction,-8);assert.equal(r.contrasts.match.shortSkillVsDetailedBaseline,2);
 const invalid=structuredClone(groups);invalid[2].promptSha256='9'.repeat(64);await run(invalid,1);
 const leak=structuredClone(groups);leak[0].skillSha='1'.repeat(64);await run(leak,1);
 console.log('FACTORIAL_SELFTEST PASS (synthetic metadata only)');
}finally{await fs.rm(root,{recursive:true,force:true})}
