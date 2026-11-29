#!/usr/bin/env node
/** Design-diverse synthetic inventory tests; no claims of real Figma or agent performance. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),root=await fs.mkdtemp(path.join(os.tmpdir(),'pmk-region-plan-'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const json=async(p,x)=>fs.writeFile(p,JSON.stringify(x,null,2));
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
function cli(script,args,expected=0){
 const r=spawnSync(process.execPath,[path.join(repo,'scripts/fidelity',script),...args],{encoding:'utf8',timeout:20000,maxBuffer:2*1024*1024});
 assert.equal(r.status,expected,r.stdout+' '+r.stderr);return r;
}
function node(id,parentId,order,role,box,style={},extra={}){
 return {id,parentId,order,role,box,style,path:'arbitrary/'+id,required:true,source:'FIGMA_UI_MEASURED',...extra};
}
const box=(x,y,width,height)=>({x,y,width,height});
function inventory(regions,width=375,height=800){return {schemaVersion:1,status:'VERIFIED_EVIDENCE_FILES',frame:{id:regions[0].id,width,height},regions}}
const mobile=[node('r',null,0,'frame',box(0,0,375,800)),node('a','r',0,'region',box(0,0,375,80),{backgroundColor:'#fff'}),
 node('a1','a',0,'text',box(16,16,120,20),{},{text:'hello'}),node('b','r',1,'container',box(0,100,375,600),{gap:12})];
for(let i=0;i<8;i++){
 const id='k'+i,y=100+70*i;
 mobile.push(node(id,'b',i,'card',box(12,y,350,64),{backgroundColor:'#fff',gap:8}),
 node(id+'i',id,0,'img',box(20,y+4,56,56),{},{assetKind:'raster_or_svg_img'}),
 node(id+'t',id,1,'text',box(84,y+4,100,18),{},{text:'different '+i}));
}
const dash=[node('x',null,0,'frame',box(0,0,1280,800)),node('left','x',0,'navigation',box(0,0,200,800),{backgroundColor:'#ddd'}),
 node('l1','left',0,'button',box(10,10,180,30)),node('l2','left',1,'button',box(10,50,180,30)),
 node('right','x',1,'main',box(200,0,1080,800),{gap:16}),node('stats','right',0,'region',box(216,16,1048,100)),
 node('num','stats',0,'text',box(240,20,200,30),{},{text:'42'}),
 node('rows','right',1,'table',box(216,132,1048,600),{display:'grid'})];
for(let i=0;i<10;i++)dash.push(node('row'+i,'rows',i,'container',box(216,132+i*50,1048,50)),node('cell'+i,'row'+i,0,'text',box(230,135+i*50,100,20),{},{text:'row '+i}));
const form=[node('q',null,0,'frame',box(0,0,375,800)),node('wrapper','q',0,'group',null,{}, {required:false}),
 node('title','wrapper',0,'text',box(12,16,220,24),{},{text:'가입'}),
 node('input','wrapper',1,'textbox',box(12,60,350,44)),node('label','wrapper',2,'text',box(12,110,180,18),{},{text:'설명'}),
 node('submit','q',1,'button',box(12,700,350,50),{backgroundColor:'#0055aa'})];
try{
 const paths=[];
 for(const [name,design] of [['mobile',inventory(mobile)],['dashboard',inventory(dash,1280,800)],['form',inventory(form)]]){
  const f=path.join(root,name+'.json'),out=path.join(root,name+'-plan.json');await json(f,design);
  cli('region-planner.mjs',['--design',f,'--out',out,'--max-cost','18']);
  const p=await read(out),all=p.tasks.flatMap(t=>t.regionIds);
  assert.equal(new Set(all).size,design.regions.length);assert.equal(all.length,design.regions.length);
  assert.equal(p.coverage.requiredRegions,p.coverage.assignedRequiredRegions);
  assert(p.tasks.length>1);assert(p.tasks.every(t=>t.complexity<=18||t.regionIds.length===1));
  for(const t of p.tasks)assert(t.dependsOn.every(dep=>p.tasks.findIndex(x=>x.taskId===dep)<p.tasks.indexOf(t)));
  if(name==='mobile'){assert(p.repeatedComponentCandidates.some(x=>x.instanceRegionIds.length===8));assert(p.tasks.some(t=>t.kind==='SCAFFOLD'&&t.rootRegionIds.includes('b')))}
  if(name==='dashboard')assert(p.repeatedComponentCandidates.some(x=>x.instanceRegionIds.length===10));
  const shuffled={...design,regions:[...design.regions].reverse()},f2=path.join(root,name+'-shuffled.json'),o2=path.join(root,name+'-shuffled-plan.json');await json(f2,shuffled);
  cli('region-planner.mjs',['--design',f2,'--out',o2,'--max-cost','18']);const p2=await read(o2);
  assert.deepEqual(p.tasks,p2.tasks);
  paths.push({name,design:f,plan:out,tasks:p.tasks.length,regions:all.length,patterns:p.repeatedComponentCandidates.length});
 }
 const bad=path.join(root,'bad.json'),badOut=path.join(root,'bad-plan.json');
 await json(bad,inventory([node('r',null,0,'frame',box(0,0,375,800)),node('c','unknown',0,'text',null)]));
 cli('region-planner.mjs',['--design',bad,'--out',badOut],1);
 await json(bad,inventory([node('r',null,0,'frame',box(0,0,375,800)),node('a','b',0,'group',null),node('b','a',0,'group',null)]));
 cli('region-planner.mjs',['--design',bad,'--out',badOut],1);
 const f=paths[2],p=await read(f.plan),d=await read(f.design),workspace=path.join(root,'progress');
 const args=['--workspace',workspace],invoke=(op,extra=[],status=0)=>cli('section-progress.mjs',[op,...args,...extra],status);
 invoke('init',['--design',f.design,'--plan',f.plan]);
 // Contract-shaped fixtures, not real Chromium captures; browser proof tested in prior native QA suite.
 const runtime=path.join(root,'runtime.json'),mapping=path.join(root,'mapping.json'),diff=path.join(root,'diff.json'),screen=path.join(root,'capture.png');
 const designSha=sha(await fs.readFile(f.design));
 const requiredIds=d.regions.filter(r=>r.required!==false).map(r=>r.id);
 let seq=0;
 async function capture(visible,regressId=null){
  const screenshot=Buffer.from('synthetic evidence '+(++seq));await fs.writeFile(screen,screenshot);
  await json(runtime,{status:'DOM_DISCOVERED',captureEnvironment:'REAL_APP_RUNTIME',coverageComplete:true,viewport:{width:375,height:800},route:'http://localhost:5173',screenshotPath:'capture.png',screenshotSha256:sha(screenshot),seq});
  const runtimeSha=sha(await fs.readFile(runtime));
  await json(mapping,{designSha256:designSha,runtimeSha256:runtimeSha});
  await json(diff,{status:'ISSUES_RECORDED',designSha256:designSha,runtimeSha256:runtimeSha,mappingSha256:sha(await fs.readFile(mapping)),issues:regressId?[{regionId:regressId,issueId:regressId+'-WIDTH',severity:'P1',category:'GEOMETRY'}]:[],unknown:[],mappedVisibleRegions:visible,
   observations:visible.map(id=>({regionId:id,property:'width',expected:42,actual:id===regressId?43:42,match:id!==regressId}))});
 }
 const evidence=['--diff',diff,'--runtime',runtime,'--mapping',mapping];
 await capture(requiredIds);
 const dependent=p.tasks.find(t=>t.dependsOn.length);assert(dependent);
 invoke('record',['--task',dependent.taskId,...evidence],1);
 invoke('final',evidence,1);
 const first=p.tasks[0];await capture([]);invoke('record',['--task',first.taskId,...evidence],2);
 await capture(requiredIds);invoke('record',['--task',first.taskId,...evidence]);
 const next=p.tasks[1];await capture(requiredIds);invoke('record',['--task',next.taskId,...evidence]);
 const confirmed=(await read(path.join(workspace,'sections.json'))).completed.find(x=>x.kind==='SECTION'&&x.confirmedProperties.length);
 // Continue to first measured section if the second task was a scaffold.
 let offset=2;let verified=confirmed;
 while(!verified&&offset<p.tasks.length){
  await capture(requiredIds);invoke('record',['--task',p.tasks[offset++].taskId,...evidence]);
  verified=(await read(path.join(workspace,'sections.json'))).completed.find(x=>x.kind==='SECTION'&&x.confirmedProperties.length);
 }
 assert(verified);
 if(offset<p.tasks.length){
  await capture(requiredIds,verified.confirmedProperties[0].regionId);
  invoke('record',['--task',p.tasks[offset].taskId,...evidence],2);
  await capture(requiredIds);invoke('record',['--task',p.tasks[offset++].taskId,...evidence]);
 }
 for(;offset<p.tasks.length;offset++){await capture(requiredIds);invoke('record',['--task',p.tasks[offset].taskId,...evidence])}
 await capture(requiredIds);invoke('final',evidence);
 assert.equal((await read(path.join(workspace,'sections.json'))).status,'MEASURED_INTEGRATION_CLEAR_NEEDS_INDEPENDENT_REVIEW');
 console.log('V647_PLANNER_RESULTS '+JSON.stringify({fixtureOnly:true,realFigma:false,modelCalls:0,designs:paths.map(({name,tasks,regions,patterns})=>({name,tasks,regions,patterns})),deterministic:true,completeRegionOwnership:true,dependencyOrder:true,invalidTreeRejected:true,requiredRegionGate:true,priorRegressionGate:true,finalNeedsIndependentReview:true}));
}finally{await fs.rm(root,{recursive:true,force:true})}
