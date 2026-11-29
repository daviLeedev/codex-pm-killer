#!/usr/bin/env node
/** Synthetic design contract, real Vue 3 + Vite + Chromium. NOT an official Figma/model A/B benchmark. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn,spawnSync} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const root=path.join(repo,'.v646-native-repair-test-'+randomUUID()),app=path.join(root,'app'),proof=path.join(root,'proof'),run=path.join(root,'run');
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
 await json(path.join(app,'package.json'),{name:'v646-native-synthetic-vue',private:true,type:'module'});
 await fs.writeFile(path.join(app,'index.html'),'<html><head><meta charset="UTF-8"></head><body><div id="app"></div><script type="module" src="/src/main.js"></script></body></html>');
 await fs.writeFile(path.join(app,'vite.config.mjs'),"import {defineConfig} from 'vite'; import vue from '@vitejs/plugin-vue'; export default defineConfig({plugins:[vue()]});");
 await fs.writeFile(path.join(app,'src/main.js'),"import {createApp} from 'vue';import App from './App.vue';createApp(App).mount('#app');");
 const original='<template>\n<main class="dashboard" data-design-qa="Dashboard">\n<div class="actual-wrapper">\n<h1 class="title" data-design-qa="Title">Account overview</h1>\n<p class="label" data-design-qa="Label">Recent activity</p>\n</div>\n<span data-design-qa="Badge">Beta</span>\n</main>\n</template>\n<style>\nbody { margin: 0; }\n.dashboard { box-sizing: border-box; width: 375px; height: 800px; padding-left: 12px; }\n.title { width: 280px; margin: 0; font-size: 20px; background: #e6eaf0; }\n.label { margin: 0; }\n[data-design-qa="Badge"] { display: block; }\n</style>\n';
 const vue=path.join(app,'src/App.vue');await fs.writeFile(vue,original);
 const evidenceFile='synthetic-census.txt',ev='SYNTHETIC fixture: no Figma browser, no user data, no model calls';
 await fs.writeFile(path.join(proof,evidenceFile),ev);
 const evidence={evidencePath:evidenceFile,evidenceSha256:hash(Buffer.from(ev))};
 const regions=[
  {id:'Dashboard',path:'Dashboard',role:'main',parentId:null,order:0,box:{width:375,height:800}},
  {id:'Group',path:'Dashboard/Group',role:'container',parentId:'Dashboard',order:0,required:false},
  {id:'Title',path:'Dashboard/Group/Title',role:'heading',parentId:'Group',order:0,text:'Account overview',box:{x:20,width:320}},
  {id:'Label',path:'Dashboard/Group/Label',role:'text',parentId:'Group',order:1,text:'Recent activity',box:{x:20}},
  {id:'Badge',path:'Dashboard/Badge',role:'text',parentId:'Dashboard',order:1,text:'Beta'}
 ].map(x=>({required:true,...x,source:'FIGMA_UI_MEASURED',...evidence}));
 // Contract-shaped synthetic data deliberately exercises validators; never label it real Figma.
 const designPath=path.join(root,'design.json'),rawPath=path.join(root,'design-raw.json'),censusPath=path.join(root,'census.json'),censusReport=path.join(root,'coverage.json');
 await json(rawPath,{schemaVersion:1,method:'AUTHENTICATED_VIEW_ONLY_BROWSER',synthetic:true,inspectorActor:'synthetic-fixture',frame:{id:'Dashboard',width:375,height:800},completeInventory:true,regions});
 call('inventory.mjs',['--input',rawPath,'--evidence-root',proof,'--out',designPath]);
 const nodes=regions.map(x=>({id:x.id,path:x.path,parentId:x.parentId,order:x.order,childCount:['Dashboard','Group'].includes(x.id)?2:0,expanded:['Dashboard','Group'].includes(x.id),childrenObserved:true,...evidence}));
 const census={schemaVersion:1,method:'AUTHENTICATED_VIEW_ONLY_BROWSER',synthetic:true,frameId:'Dashboard',actor:'synthetic-fixture',nodes,
 sweeps:[1,2].map(i=>({id:'sweep-'+i,nodeIds:nodes.map(n=>n.id),reachedTop:true,reachedBottom:true,...evidence}))};
 await json(censusPath,census);
 const censusArgs=['--census',censusPath,'--design',designPath,'--evidence-root',proof,'--out',censusReport,'--fixture-only'];
 call('coverage-census.mjs',censusArgs);
 await json(censusPath,{...census,nodes:nodes.slice(0,-1)});
 call('coverage-census.mjs',censusArgs,2);assert((await load(censusReport)).errors.some(x=>x.includes('CHILD_COUNT_MISMATCH')));
 await json(censusPath,census);call('coverage-census.mjs',censusArgs);
 server=spawn(process.execPath,[path.join(repo,'node_modules','vite','bin','vite.js'),'--host','127.0.0.1','--port','5188','--strictPort'],{cwd:app,stdio:['ignore','ignore','pipe']});
 let startup='';server.stderr.on('data',x=>startup+=x);
 const url='http://127.0.0.1:5188/';let ready=false;
 for(let n=0;n<120;n++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,200))}
 assert(ready,'Vite failed '+startup);
 const config=path.join(root,'config.json');
 // A partial layer census cannot become DONE, but measured-scope repairs may run.
 await json(censusPath,{...census,nodes:nodes.map(x=>x.id==='Group'?{...x,expanded:false,childrenObserved:false}:x)});
 await json(config,{schemaVersion:1,appRoot:app,design:designPath,census:censusPath,evidenceRoot:proof,url,maxAttempts:6,fixtureOnly:true,allowObservedSubsetRepair:true});
 const invoke=(verb,args=[],expected=0)=>call('native-repair.mjs',[verb,'--workspace',run,...args],expected);
 invoke('init',['--config',config]);
 const state=()=>load(path.join(run,'native-repair.json'));
 assert.equal((await state()).coverageStatus,'OBSERVED_SUBSET_ONLY');
 const proposal=path.join(root,'proposal.json');
 for(let i=0;i<3;i++){
  invoke('next');const st=await state(),request=await load(st.pending.request),map=await load(st.pending.before.mapping);
  assert(map.nonRenderingWrapperIds.includes('Group'));
  const d=await load(st.pending.before.diff);assert(!d.issues.some(x=>x.comparison.property==='parent'||x.regionId==='Group'));
  const isParent=request.cluster.hypothesis.kind==='SHARED_PARENT_OFFSET';
  const wrong=i===0;
  if(wrong)assert(isParent);
  const find=isParent?'padding-left: 12px;':'width: 280px;';
  const replace=isParent?'padding-left: '+(wrong?'24':'20')+'px;':'width: 320px;';
  await json(proposal,{issueIds:request.cluster.issueIds,allowedProperty:isParent?'padding-left':'width',changes:[{file:'src/App.vue',find,replace}]});
  invoke('submit',['--proposal',proposal]);
  const result=(await state()).attempts.at(-1);
  assert.equal(result.status,wrong?'REJECT':'ACCEPT',JSON.stringify(result));
  if(wrong)assert.equal(result.rollbackCompleted,true);
 }
 invoke('next');const final=await state();
 assert.equal(final.status,'PARTIAL_OBSERVED_SCOPE');
 assert((await fs.readFile(vue,'utf8')).includes('padding-left: 20px;'));
 assert((await fs.readFile(vue,'utf8')).includes('width: 320px;'));
 assert.equal((await load(final.lastDiff)).criticalOpen,0);
 assert.equal((await load(final.lastDiff)).majorOpen,0);
 console.log('V646_NATIVE_RESULTS '+JSON.stringify({fixtureOnly:true,realVue:true,modelCalls:0,semanticWrapperExcluded:true,semanticParentPreserved:true,nativeCheckpoint:true,accepted:2,rejectedRolledBack:1,partialCensusRemainsPartial:true}));
}finally{
 if(server){server.kill('SIGTERM');await new Promise(r=>setTimeout(r,150));if(server.exitCode===null)server.kill('SIGKILL')}
 await fs.rm(root,{recursive:true,force:true});
}
