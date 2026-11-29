#!/usr/bin/env node
/** Incremental implementation checkpoint; full-screen measurements remain the final authority. */
import {cliArg,load,fileHash,atomicWrite,required} from './core.mjs';
const design=cliArg('design'),diff=cliArg('diff'),section=cliArg('section'),out=cliArg('out'),visual=cliArg('visual');
required(design&&diff&&section&&out,'Usage: section-checkpoint.mjs --design FILE --diff FILE --section REGION_ID --out FILE [--visual VISUAL_WORKLIST]');
const d=await load(design),q=await load(diff);
required(q.designSha256===await fileHash(design)&&q.status==='ISSUES_RECORDED','DIFF_DESIGN_MISMATCH');
const scope=new Set([section]);required(d.regions.some(r=>r.id===section),'UNKNOWN_SECTION');
let changed=true;while(changed){changed=false;for(const r of d.regions)if(scope.has(r.parentId)&&!scope.has(r.id)){scope.add(r.id);changed=true}}
const issues=q.issues.filter(x=>scope.has(x.regionId)),unknown=q.unknown.filter(x=>scope.has(x.regionId));
const requiredIds=d.regions.filter(r=>scope.has(r.id)&&r.required!==false).map(r=>r.id);
const absent=requiredIds.filter(id=>!q.mappedVisibleRegions.includes(id));
const v=visual?await load(visual):null;
if(v)required(v.runtimeSha256===q.runtimeSha256&&v.mappingSha256===q.mappingSha256,'VISUAL_DIFF_EVIDENCE_MISMATCH');
const report={schemaVersion:1,status:absent.length||unknown.length||issues.some(i=>['P0','P1'].includes(i.severity))?'SECTION_NEEDS_WORK':'MEASURED_SECTION_CLEAR_NEEDS_VISUAL_REVIEW',section,regionIds:[...scope],requiredIds,absent,unknown,issues,
 visualHints:(v?.regions??[]).filter(x=>scope.has(x.regionId)).slice(0,5),designSha256:q.designSha256,runtimeSha256:q.runtimeSha256,diffSha256:await fileHash(diff),warning:'Scope only; no final PASS. Independent full-screen and asset/scroll verification still required.'};
await atomicWrite(out,report);console.log(JSON.stringify({status:report.status,section,blocking:issues.filter(i=>['P0','P1'].includes(i.severity)).length,absent:absent.length,unknown:unknown.length}));
if(report.status==='SECTION_NEEDS_WORK')process.exitCode=2;
