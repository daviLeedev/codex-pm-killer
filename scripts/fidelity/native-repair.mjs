#!/usr/bin/env node
/** Native coding agent checkpoint runner: no API key, adapter subprocess or model impersonation.
 * The agent reads a bounded request and writes a proposal JSON. This runner owns capture and verification.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildGraph} from './render-graph.mjs';
import {cliArg,load,fileHash,atomicWrite,required,withLock,sha256} from './core.mjs';
const command=process.argv[2],workspace=cliArg('workspace');
required(['init','next','submit','skip','recover','status'].includes(command)&&workspace,'Usage: native-repair.mjs init|next|submit|skip|recover|status --workspace PRIVATE_RUN [--config CONFIG] [--proposal PLAN]');
const root=path.resolve(workspace),dir=path.dirname(fileURLToPath(import.meta.url)),journal=path.join(root,'native-repair.json');
function call(script,args,allowed=[0]){
 const r=spawnSync(process.execPath,[path.join(dir,script),...args],{encoding:'utf8',timeout:90000,maxBuffer:8*1024*1024});
 required(allowed.includes(r.status),script+' failed: '+String(r.stderr||r.error||r.stdout).slice(-1500));
}
async function sourceHash(app){
 const rows=[];
 async function walk(folder){
  for(const e of (await fs.readdir(folder,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
   const p=path.join(folder,e.name);required(!e.isSymbolicLink(),'SOURCE_SYMLINK_NOT_SUPPORTED');
   if(e.isDirectory())await walk(p);else if(e.isFile())rows.push([path.relative(app,p),await fileHash(p)]);
  }
 }
 await walk(path.join(app,'src'));return sha256(Buffer.from(JSON.stringify(rows)));
}
async function capture(s,label){
 const c=s.config,folder=path.join(root,label);await fs.mkdir(folder,{recursive:false});
 required(await fileHash(c.design)===s.designSha256,'DESIGN_CHANGED');
 const started=performance.now(),runtime=path.join(folder,'runtime.json'),mapping=path.join(folder,'mapping.json'),diff=path.join(folder,'diff.json');
 const view=['--width',String(c.width),'--height',String(c.height)];
 call('discover-dom.mjs',['--url',c.url,...view,'--out',runtime]);
 call('match-regions.mjs',['--design',c.design,'--runtime',runtime,'--out',mapping],[0,2]);
 call('detect.mjs',['--design',c.design,'--runtime',runtime,'--mapping',mapping,'--out',diff]);
 let visual=null;
 if(c.reference){
  visual=path.join(folder,'visual-worklist.json');const actual=path.join(folder,(await load(runtime)).screenshotPath);
  const v=spawnSync(process.env.FIDELITY_PYTHON||'python3',[path.join(dir,'visual-worklist.py'),'--reference',c.reference,'--reference-sha256',c.referenceSha256,'--actual',actual,'--runtime',runtime,'--design',c.design,'--mapping',mapping,'--out',visual],{encoding:'utf8',timeout:60000});
  required(v.status===0,'VISUAL_WORKLIST_FAILED: '+String(v.stderr||v.error||v.stdout).slice(-1000));
 }
 return {runtime,mapping,diff,folder,visual,captureAnalysisMs:Math.round(performance.now()-started),sourceSha256:await sourceHash(c.appRoot)};
}
async function save(s){await atomicWrite(journal,s)}
await withLock(root,async()=>{
 if(command==='init'){
  try{await fs.access(journal);throw Error('RUN_EXISTS')}catch(e){if(e.code!=='ENOENT')throw e}
  const c=await load(cliArg('config'));
  required(c.schemaVersion===1&&Number.isInteger(c.maxAttempts)&&c.maxAttempts>=1&&c.maxAttempts<=30,'INVALID_CONFIG');
  for(const k of ['appRoot','design','census','evidenceRoot'])c[k]=await fs.realpath(c[k]);
  required(root!==c.appRoot&&!root.startsWith(path.join(c.appRoot,'src')+path.sep)&&root!==path.join(c.appRoot,'src'),'PRIVATE_WORKSPACE_OUTSIDE_SOURCE_REQUIRED');
  const design=await load(c.design);required(design.status==='VERIFIED_EVIDENCE_FILES','VERIFIED_INVENTORY_REQUIRED');
  c.width=design.frame.width;c.height=design.frame.height;
  if(c.reference){c.reference=await fs.realpath(c.reference);required(await fileHash(c.reference)===c.referenceSha256,'REFERENCE_HASH_MISMATCH')}
  const census=path.join(root,'coverage.json');
  call('coverage-census.mjs',['--census',c.census,'--design',c.design,'--evidence-root',c.evidenceRoot,'--out',census,...(c.fixtureOnly===true?['--fixture-only']:[])],[0,2]);
  const coverage=await load(census);
  const partial=coverage.status!=='CENSUS_RECONCILED';
  const incompleteOnly=Array.isArray(coverage.errors)&&coverage.errors.length>0&&coverage.errors.every(x=>x==='TWO_LAYER_PANEL_SWEEPS_REQUIRED'||/^(COLLAPSED_BRANCH|CHILDREN_NOT_OBSERVED|SWEEP_INCOMPLETE|SCROLL_BOUNDARY_NOT_OBSERVED):/.test(x));
  required(!partial||(c.allowObservedSubsetRepair===true&&incompleteOnly),'CENSUS_BLOCKED_INTEGRITY_OR_UNAPPROVED_SCOPE');
  let originalDesign=null,originalDesignSha256=null,graphUnresolved=0;
  if(c.semanticProjection===true){
   originalDesign=c.design;originalDesignSha256=await fileHash(originalDesign);
   const graph=buildGraph(design);graphUnresolved=graph.unresolvedSourceIds.length;
   c.design=path.join(root,'repair-projection.json');await atomicWrite(c.design,graph.projection);
  }
  const s={schemaVersion:1,status:'READY',config:c,originalDesign,originalDesignSha256,graphUnresolved,designSha256:await fileHash(c.design),coverageSha256:await fileHash(census),coverageStatus:partial||graphUnresolved?'OBSERVED_SUBSET_ONLY':'CENSUS_RECONCILED',attempts:[],tried:[],pending:null,usage:'NATIVE_HOST_NOT_API_METERED'};
  await save(s);console.log(JSON.stringify({status:s.status,coverage:s.coverageStatus}));return;
 }
 const s=await load(journal),c=s.config;
 if(command==='status'){console.log(JSON.stringify(s));return}
 required((!s.originalDesign||await fileHash(s.originalDesign)===s.originalDesignSha256)&&await fileHash(c.design)===s.designSha256&&await fileHash(path.join(root,'coverage.json'))===s.coverageSha256,'INPUT_EVIDENCE_CHANGED');
 if(command==='recover'){
  required(s.pending?.phase==='TRANSACTION','NO_PENDING_TRANSACTION');
  const tx=s.pending.tx;const t=await load(path.join(tx,'transaction.json'));
  if(t.status==='OPEN')call('patch-transaction.mjs',['recover','--app-root',c.appRoot,'--tx-dir',tx]);
  else required(['ACCEPTED','REVERTED','RECOVERED_ROLLBACK','RECOVERED_NO_CHANGE'].includes(t.status),'UNKNOWN_TX_STATE');
  s.attempts.push({clusterId:s.pending.clusterId,status:'INTERRUPTED_RECAPTURE_REQUIRED',transactionStatus:t.status});s.pending=null;s.status='READY';await save(s);return;
 }
 if(command==='next'){
  required(!s.pending&&s.status==='READY','PENDING_OR_FINISHED');
  if(s.attempts.length>=c.maxAttempts){s.status='PARTIAL_ATTEMPT_LIMIT';await save(s);console.log(s.status);return}
  const step=s.attempts.length+1,b=await capture(s,'before-'+step),d=await load(b.diff);
  const blocking=d.issues.filter(i=>['P0','P1'].includes(i.severity));
  if(!blocking.length){s.status=s.coverageStatus!=='CENSUS_RECONCILED'||d.unknown.length?'PARTIAL_OBSERVED_SCOPE':'TARGETS_CLEARED_NEEDS_INDEPENDENT_REVIEW';s.lastDiff=b.diff;s.lastVisualWorklist=b.visual;await save(s);console.log(s.status);return}
  const trace=path.join(b.folder,'trace.json'),clusters=path.join(b.folder,'clusters.json');
  call('trace-css.mjs',['--url',c.url,'--issues',b.diff,'--project-root',c.appRoot,'--width',String(c.width),'--height',String(c.height),'--out',trace],[0,2]);
  call('cause-clusters.mjs',['--issues',b.diff,'--trace',trace,'--out',clusters]);
  const list=(await load(clusters)).clusters;
  const visual=b.visual?await load(b.visual):null,visualById=new Map((visual?.regions??[]).map(x=>[x.regionId,x]));
  const score=x=>Math.max(0,...x.affectedRegionIds.map(id=>visualById.get(id)?.meanAbsRgb??0));
  list.sort((a,b)=>Number(a.severity.slice(1))-Number(b.severity.slice(1))||b.issueIds.length-a.issueIds.length||score(b)-score(a));
  const cluster=list.find(x=>!s.tried.includes(x.clusterId));
  if(!cluster){s.status='PARTIAL_NO_UNTRIED_CLUSTERS';await save(s);console.log(s.status);return}
  const issues=blocking.filter(i=>cluster.issueIds.includes(i.issueId));
  const request=path.join(b.folder,'request.json');
  await atomicWrite(request,{schemaVersion:1,attempt:step,cluster,issues,visualHints:(visual?.regions??[]).filter(x=>cluster.affectedRegionIds.includes(x.regionId)).slice(0,3),sourceSha256:b.sourceSha256,
   policy:'Native agent must return ONE scoped CSS declaration patch. Do not edit src directly. Read relevant source only. Use skip for unsupported issues. No hidden Gold.'});
  s.pending={phase:'PROPOSAL',step,clusterId:cluster.clusterId,issueIds:cluster.issueIds,before:b,request,requestSha256:await fileHash(request)};await save(s);
  console.log(JSON.stringify({status:'NEEDS_NATIVE_AGENT_PROPOSAL',request,attempt:step}));return;
 }
 const p=s.pending;
 required(p?.phase==='PROPOSAL'&&await fileHash(p.request)===p.requestSha256,'PENDING_REQUEST_REQUIRED');
 required(await sourceHash(c.appRoot)===p.before.sourceSha256,'SOURCE_CHANGED_OUTSIDE_TRANSACTION');
 if(command==='skip'){
  s.attempts.push({clusterId:p.clusterId,status:'SKIPPED',reason:cliArg('reason','UNSUPPORTED')});s.tried.push(p.clusterId);s.pending=null;await save(s);return;
 }
 const proposal=await load(cliArg('proposal'));
 required(Array.isArray(proposal.issueIds)&&proposal.issueIds.length>0&&new Set(proposal.issueIds).size===proposal.issueIds.length&&proposal.issueIds.every(i=>p.issueIds.includes(i)),'PATCH_OUTSIDE_CLUSTER');
 required(proposal.kind!=='STATIC_TEMPLATE_INSERT','NATIVE_CHECKPOINT_CURRENTLY_CSS_ONLY');
 const plan={...proposal,schemaVersion:1,patchId:'native-'+p.step,verificationContract:'EXPLICIT_PROPERTY_MATCH'};
 const planPath=path.join(p.before.folder,'plan.json'),receipt=path.join(p.before.folder,'receipt.json'),tx=path.join(p.before.folder,'tx');
 await atomicWrite(planPath,plan);p.phase='TRANSACTION';p.tx=tx;await save(s);
 try{
  call('patch-transaction.mjs',['apply','--app-root',c.appRoot,'--tx-dir',tx,'--plan',planPath,'--out',receipt]);
  const after=await capture(s,'after-'+p.step),before=await load(p.before.diff);
  const scope=path.join(p.before.folder,'scope.json'),inputs=path.join(p.before.folder,'verification.json'),verdictPath=path.join(p.before.folder,'verdict.json');
  await atomicWrite(scope,{schemaVersion:1,viewport:{width:c.width,height:c.height},fullPage:true,requiredRegionIds:[...new Set([...before.mappedVisibleRegions,...before.issues.filter(i=>plan.issueIds.includes(i.issueId)).map(i=>i.regionId)])]});
  await atomicWrite(inputs,{beforeDiff:p.before.diff,afterDiff:after.diff,beforeRuntime:p.before.runtime,afterRuntime:after.runtime,scope,patchReceipt:receipt});
  call('patch-transaction.mjs',['finalize','--app-root',c.appRoot,'--tx-dir',tx,'--verification',inputs,'--out',verdictPath]);
  const verdict=await load(verdictPath);
  s.attempts.push({clusterId:p.clusterId,status:verdict.status,resolved:verdict.resolvedIssueIds,rollbackCompleted:verdict.rollbackCompleted,beforeCaptureMs:p.before.captureAnalysisMs,afterCaptureMs:after.captureAnalysisMs,visualBefore:p.before.visual,visualAfter:after.visual});
  if(verdict.status==='ACCEPT')s.tried=[];else s.tried.push(p.clusterId);
  s.pending=null;s.lastDiff=verdict.status==='ACCEPT'?after.diff:p.before.diff;s.lastVisualWorklist=verdict.status==='ACCEPT'?after.visual:p.before.visual;await save(s);console.log(JSON.stringify({status:verdict.status,verdict:verdictPath}));
 }catch(e){
  // Preserve journal; never fabricate a verdict. Attempt byte-safe rollback if the transaction opened.
  let t;try{t=await load(path.join(tx,'transaction.json'))}catch(err){if(err.code!=='ENOENT')throw err}
  if(t?.status==='OPEN')call('patch-transaction.mjs',['recover','--app-root',c.appRoot,'--tx-dir',tx]);
  s.attempts.push({clusterId:p.clusterId,status:'EXECUTION_FAILED',reason:String(e.message).slice(0,1500)});s.tried.push(p.clusterId);s.pending=null;await save(s);throw e;
 }
});
