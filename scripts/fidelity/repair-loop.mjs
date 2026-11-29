#!/usr/bin/env node
/** Provider-neutral host proposal loop. Executes real browser tools; the trusted adapter supplies candidate patches only.
 * Adapter is local executable code, NOT a sandbox. This runner has no model/API credential or billing integration.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {cliArg,load,fileHash,atomicWrite,required,withLock,sha256} from './core.mjs';
const designPath=cliArg('design'),censusPath=cliArg('census'),evidenceRoot=cliArg('evidence-root'),url=cliArg('url'),appRoot=cliArg('app-root'),workspace=cliArg('workspace'),adapterPath=cliArg('adapter');
const limit=Number(cliArg('max-iterations','8'));
required(designPath&&censusPath&&evidenceRoot&&url&&appRoot&&workspace&&adapterPath,'Usage: repair-loop.mjs --design FILE --census FILE --evidence-root DIR --url LOCAL_URL --app-root APP --workspace PRIVATE_RUN --adapter TRUSTED_LOCAL_MODULE [--max-iterations 8] [--allow-static-structure]');
required(Number.isInteger(limit)&&limit>=1&&limit<=30,'INVALID_ITERATION_LIMIT');
const app=await fs.realpath(appRoot),root=path.resolve(workspace),dir=path.dirname(fileURLToPath(import.meta.url)),journal=path.join(root,'repair-run.json');
required(root!==app&&!root.startsWith(path.join(app,'src')+path.sep)&&root!==path.join(app,'src'),'WORKSPACE_MUST_NOT_BE_APP_SOURCE');
const design=await load(designPath),designHash=await fileHash(designPath);
required(design.status==='VERIFIED_EVIDENCE_FILES','VERIFIED_INVENTORY_REQUIRED');
const width=String(design.frame.width),height=String(design.frame.height);
const adapter=(await import(pathToFileURL(await fs.realpath(adapterPath)).href)).default;
required(adapter&&typeof adapter.propose==='function','HOST_PROPOSAL_ADAPTER_REQUIRED');
const source=path.join(app,'src');
async function treeHash(){
 const rows=[];
 async function walk(folder){
  for(const e of (await fs.readdir(folder,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
   const full=path.join(folder,e.name);
   required(!e.isSymbolicLink(),'SOURCE_TREE_SYMLINK_NOT_SUPPORTED');
   if(e.isDirectory())await walk(full);
   else if(e.isFile())rows.push([path.relative(source,full),await fileHash(full)]);
  }
 }
 await walk(source);return sha256(Buffer.from(JSON.stringify(rows)));
}
function call(script,args,allowed=[0]){
 const r=spawnSync(process.execPath,[path.join(dir,script),...args],{encoding:'utf8',timeout:90000,maxBuffer:8*1024*1024});
 if(!allowed.includes(r.status))throw Error(script+' FAILED: '+String(r.stderr||r.error||r.stdout).slice(-1500));
 return r;
}
async function capture(name){
 required(await fileHash(designPath)===designHash,'OBSERVED_DESIGN_CHANGED_DURING_RUN');
 const folder=path.join(root,name);await fs.mkdir(folder,{recursive:true});
 const runtime=path.join(folder,'runtime.json'),mapping=path.join(folder,'mapping.json'),diff=path.join(folder,'diff.json');
 call('discover-dom.mjs',['--url',url,'--width',width,'--height',height,'--out',runtime]);
 call('match-regions.mjs',['--design',designPath,'--runtime',runtime,'--out',mapping],[0,2]);
 call('detect.mjs',['--design',designPath,'--runtime',runtime,'--mapping',mapping,'--out',diff]);
 return {folder,runtime,mapping,diff,data:await load(diff)};
}
async function run(){
 try{await fs.access(journal);throw Error('RUN_EXISTS_USE_NEW_WORKSPACE_OR_MANUAL_RECOVERY')}catch(e){if(e.code!=='ENOENT')throw e}
 const state={schemaVersion:1,status:'RUNNING',designSha256:designHash,iterationLimit:limit,attempts:[],adapterMode:'TRUSTED_HOST_PROPOSALS',billing:'HOST_ONLY_NOT_ENFORCED_BY_THIS_RUNNER',startedAt:new Date().toISOString()};
 const save=()=>atomicWrite(journal,state);
 await save();
 let current=null,openTx=null;
 const tried=new Set();
 try{
  const censusOut=path.join(root,'coverage-census.json');
  call('coverage-census.mjs',['--census',censusPath,'--design',designPath,'--evidence-root',evidenceRoot,'--out',censusOut,...(process.argv.includes('--fixture-only')?['--fixture-only']:[])]);
  const coverage=await load(censusOut);
  required(coverage.status==='CENSUS_RECONCILED'&&coverage.designSha256===designHash,'RECONCILED_VISIBLE_LAYER_CENSUS_REQUIRED');
  state.fixtureOnly=coverage.fixtureOnly;state.coverageSha256=await fileHash(censusOut);await save();
  current=await capture('initial');
  for(let step=0;step<limit;step++){
   const blocking=current.data.issues.filter(i=>['P0','P1'].includes(i.severity));
   if(!blocking.length){state.status=current.data.unknown.length?'PARTIAL_UNVERIFIED_PROPERTIES':'REPAIR_TARGETS_CLEARED_NEEDS_INDEPENDENT_REVIEW';break}
   const trace=path.join(current.folder,'trace.json'),clustersPath=path.join(current.folder,'clusters.json');
   call('trace-css.mjs',['--url',url,'--issues',current.diff,'--project-root',app,'--width',width,'--height',height,'--out',trace],[0,2]);
   call('cause-clusters.mjs',['--issues',current.diff,'--trace',trace,'--out',clustersPath]);
   const clusters=await load(clustersPath);
   const cluster=clusters.clusters.find(x=>!tried.has(x.clusterId));
   if(!cluster){state.status='PARTIAL_NO_UNTRIED_REPAIR_HYPOTHESIS';break}
   const stepDir=path.join(root,'attempt-'+(step+1));await fs.mkdir(stepDir,{recursive:true});
   const selected=blocking.filter(i=>cluster.issueIds.includes(i.issueId));
   const regionIds=new Set(cluster.affectedRegionIds);
   for(const i of selected){const region=design.regions.find(x=>x.id===i.regionId);if(region?.parentId)regionIds.add(region.parentId)}
   const snapshot=await treeHash();
   state.pending={step:step+1,clusterId:cluster.clusterId,sourceTreeSha256:snapshot,phase:'PROPOSAL'};await save();
   const riskQuery=selected.map(i=>[i.category,i.comparison?.property].join(' ')).join(' ');
   const k=spawnSync(process.execPath,[path.resolve(dir,'../find-relevant-patterns.mjs'),'--query',riskQuery,'--top','6'],{encoding:'utf8',timeout:10000});
   const knowledge=k.status===0?JSON.parse(k.stdout).results.filter(p=>['VERIFIED','HEURISTIC'].includes(p.status)).map(p=>({id:p.id,status:p.status,checks:p.checks,requiredEvidence:p.requiredEvidence})):[];
   await atomicWrite(path.join(stepDir,'knowledge-risk-hints.json'),{schemaVersion:1,knowledge,policy:'Advisory only; current design and runtime evidence are authoritative. No automatic promotion.'});
   const proposal=await adapter.propose({appRoot:app,cluster,issues:selected,knowledgeRiskHints:knowledge,regions:design.regions.filter(r=>regionIds.has(r.id)),
    mapping:(await load(current.mapping)).mappings.filter(m=>regionIds.has(m.regionId)),attempt:step+1,
    previousAttempts:state.attempts.map(a=>({clusterId:a.clusterId,status:a.status,reason:a.reason}))});
   required(await treeHash()===snapshot,'ADAPTER_CHANGED_APP_SOURCE_OUTSIDE_TRANSACTION');
   if(!proposal){tried.add(cluster.clusterId);state.attempts.push({clusterId:cluster.clusterId,status:'SKIPPED',reason:'NO_PROPOSAL'});state.pending=null;await save();continue}
   const plan={...proposal,schemaVersion:1,patchId:'repair-'+(step+1),verificationContract:'EXPLICIT_PROPERTY_MATCH'};
   required(Array.isArray(plan.issueIds)&&plan.issueIds.length>0&&new Set(plan.issueIds).size===plan.issueIds.length&&plan.issueIds.every(id=>cluster.issueIds.includes(id)),'PROPOSAL_OUTSIDE_SELECTED_CLUSTER');
   if(plan.kind==='STATIC_TEMPLATE_INSERT'){
    required(process.argv.includes('--allow-static-structure')&&plan.issueIds.length===1,'STATIC_STRUCTURE_REPAIR_REQUIRES_HOST_OPT_IN');
    const issue=selected.find(i=>i.issueId===plan.issueIds[0]),region=design.regions.find(r=>r.id===issue?.regionId);
    required(issue?.comparison?.property==='element_present'&&region?.role==='text'&&typeof region.text==='string'&&region.text.length>0,'ONLY_MISSING_STATIC_TEXT_REGION_SUPPORTED');
    required(['span','p','strong','small'].some(tag=>plan.insertedMarkup==='<'+tag+' data-design-qa="'+region.id+'">'+region.text+'</'+tag+'>'),'INSERTED_NODE_MUST_MATCH_OBSERVED_ID_AND_TEXT');
   }
   const planPath=path.join(stepDir,'plan.json'),receipt=path.join(stepDir,'receipt.json'),tx=path.join(stepDir,'tx');
   await atomicWrite(planPath,plan);openTx=tx;
   state.pending.phase='PATCH_TRANSACTION';state.pending.tx=tx;await save();
   const flags=plan.kind==='STATIC_TEMPLATE_INSERT'?['--allow-static-structure']:[];
   call('patch-transaction.mjs',['apply','--app-root',app,'--tx-dir',tx,'--plan',planPath,'--out',receipt,...flags]);
   const after=await capture('candidate-'+(step+1));
   const scope=path.join(stepDir,'scope.json'),inputs=path.join(stepDir,'verification.json'),verdictPath=path.join(stepDir,'verdict.json');
   await atomicWrite(scope,{schemaVersion:1,viewport:{width:Number(width),height:Number(height)},fullPage:true,requiredRegionIds:[...new Set([...current.data.mappedVisibleRegions,...selected.filter(i=>plan.issueIds.includes(i.issueId)).map(i=>i.regionId)])]});
   await atomicWrite(inputs,{beforeDiff:current.diff,afterDiff:after.diff,beforeRuntime:current.runtime,afterRuntime:after.runtime,scope,patchReceipt:receipt});
   call('patch-transaction.mjs',['finalize','--app-root',app,'--tx-dir',tx,'--verification',inputs,'--out',verdictPath]);
   const verdict=await load(verdictPath);openTx=null;
   state.attempts.push({clusterId:cluster.clusterId,status:verdict.status,reason:verdict.errors??[],resolved:verdict.resolvedIssueIds??[],rollbackCompleted:verdict.rollbackCompleted});
   if(verdict.status==='ACCEPT'){current=after;tried.clear()}else{tried.add(cluster.clusterId);current=await capture('rollback-'+(step+1))}
   state.pending=null;await save();
  }
  if(state.status==='RUNNING')state.status=current.data.issues.some(i=>['P0','P1'].includes(i.severity))?'PARTIAL_ITERATION_LIMIT':current.data.unknown.length?'PARTIAL_UNVERIFIED_PROPERTIES':'REPAIR_TARGETS_CLEARED_NEEDS_INDEPENDENT_REVIEW';
 }catch(e){
  state.status='PARTIAL_EXECUTION_ERROR';state.error=String(e.message);
  if(openTx){
   try{const txState=await load(path.join(openTx,'transaction.json'));if(txState.status==='OPEN')call('patch-transaction.mjs',['recover','--app-root',app,'--tx-dir',openTx]);state.recovery='TRANSACTION_CHECKED'}
   catch(recovery){state.recovery='MANUAL_RECOVERY_REQUIRED: '+recovery.message}
  }
 }finally{
  state.finalDiff=current?.diff??null;state.remainingBlocking=current?.data.issues.filter(i=>['P0','P1'].includes(i.severity)).length??null;
  state.finishedAt=new Date().toISOString();await save();console.log(JSON.stringify(state));
 }
 if(state.status!=='REPAIR_TARGETS_CLEARED_NEEDS_INDEPENDENT_REVIEW')process.exitCode=2;
}
await withLock(root,run);
