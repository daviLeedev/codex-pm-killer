#!/usr/bin/env node
/** Host-driven runtime: owns subprocess sequencing and evidence; does not spawn a model. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {cliArg,load,fileHash,atomicWrite,required,withLock,sha256} from '../fidelity/core.mjs';
import {buildGraph,planProperties,planWork,evaluateProperties} from '../fidelity/render-graph.mjs';
const op=process.argv[2],rootArg=cliArg('workspace');
required(rootArg&&['init','next','submit','status','finish','recover','analyze'].includes(op),'Usage: node scripts/runtime/pmk.mjs init|next|submit|status|finish|recover|analyze --workspace PRIVATE [--config FILE]');
const root=path.resolve(rootArg),journal=path.join(root,'pmk-state.json'),dir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../fidelity');
const print=x=>console.log(JSON.stringify(x));
const save=s=>atomicWrite(journal,s);
async function sourceHash(app){
 const rows=[];
 async function walk(p){
  for(const e of (await fs.readdir(p,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
   const q=path.join(p,e.name);
   required(!e.isSymbolicLink(),'SOURCE_SYMLINK_NOT_SUPPORTED');
   if(e.isDirectory())await walk(q);else if(e.isFile())rows.push([path.relative(app,q).split(path.sep).join('/'),await fileHash(q)]);
  }
 }
 for(const n of ['src','public']){const p=path.join(app,n);try{await fs.access(p)}catch(e){if(e.code==='ENOENT')continue;throw e}await walk(p)}
 for(const n of ['index.html','package.json','vite.config.ts','vite.config.js','vite.config.mjs']){try{rows.push([n,await fileHash(path.join(app,n))])}catch(e){if(e.code!=='ENOENT')throw e}}
 return sha256(Buffer.from(JSON.stringify(rows)));
}
async function run(s,script,args,allowed=[0],python=false){
 const startedAt=new Date().toISOString(),start=performance.now();
 const r=spawnSync(python?(process.env.FIDELITY_PYTHON||(process.platform==='win32'?'python':'python3')):process.execPath,[path.join(dir,script),...args],{cwd:s.config.appRoot,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024});
 const event={script,args,startedAt,elapsedMs:Math.round(performance.now()-start),exitCode:r.status,stdout:(r.stdout??'').slice(-4000),stderr:(r.stderr??'').slice(-4000),error:r.error?.message??null};
 await fs.mkdir(path.join(root,'events'),{recursive:true});
 await atomicWrite(path.join(root,'events',randomUUID()+'.json'),event);
 required(allowed.includes(r.status),script+' FAILED: '+(event.stderr||event.error||event.stdout));
 return event;
}
async function analyze(d,out){
 const graph=buildGraph(await load(d));graph.designSha256=await fileHash(d);
 const g=path.join(out,'render-graph.json'),p=path.join(out,'projection.json'),q=path.join(out,'properties.json'),t=path.join(out,'region-plan.json');
 await atomicWrite(g,graph);await atomicWrite(p,graph.projection);
 const properties=planProperties(graph);properties.designSha256=graph.designSha256;await atomicWrite(q,properties);
 const plan=planWork(await load(d),graph,Number(cliArg('max-cost','16')));plan.designSha256=await fileHash(p);await atomicWrite(t,plan);
 return {graph:g,projection:p,properties:q,plan:t,coverage:graph.coverage,propertyCounts:properties.counts,tasks:plan.tasks.length,repeated:plan.repeatedComponentCandidates.length};
}
async function checkInputs(s){
 for(const [p,h] of Object.entries(s.frozen??{}))required(await fileHash(p)===h,'FROZEN_INPUT_CHANGED:'+p);
}
async function capture(s){
 const f=path.join(root,'captures',randomUUID());await fs.mkdir(f,{recursive:true});
 const runtime=path.join(f,'runtime.json'),mapping=path.join(f,'mapping.json'),diff=path.join(f,'diff.json'),design=s.analysis.projection;
 const d=await load(design),sourceBefore=await sourceHash(s.config.appRoot);
 await run(s,'discover-dom.mjs',['--url',s.config.url,'--width',String(d.frame.width),'--height',String(d.frame.height),'--out',runtime]);
 await run(s,'match-regions.mjs',['--design',design,'--runtime',runtime,'--out',mapping],[0,2]);
 await run(s,'detect.mjs',['--design',design,'--runtime',runtime,'--mapping',mapping,'--out',diff]);
 const r=await load(runtime),q=await load(diff),sourceAfter=await sourceHash(s.config.appRoot);
 required(sourceBefore===sourceAfter,'SOURCE_CHANGED_DURING_CAPTURE');
 required(r.captureEnvironment==='REAL_APP_RUNTIME'&&r.coverageComplete===true&&q.runtimeSha256===await fileHash(runtime)&&q.designSha256===await fileHash(design)&&q.mappingSha256===await fileHash(mapping),'CAPTURE_BINDING_INVALID');
 const screenshot=path.join(f,r.screenshotPath);required(await fileHash(screenshot)===r.screenshotSha256,'SCREENSHOT_CHANGED');
 const property=evaluateProperties(await load(s.analysis.properties),q);
 const propertyPath=path.join(f,'property-coverage.json');await atomicWrite(propertyPath,property);
 let visual=null;
 if(s.config.reference){
  visual=path.join(f,'visual.json');
  await run(s,'visual-worklist.py',['--reference',s.config.reference,'--reference-sha256',s.config.referenceSha256,'--actual',screenshot,'--runtime',runtime,'--design',design,'--mapping',mapping,'--out',visual],[0],true);
 }
 return {runtime,mapping,diff,propertyPath,visual,screenshotSha256:r.screenshotSha256,sourceSha256:sourceAfter,runtimeSha256:await fileHash(runtime),diffSha256:await fileHash(diff),counts:property.counts,issues:q.issues.length};
}
function regression(prior,q){
 const o=new Map((q.observations??[]).map(x=>[JSON.stringify([x.regionId,x.property]),x]));
 return prior.filter(x=>{const a=o.get(JSON.stringify([x.regionId,x.property]));return !a||a.match!==true||JSON.stringify(a.expected)!==JSON.stringify(x.expected)});
}
await withLock(root,async()=>{
 if(op==='analyze'){
  try{await fs.access(journal);throw Error('USE_SEPARATE_ANALYSIS_WORKSPACE')}catch(e){if(e.code!=='ENOENT')throw e}
  const d=await fs.realpath(cliArg('design'));print(await analyze(d,root));return;
 }
 if(op==='init'){
  try{await fs.access(journal);throw Error('RUN_EXISTS')}catch(e){if(e.code!=='ENOENT')throw e}
  const c=await load(cliArg('config'));required(c.schemaVersion===1&&typeof c.url==='string','CONFIG_REQUIRED');
  c.appRoot=await fs.realpath(c.appRoot);c.evidenceRoot=await fs.realpath(c.evidenceRoot);
  const u=new URL(c.url);required(['localhost','127.0.0.1','[::1]'].includes(u.hostname)&&['http:','https:'].includes(u.protocol),'LOCAL_APP_ONLY');
  required(root!==c.appRoot&&!root.startsWith(path.join(c.appRoot,'src')+path.sep)&&root!==path.join(c.appRoot,'src')&&!root.startsWith(path.join(c.appRoot,'public')+path.sep),'WORKSPACE_OUTSIDE_RENDERED_SOURCE_REQUIRED');
  if(c.reference){c.reference=await fs.realpath(c.reference);required(await fileHash(c.reference)===c.referenceSha256,'REFERENCE_HASH_MISMATCH')}
  const s={schemaVersion:1,version:'6.4.8',stage:'INSPECT',config:c,createdAt:new Date().toISOString(),completed:[],pending:null,prior:[],lastCapture:null,frozen:{},initialSourceSha256:await sourceHash(c.appRoot)};
  await save(s);print({status:'READY',next:'inspect actual Figma UI; submit --action inspect --inventory FILE --census FILE'});return;
 }
 const s=await load(journal);await checkInputs(s);
 if(op==='status'){print({stage:s.stage,completed:s.completed,pending:s.pending,analysis:s.analysis,lastCapture:s.lastCapture,repair:s.repair,final:s.final});return}
 const action=cliArg('action'),reason=cliArg('partial-reason');
 if(op==='recover'){
  required(s.stage==='REPAIR','NO_RUNTIME_REPAIR_TO_RECOVER');
  print(await run(s,'native-repair.mjs',['recover','--workspace',s.repair]));return;
 }
 if(op==='next'){
  if(s.stage==='INSPECT'){print({stage:s.stage,action:'submit inspect',required:['inventory','census']});return}
  if(s.stage==='PLAN_REVIEW'){
   const p=await load(s.analysis.properties);
   print({stage:s.stage,counts:p.counts,unresolvedGroups:p.unresolvedGroups.map(g=>({unitId:g.unitId,count:g.sourceIds.length})),inspectionQueue:p.obligations.filter(x=>x.status==='NEEDS_INSPECTION').slice(0,25),fullQueue:s.analysis.properties,next:'reinspect and submit inspect, or submit plan with explicit partial reason'});return;
  }
  if(s.stage==='ASSETS'){print({stage:s.stage,design:s.design,designSha256:await fileHash(s.design),next:'submit assets with --manifest and --asset-root; use authorized exports'});return}
  if(s.stage==='IMPLEMENT'){
   const p=await load(s.analysis.plan),done=new Set(s.completed.flatMap(x=>x.taskIds));
   const task=p.tasks.find(t=>!done.has(t.taskId)&&t.dependsOn.every(id=>done.has(id)));
   if(!task){s.stage='REPAIR_READY';await save(s);print({stage:s.stage,next:'submit repair-start, or finish with explicit limitations'});return}
   if(!s.pending){s.pending={taskId:task.taskId,beforeSourceSha256:await sourceHash(s.config.appRoot),startedAt:new Date().toISOString()};await save(s)}
   const g=await load(s.analysis.graph),props=await load(s.analysis.properties),ids=new Set(task.regionIds);
   print({stage:s.stage,task,regions:g.units.filter(u=>ids.has(u.id)).map(u=>u.region),missingProperties:props.obligations.filter(x=>ids.has(x.unitId)&&x.status==='NEEDS_INSPECTION').map(x=>({unitId:x.unitId,property:x.property})),next:'implement this task; submit checkpoint'});return;
  }
  if(s.stage==='REPAIR'){
   const n=await load(path.join(s.repair,'native-repair.json'));
   if(n.pending){print({stage:s.stage,pending:n.pending,next:'submit repair-proposal or repair-skip'});return}
   if(n.status!=='READY'){print({stage:s.stage,status:n.status,next:'finish'});return}
   print(await run(s,'native-repair.mjs',['next','--workspace',s.repair],[0,2]));return;
  }
  print({stage:s.stage,next:s.stage==='REPAIR_READY'?'submit repair-start or finish':'status'});return;
 }
 if(op==='finish'){
  required(['IMPLEMENT','REPAIR_READY','REPAIR'].includes(s.stage),'INVALID_FINISH_STAGE');
  if(s.stage==='REPAIR'){const n=await load(path.join(s.repair,'native-repair.json'));required(!n.pending,'RECOVER_OR_RESOLVE_PENDING_REPAIR_FIRST')}
  const a=await capture(s),q=await load(a.diff),p=await load(a.propertyPath),plan=await load(s.analysis.plan),done=new Set(s.completed.flatMap(x=>x.taskIds));
  const absent=(await load(s.analysis.projection)).requiredRegionIds.filter(id=>!q.mappedVisibleRegions.includes(id));
  const regressed=regression(s.prior,q),unfinished=plan.tasks.filter(t=>!done.has(t.taskId)).map(t=>t.taskId);
  const reasons=[...absent.length?['REQUIRED_UNITS_MISSING']:[],...regressed.length?['PRIOR_PROPERTIES_REGRESSED']:[],...unfinished.length?['UNFINISHED_TASKS']:[],...p.status==='PARTIAL_PROPERTY_COVERAGE'?['PROPERTY_OR_LAYER_COVERAGE_PARTIAL']:[],...q.issues.some(i=>['P0','P1'].includes(i.severity))?['OPEN_BLOCKING_ISSUES']:[],...s.censusStatus!=='CENSUS_RECONCILED'?['CENSUS_PARTIAL']:[],...s.assetStatus==='NOT_REQUIRED'||s.assetStatus==='ASSET_BYTES_READY_NEEDS_RUNTIME_QA'?[]:['ASSET_INTAKE_PARTIAL']];
  s.final={fixtureOnly:s.config.fixtureOnly===true,status:reasons.length?'PARTIAL':'MEASURED_SCOPE_CLEAR_NEEDS_INDEPENDENT_REVIEW',reasons,absent,regressed,unfinished,artifact:a,independentReviewRequired:true,buildAndTypecheckRequired:true,visualAndAssetRuntimeReviewRequired:true};
  s.stage='FINISHED';await save(s);print(s.final);return;
 }
 required(op==='submit','INVALID_COMMAND');
 if(action==='inspect'){
  required(['INSPECT','PLAN_REVIEW'].includes(s.stage),'DESIGN_ALREADY_FROZEN');
  required(await sourceHash(s.config.appRoot)===s.initialSourceSha256,'SOURCE_CHANGED_BEFORE_PLAN');
  const f=path.join(root,'inspection',randomUUID());await fs.mkdir(f,{recursive:true});
  const raw=await fs.realpath(cliArg('inventory')),census=await fs.realpath(cliArg('census')),design=path.join(f,'design.json'),censusCopy=path.join(f,'census.json'),coverage=path.join(f,'coverage.json');
  const rawInput=await load(raw),rawCensus=await load(census);
  required(s.config.fixtureOnly===true?rawInput.synthetic===true&&rawCensus.synthetic===true:rawInput.synthetic!==true&&rawCensus.synthetic!==true,'FIXTURE_SCOPE_MISMATCH');
  await fs.copyFile(census,censusCopy);
  await run(s,'inventory.mjs',['--input',raw,'--evidence-root',s.config.evidenceRoot,'--out',design]);
  await run(s,'coverage-census.mjs',['--census',censusCopy,'--design',design,'--evidence-root',s.config.evidenceRoot,'--out',coverage,...(s.config.fixtureOnly===true?['--fixture-only']:[])],[0,2]);
  const c=await load(coverage);
  const incomplete=c.errors?.length&&c.errors.every(x=>x==='TWO_LAYER_PANEL_SWEEPS_REQUIRED'||/^(COLLAPSED_BRANCH|CHILDREN_NOT_OBSERVED|SWEEP_INCOMPLETE|SCROLL_BOUNDARY_NOT_OBSERVED):/.test(x));
  required(c.status==='CENSUS_RECONCILED'||incomplete,'CENSUS_INTEGRITY_FAILURE');
  s.design=design;s.census=censusCopy;s.censusStatus=c.status;s.analysis=await analyze(design,f);s.coverage=coverage;
  s.frozen={};for(const p of [design,censusCopy,coverage,s.analysis.graph,s.analysis.projection,s.analysis.properties,s.analysis.plan])s.frozen[p]=await fileHash(p);
  s.stage='PLAN_REVIEW';await save(s);print({stage:s.stage,analysis:s.analysis,censusStatus:s.censusStatus});return;
 }
 if(action==='plan'){
  required(s.stage==='PLAN_REVIEW'&&await sourceHash(s.config.appRoot)===s.initialSourceSha256,'PLAN_MUST_PRECEDE_IMPLEMENTATION');
  const p=await load(s.analysis.properties),d=await load(s.design);
  const partial=p.counts.needsInspection||p.counts.notExposed||p.unresolvedGroups.length||s.censusStatus!=='CENSUS_RECONCILED';
  required(!partial||reason?.trim(),'UNRESOLVED_OBSERVATIONS_REQUIRE_EXPLICIT_PARTIAL_REASON');
  s.planPartialReason=reason??null;
  const hasAssets=d.regions.some(r=>r.required!==false&&(['img','image','icon','logo','illustration'].includes(String(r.role).toLowerCase())||(r.assetKind&&!['none','NONE'].includes(r.assetKind))));
  s.assetStatus=hasAssets?'PENDING':'NOT_REQUIRED';s.stage=hasAssets?'ASSETS':'IMPLEMENT';await save(s);print({stage:s.stage,tasks:s.analysis.tasks});return;
 }
 if(action==='assets'){
  required(s.stage==='ASSETS','INVALID_ASSET_STAGE');
  const out=path.join(root,'pack-'+randomUUID()),manifest=await fs.realpath(cliArg('manifest')),assetRoot=await fs.realpath(cliArg('asset-root'));
  await run(s,'asset-intake.mjs',['--design',s.design,'--manifest',manifest,'--root',assetRoot,'--out-dir',out,...(s.config.fixtureOnly===true?['--fixture-only']:[])],[0,2]);
  const lock=path.join(out,'asset-lock.json'),a=await load(lock);
  required(a.status==='ASSET_BYTES_READY_NEEDS_RUNTIME_QA'||reason?.trim(),'PARTIAL_ASSETS_REQUIRE_REASON');
  s.assetStatus=a.status;s.assetPartialReason=reason??null;s.assetLock=lock;s.frozen[lock]=await fileHash(lock);
  s.stage='IMPLEMENT';await save(s);print({stage:s.stage,assetStatus:s.assetStatus,assetLock:lock});return;
 }
 if(action==='checkpoint'||action==='batch'){
  required(s.stage==='IMPLEMENT'&&s.pending,'CALL_NEXT_FIRST');
  const p=await load(s.analysis.plan),done=new Set(s.completed.flatMap(x=>x.taskIds));
  const tasks=action==='batch'?p.tasks.filter(t=>!done.has(t.taskId)):p.tasks.filter(t=>t.taskId===s.pending.taskId);
  const ids=new Set(tasks.flatMap(t=>t.regionIds)),a=await capture(s),q=await load(a.diff),property=await load(a.propertyPath);
  const regressed=regression(s.prior,q);
  const sections=new Set(tasks.filter(t=>t.kind==='SECTION').flatMap(t=>t.regionIds));
  const absent=tasks.flatMap(t=>t.requiredRegionIds).filter(id=>!q.mappedVisibleRegions.includes(id));
  const blocking=q.issues.filter(x=>ids.has(x.regionId)&&['P0','P1'].includes(x.severity)&&(sections.has(x.regionId)||x.category==='STRUCTURE'));
  const unresolved=property.rows.filter(x=>sections.has(x.unitId)&&x.evaluation==='NOT_EVALUABLE');
  const changed=a.sourceSha256!==s.pending.beforeSourceSha256,visualChanged=!!s.lastCapture&&a.screenshotSha256!==s.lastCapture.screenshotSha256;
  const partial=!!(absent.length||blocking.length||unresolved.length||regressed.length);
  const mode=action==='batch'||!changed?'BATCH_CAPTURED':!s.lastCapture?'FIRST_RENDER_OBSERVED':visualChanged?'INCREMENTAL_SOURCE_AND_RENDER_CHANGED':'SOURCE_CHANGED_NO_VISUAL_CHANGE';
  const record={taskIds:tasks.map(t=>t.taskId),mode,status:partial?'PARTIAL_CHECKPOINT':'MEASURED_CHECKPOINT',beforeSourceSha256:s.pending.beforeSourceSha256,sourceChanged:changed,visualChanged,absent,blocking,unresolvedCount:unresolved.length,regressed,artifact:a,partialReason:reason??null,startedAt:s.pending.startedAt,recordedAt:new Date().toISOString()};
  if(partial&&!reason?.trim()){print(record);process.exitCode=2;return}
  const matches=q.observations.filter(x=>sections.has(x.regionId)&&x.match===true);
  const priorMap=new Map(s.prior.map(x=>[JSON.stringify([x.regionId,x.property]),x]));
  for(const x of matches)priorMap.set(JSON.stringify([x.regionId,x.property]),x);
  s.prior=[...priorMap.values()];s.completed.push(record);s.pending=null;s.lastCapture=a;await save(s);print(record);return;
 }
 if(action==='repair-start'){
  required(s.stage==='REPAIR_READY','COMPLETE_OR_EXPLICITLY_BATCH_TASKS_FIRST');
  const repair=path.join(root,'repair'),config=path.join(root,'repair-config.json');
  await atomicWrite(config,{schemaVersion:1,appRoot:s.config.appRoot,evidenceRoot:s.config.evidenceRoot,url:s.config.url,design:s.design,census:s.census,maxAttempts:Number(cliArg('max-attempts','5')),allowObservedSubsetRepair:true,semanticProjection:true,fixtureOnly:s.config.fixtureOnly===true,...(s.config.reference?{reference:s.config.reference,referenceSha256:s.config.referenceSha256}:{})});
  await run(s,'native-repair.mjs',['init','--workspace',repair,'--config',config]);s.repair=repair;s.stage='REPAIR';await save(s);print({stage:s.stage,next:'next'});return;
 }
 if(action==='repair-proposal'||action==='repair-skip'){
  required(s.stage==='REPAIR','REPAIR_NOT_STARTED');
  const args=action==='repair-proposal'?['submit','--proposal',await fs.realpath(cliArg('proposal'))]:['skip','--reason',cliArg('reason','UNSUPPORTED')];
  print(await run(s,'native-repair.mjs',[...args,'--workspace',s.repair],[0,2]));return;
 }
 throw Error('UNKNOWN_SUBMISSION_ACTION');
});
