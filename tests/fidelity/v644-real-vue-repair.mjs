#!/usr/bin/env node
/** Synthetic design contract, real Vue 3 + Vite + Chromium. NOT an official Figma/model A/B benchmark. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn,spawnSync} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const root=path.join(repo,'.v644-repair-test-'+randomUUID()),app=path.join(root,'app'),proof=path.join(root,'proof'),run=path.join(root,'run');
const hash=x=>createHash('sha256').update(x).digest('hex');
const json=async(p,x)=>fs.writeFile(p,JSON.stringify(x,null,2)+'\n');
const load=async p=>JSON.parse(await fs.readFile(p,'utf8'));
function call(name,args,expected=0){
 const r=spawnSync(process.execPath,[path.join(repo,'scripts/fidelity',name),...args],{cwd:repo,encoding:'utf8',timeout:240000,maxBuffer:8*1024*1024});
 assert.equal(r.status,expected,name+': '+r.stdout+' '+r.stderr);return r;
}
let server;
try{
 await fs.mkdir(path.join(app,'src'),{recursive:true});await fs.mkdir(proof,{recursive:true});
 await json(path.join(app,'package.json'),{name:'v644-synthetic-vue',private:true,type:'module'});
 await fs.writeFile(path.join(app,'index.html'),'<html><head><meta charset="UTF-8"></head><body><div id="app"></div><script type="module" src="/src/main.js"></script></body></html>');
 await fs.writeFile(path.join(app,'vite.config.mjs'),"import {defineConfig} from 'vite'; import vue from '@vitejs/plugin-vue'; export default defineConfig({plugins:[vue()]});");
 await fs.writeFile(path.join(app,'src/main.js'),"import {createApp} from 'vue';import App from './App.vue';createApp(App).mount('#app');");
 const original='<template>\n<main class="dashboard" data-design-qa="Dashboard">\n<h1 class="title" data-design-qa="Title">Account overview</h1>\n<p class="label" data-design-qa="Label">Recent activity</p>\n</main>\n</template>\n<style>\nbody { margin: 0; }\n.dashboard { box-sizing: border-box; width: 375px; height: 800px; padding-left: 12px; }\n.title { width: 280px; margin: 0; font-size: 20px; background: #e6eaf0; }\n.label { margin: 0; }\n[data-design-qa="Badge"] { display: block; }\n</style>\n';
 const vue=path.join(app,'src/App.vue');await fs.writeFile(vue,original);
 const evidenceFile='synthetic-census.txt',ev='SYNTHETIC fixture: no Figma browser, no user data, no model calls';
 await fs.writeFile(path.join(proof,evidenceFile),ev);
 const evidence={evidencePath:evidenceFile,evidenceSha256:hash(Buffer.from(ev))};
 const regions=[
  {id:'Dashboard',path:'Dashboard',role:'main',parentId:null,order:0,box:{width:375,height:800}},
  {id:'Title',path:'Dashboard/Title',role:'heading',parentId:'Dashboard',order:0,text:'Account overview',box:{x:20,width:320}},
  {id:'Label',path:'Dashboard/Label',role:'text',parentId:'Dashboard',order:1,text:'Recent activity',box:{x:20}},
  {id:'Badge',path:'Dashboard/Badge',role:'text',parentId:'Dashboard',order:2,text:'Beta'}
 ].map(x=>({...x,required:true,source:'FIGMA_UI_MEASURED',...evidence}));
 // Contract-shaped synthetic data deliberately exercises validators; never label it real Figma.
 const designPath=path.join(root,'design.json'),rawPath=path.join(root,'design-raw.json'),censusPath=path.join(root,'census.json'),censusReport=path.join(root,'coverage.json');
 await json(rawPath,{schemaVersion:1,method:'AUTHENTICATED_VIEW_ONLY_BROWSER',synthetic:true,inspectorActor:'synthetic-fixture',frame:{id:'Dashboard',width:375,height:800},completeInventory:true,regions});
 call('inventory.mjs',['--input',rawPath,'--evidence-root',proof,'--out',designPath]);
 const nodes=regions.map(x=>({id:x.id,path:x.path,parentId:x.parentId,order:x.order,childCount:x.id==='Dashboard'?3:0,expanded:x.id==='Dashboard',childrenObserved:true,...evidence}));
 const census={schemaVersion:1,method:'AUTHENTICATED_VIEW_ONLY_BROWSER',synthetic:true,frameId:'Dashboard',actor:'synthetic-fixture',nodes,
 sweeps:[1,2].map(i=>({id:'sweep-'+i,nodeIds:nodes.map(n=>n.id),reachedTop:true,reachedBottom:true,...evidence}))};
 await json(censusPath,census);
 const censusArgs=['--census',censusPath,'--design',designPath,'--evidence-root',proof,'--out',censusReport,'--fixture-only'];
 call('coverage-census.mjs',censusArgs);
 await json(censusPath,{...census,nodes:nodes.slice(0,-1)});
 call('coverage-census.mjs',censusArgs,2);assert((await load(censusReport)).errors.some(x=>x.includes('CHILD_COUNT_MISMATCH')));
 await json(censusPath,census);call('coverage-census.mjs',censusArgs);
 const adapterPath=path.join(root,'adapter.mjs');
 await fs.writeFile(adapterPath,`export default {propose({cluster,issues,previousAttempts}){
 const issueIds=cluster.issueIds;
 if(cluster.hypothesis.kind==='STRUCTURAL_MISSING'){
  const find='<p class="label" data-design-qa="Label">Recent activity</p>',insertedMarkup='<span data-design-qa="Badge">Beta</span>';
  return {kind:'STATIC_TEMPLATE_INSERT',issueIds,insertedMarkup,changes:[{file:'src/App.vue',find,replace:find+insertedMarkup}]};
 }
 if(cluster.hypothesis.kind==='SHARED_PARENT_OFFSET'){
  const tried=previousAttempts.some(a=>a.clusterId===cluster.clusterId&&a.status==='REJECT');
  return {issueIds,allowedProperty:'padding-left',changes:[{file:'src/App.vue',find:'padding-left: 12px;',replace:'padding-left: '+(tried?'20':'24')+'px;'}]};
 }
 if(issues[0].comparison.property==='width')return {issueIds,allowedProperty:'width',changes:[{file:'src/App.vue',find:'width: 280px;',replace:'width: 320px;'}]};
 return null;
}};`);
 server=spawn(path.join(repo,'node_modules','.bin','vite'),['--host','127.0.0.1','--port','5188','--strictPort'],{cwd:app,stdio:['ignore','ignore','pipe']});
 let startup='';server.stderr.on('data',x=>startup+=x);
 const url='http://127.0.0.1:5188/';let ready=false;
 for(let n=0;n<120;n++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,200))}
 assert(ready,'Vite failed '+startup);
 call('repair-loop.mjs',['--design',designPath,'--census',censusPath,'--evidence-root',proof,'--fixture-only','--url',url,'--app-root',app,'--workspace',run,'--adapter',adapterPath,'--max-iterations','6','--allow-static-structure']);
 const result=await load(path.join(run,'repair-run.json'));
 assert.equal(result.status,'REPAIR_TARGETS_CLEARED_NEEDS_INDEPENDENT_REVIEW');
 assert.equal(result.remainingBlocking,0);
 assert.equal(result.attempts.filter(a=>a.status==='ACCEPT').length,3);
 assert.equal(result.attempts.filter(a=>a.status==='REJECT'&&a.rollbackCompleted).length,1);
 assert.equal(result.attempts.flatMap(a=>a.status==='ACCEPT'?a.resolved:[]).length,4);
 assert((await fs.readFile(vue,'utf8')).includes('<span data-design-qa="Badge">Beta</span>'));
 assert((await fs.readFile(vue,'utf8')).includes('padding-left: 20px;'));
 const clusterReport=await load(path.join(run,'candidate-1','clusters.json'));
 const shared=clusterReport.clusters.find(x=>x.hypothesis.kind==='SHARED_PARENT_OFFSET');
 assert.equal(shared.issueIds.length,2);
 assert(shared.cssCandidates.some(x=>x.ancestorDepth>0&&x.properties.some(p=>p.name==='padding-left')),'Parent CDP rule missing');
 // An issue that vanishes from the report but is not positively observed must fail strict verification.
 const inputs=await load(path.join(run,'attempt-1','verification.json')),bad=await load(inputs.afterDiff);
 bad.observations=bad.observations.filter(x=>!(x.regionId==='Badge'&&x.property==='element_present'));
 const badPath=path.join(root,'bad-diff.json'),verdict=path.join(root,'bad-verdict.json');
 await json(badPath,bad);
 call('verify-patch.mjs',['--before-diff',inputs.beforeDiff,'--after-diff',badPath,'--before-runtime',inputs.beforeRuntime,'--after-runtime',inputs.afterRuntime,'--scope',inputs.scope,'--patch',inputs.patchReceipt,'--out',verdict],2);
 assert((await load(verdict)).errors.includes('PATCH_TARGET_NOT_FULLY_RESOLVED'));
 const summary={status:'SYNTHETIC_REFERENCE_REAL_VUE_REPAIR_LOOP_PASS',officialFigma:false,modelCalls:0,seeded:4,resolved:4,acceptedTransactions:3,rejectedAndRolledBack:1,layerCensusNegativeGate:true,explicitObservationNegativeGate:true,parentRuleTrace:true};
 console.log('V644_RESULTS '+JSON.stringify(summary));
}finally{
 if(server){server.kill('SIGTERM');await new Promise(r=>setTimeout(r,150));if(server.exitCode===null)server.kill('SIGKILL')}
 await fs.rm(root,{recursive:true,force:true});
}
