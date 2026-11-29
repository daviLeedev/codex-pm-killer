#!/usr/bin/env node
/** Evidence-bound sequential section execution journal; no native model creation. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {cliArg,load,fileHash,atomicWrite,required,withLock,verifiedFile} from './core.mjs';
const op=process.argv[2],workspace=cliArg('workspace');
required(workspace&&['init','next','record','final','status'].includes(op),'Usage: section-progress.mjs init|next|record|final|status --workspace DIR [--design FILE --plan FILE] [--task ID --diff FILE --runtime FILE --mapping FILE]');
const root=path.resolve(workspace),journal=path.join(root,'sections.json');
await withLock(root,async()=>{
 if(op==='init'){
  try{await fs.access(journal);throw Error('SECTION_RUN_ALREADY_EXISTS')}catch(e){if(e.code!=='ENOENT')throw e}
  const design=await fs.realpath(cliArg('design')),plan=await fs.realpath(cliArg('plan')),d=await load(design),p=await load(plan);
  required(d.status==='VERIFIED_EVIDENCE_FILES'&&p.status==='REGION_PLAN_READY'&&p.designSha256===await fileHash(design),'PLAN_DESIGN_MISMATCH');
  const ids=new Set(d.regions.map(r=>r.id)),requiredIds=new Set(d.regions.filter(r=>r.required!==false).map(r=>r.id));
  const owners=new Set(),prior=new Set();
  for(const t of p.tasks){
   required(typeof t.taskId==='string'&&!prior.has(t.taskId)&&['SCAFFOLD','SECTION'].includes(t.kind)&&t.regionIds.length>0&&t.dependsOn.every(id=>prior.has(id)),'INVALID_TASK_DEPENDENCY');
   required(t.requiredRegionIds.length===t.regionIds.filter(id=>requiredIds.has(id)).length&&t.requiredRegionIds.every(id=>requiredIds.has(id)&&t.regionIds.includes(id))&&new Set(t.requiredRegionIds).size===t.requiredRegionIds.length,'REQUIRED_REGION_SCOPE_MISMATCH');
   for(const id of t.regionIds){required(ids.has(id)&&!owners.has(id),'INVALID_REGION_OWNERSHIP');owners.add(id)}
   prior.add(t.taskId);
  }
  required(owners.size===ids.size,'UNASSIGNED_REGION');
  await atomicWrite(journal,{schemaVersion:1,status:'IN_PROGRESS',design,plan,designSha256:await fileHash(design),planSha256:await fileHash(plan),completed:[],lastCapture:null});
  console.log('SECTION_PROGRESS_INITIALIZED');return;
 }
 const s=await load(journal);
 required(await fileHash(s.design)===s.designSha256&&await fileHash(s.plan)===s.planSha256,'FROZEN_PLAN_OR_DESIGN_CHANGED');
 const p=await load(s.plan),d=await load(s.design),done=new Map(s.completed.map(t=>[t.taskId,t]));
 if(op==='status'){console.log(JSON.stringify(s));return}
 if(op==='next'){
  required(s.status==='IN_PROGRESS','RUN_ALREADY_FINISHED');
  const t=p.tasks.find(x=>!done.has(x.taskId)&&x.dependsOn.every(id=>done.has(id)));
  console.log(JSON.stringify(t?{status:'NEXT_SECTION',task:t}:{status:'READY_FOR_FINAL_INTEGRATION'}));return;
 }
 required(s.status==='IN_PROGRESS','RUN_ALREADY_FINISHED');
 const df=await fs.realpath(cliArg('diff')),rf=await fs.realpath(cliArg('runtime')),mf=await fs.realpath(cliArg('mapping'));
 const q=await load(df),r=await load(rf),m=await load(mf);
 const [runtimeSha,mappingSha,diffSha]=await Promise.all([fileHash(rf),fileHash(mf),fileHash(df)]);
 required(q.status==='ISSUES_RECORDED'&&q.designSha256===s.designSha256&&q.runtimeSha256===runtimeSha&&q.mappingSha256===mappingSha&&m.designSha256===s.designSha256&&m.runtimeSha256===runtimeSha,'CAPTURE_EVIDENCE_BINDING_INVALID');
 required(r.status==='DOM_DISCOVERED'&&r.captureEnvironment==='REAL_APP_RUNTIME'&&r.coverageComplete===true&&!r.truncated&&!r.errors?.length&&!r.warnings?.length&&r.viewport?.width===d.frame.width&&r.viewport?.height===d.frame.height,'COMPLETE_REAL_APP_CAPTURE_REQUIRED');
 required(!s.lastCapture||s.lastCapture.route===r.route,'CAPTURE_ROUTE_CHANGED');
 required(!s.lastCapture||s.lastCapture.runtimeSha256!==runtimeSha,'NEW_CAPTURE_REQUIRED');
 required(typeof r.screenshotPath==='string'&&/^[a-f0-9]{64}$/i.test(r.screenshotSha256??''),'SCREENSHOT_PROOF_REQUIRED');
 await verifiedFile(path.dirname(rf),r.screenshotPath,r.screenshotSha256);
 const visible=new Set(q.mappedVisibleRegions??[]),obs=new Map((q.observations??[]).map(x=>[JSON.stringify([x.regionId,x.property]),x]));
 const priorChecks=s.completed.filter(x=>x.kind==='SECTION').flatMap(x=>x.confirmedProperties);
 const regressed=priorChecks.filter(x=>{
  const actual=obs.get(JSON.stringify([x.regionId,x.property]));
  return !actual||actual.match!==true||JSON.stringify(actual.expected)!==JSON.stringify(x.expected);
 });
 const blocking=q.issues.filter(i=>['P0','P1'].includes(i.severity)),unknown=q.unknown??[];
 const artifact={runtimeSha256:runtimeSha,mappingSha256:mappingSha,diffSha256:diffSha,screenshotSha256:r.screenshotSha256,route:r.route,diff:df,runtime:rf,mapping:mf};
 if(op==='final'){
  required(done.size===p.tasks.length,'UNFINISHED_TASKS');
  const absent=d.regions.filter(x=>x.required!==false&&!visible.has(x.id)).map(x=>x.id);
  const report={status:absent.length||blocking.length||unknown.length||regressed.length?'PARTIAL_INTEGRATION':'MEASURED_INTEGRATION_CLEAR_NEEDS_INDEPENDENT_REVIEW',absent,blocking,unknown,regressed,artifact};
  s.final=report;s.status=report.status;await atomicWrite(journal,s);console.log(JSON.stringify(report));if(s.status==='PARTIAL_INTEGRATION')process.exitCode=2;return;
 }
 const id=cliArg('task'),t=p.tasks.find(x=>x.taskId===id);
 required(t&&!done.has(id)&&t.dependsOn.every(dep=>done.has(dep)),'TASK_NOT_READY_OR_ALREADY_RECORDED');
 const scope=new Set(t.regionIds),absent=t.requiredRegionIds.filter(id=>!visible.has(id));
 const ownIssues=blocking.filter(x=>scope.has(x.regionId));
 const ownUnknown=unknown.filter(x=>scope.has(x.regionId));
 // A scaffold can reserve parent geometry before its descendants exist. Never certify its deferred style/size.
 const active=t.kind==='SCAFFOLD'?ownIssues.filter(x=>x.category==='STRUCTURE'):ownIssues;
 const activeUnknown=t.kind==='SCAFFOLD'?ownUnknown.filter(x=>x.property==='mapping'):ownUnknown;
 const partial=absent.length||active.length||activeUnknown.length||regressed.length;
 const reason=cliArg('partial-reason');
 const report={taskId:id,kind:t.kind,status:partial?'PARTIAL_CHECKPOINT':t.kind==='SCAFFOLD'?'PROVISIONAL_SCAFFOLD':'MEASURED_SECTION_CLEAR',
  absent,blocking:active,unknown:activeUnknown,regressed,deferredIssues:t.kind==='SCAFFOLD'?ownIssues.filter(x=>!active.includes(x)):[],
  integrationHints:t.integrationRegionIds,confirmedProperties:(q.observations??[]).filter(x=>scope.has(x.regionId)&&x.match===true&&t.kind==='SECTION'),
  artifact,partialReason:partial?reason??null:null};
 if(partial&&(!reason||!reason.trim())){console.log(JSON.stringify(report));process.exitCode=2;return}
 s.completed.push(report);s.lastCapture=artifact;await atomicWrite(journal,s);console.log(JSON.stringify(report));
});
