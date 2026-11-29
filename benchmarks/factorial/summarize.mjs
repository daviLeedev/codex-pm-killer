#!/usr/bin/env node
import fs from 'node:fs/promises';
import {cliArg,load,atomicWrite,required,isSha} from '../../scripts/fidelity/core.mjs';
const input=cliArg('input'),out=cliArg('out');
required(input&&out,'INPUT_AND_OUT_REQUIRED');
const d=await load(input),ids=['A0','A1','B0','B1'];
required(d.schemaVersion===1&&['E2E','QA'].includes(d.track)&&Array.isArray(d.groups)&&d.groups.length===4,'FOUR_GROUPS_REQUIRED');
const m=new Map(d.groups.map(g=>[g.id,g]));
required(ids.every(id=>m.has(id)),'FOUR_DISTINCT_CELLS_REQUIRED');
const fields=['seedSha256','goldSha256','evaluatorSha256','environmentSha256','model','reasoning','wallLimitSeconds','frameId','browser'];
for(const k of fields){const v=m.get('A0')[k];required(v!==undefined&&v!==null&&v!==''&&ids.every(id=>m.get(id)[k]===v),'PARITY_MISMATCH:'+k)}
for(const k of fields.filter(k=>k.endsWith('Sha256')))required(isSha(m.get('A0')[k]),'INVALID_SHA:'+k);
required(Number.isFinite(m.get('A0').wallLimitSeconds)&&m.get('A0').wallLimitSeconds>0,'INVALID_WALL_LIMIT');
for(const [x,y] of [['A0','B0'],['A1','B1']])required(isSha(m.get(x).promptSha256)&&m.get(x).promptSha256===m.get(y).promptSha256,'PROMPT_PAIR_MISMATCH');
required(m.get('A0').promptSha256!==m.get('A1').promptSha256,'PROMPT_TREATMENT_MISSING');
required(!m.get('A0').skillSha&&!m.get('A1').skillSha&&isSha(m.get('B0').skillSha)&&m.get('B0').skillSha===m.get('B1').skillSha,'SKILL_TREATMENT_MISMATCH');
required(new Set(ids.map(id=>m.get(id).sessionId)).size===4&&ids.every(id=>typeof m.get(id).sessionId==='string'&&m.get(id).sessionId.length>0),'DISTINCT_NATIVE_SESSIONS_REQUIRED');
for(const g of m.values()){
 required(g.realFigma===true&&g.realVue===true&&g.completed===true&&g.inboundContextRecorded===true,'ACTUAL_RUN_EVIDENCE_REQUIRED:'+g.id);
 required(Number.isFinite(g.elapsedSeconds)&&g.elapsedSeconds>=0&&g.elapsedSeconds<=g.wallLimitSeconds,'WALL_LIMIT_EXCEEDED:'+g.id);
 required(g.usage==='UNAVAILABLE'||(typeof g.usage==='object'&&g.usage!==null&&Object.values(g.usage).every(v=>Number.isFinite(v)&&v>=0)),'INVALID_USAGE');
}
const measures=d.track==='E2E'?['match','mismatch','notEvaluable','majorErrors','requiredMissing','rgbMae','assetAcquired','assetRequired','elapsedSeconds']:['tp','fp','fn','verifiedFixes','regressions','elapsedSeconds'];
for(const g of m.values())for(const k of measures)required(Number.isFinite(g[k])&&g[k]>=0,'INVALID_METRIC:'+g.id+':'+k);
if(d.track==='E2E'){
 const total=g=>g.match+g.mismatch+g.notEvaluable;
 required(total(m.get('A0'))>0&&ids.every(id=>total(m.get(id))===total(m.get('A0'))&&m.get(id).assetAcquired<=m.get(id).assetRequired&&m.get(id).assetRequired===m.get('A0').assetRequired),'DENOMINATOR_MISMATCH');
}else required(ids.every(id=>m.get(id).tp+m.get(id).fn===m.get('A0').tp+m.get('A0').fn&&m.get(id).verifiedFixes<=m.get(id).tp+m.get(id).fn),'QA_DENOMINATOR_MISMATCH');
const contrasts={};
for(const k of measures){const a0=m.get('A0')[k],a1=m.get('A1')[k],b0=m.get('B0')[k],b1=m.get('B1')[k];contrasts[k]={detailedPromptEffectNoSkill:a1-a0,skillEffectMinimal:b0-a0,skillEffectDetailed:b1-a1,detailedPromptEffectSkill:b1-b0,interaction:(b1-a1)-(b0-a0),shortSkillVsDetailedBaseline:b0-a1}}
const summary={schemaVersion:1,status:'EXPLORATORY_SINGLE_FACTORIAL_RUN',track:d.track,osIsolationVerified:ids.every(id=>m.get(id).osIsolationVerified===true),contrasts,groups:d.groups,warning:'Metadata claims do not authenticate native sessions or isolation. Single run, no causal/generalization guarantee.'};
await atomicWrite(out,summary);console.log(JSON.stringify({status:summary.status,contrasts}));
