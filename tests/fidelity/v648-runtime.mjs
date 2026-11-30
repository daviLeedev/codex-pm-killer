#!/usr/bin/env node
/** Real local Vue + Chromium, synthetic design observation, no Figma/model calls. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),root=path.join(repo,'.v648-runtime-'+randomUUID()),app=path.join(root,'app'),proof=path.join(root,'proof'),work=path.join(root,'run');
const json=(p,x)=>fs.writeFile(p,JSON.stringify(x,null,2));
const load=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
let server;
function invoke(op,args=[],expected=0){
 const r=spawnSync(process.execPath,[path.join(repo,'scripts/runtime/pmk.mjs'),op,'--workspace',work,...args],{cwd:repo,encoding:'utf8',timeout:240000,maxBuffer:8*1024*1024});
 assert.equal(r.status,expected,r.stdout+' '+r.stderr);return r.stdout.trim()?JSON.parse(r.stdout):null;
}
try{
 await fs.mkdir(path.join(app,'src'),{recursive:true});await fs.mkdir(proof,{recursive:true});
 await json(path.join(app,'package.json'),{name:'v648-runtime-fixture',private:true,type:'module'});
 await fs.writeFile(path.join(app,'index.html'),'<html><body><div id="app"></div><script type="module" src="/src/main.js"></script></body></html>');
 await fs.writeFile(path.join(app,'vite.config.mjs'),"import {defineConfig} from 'vite';import vue from '@vitejs/plugin-vue';export default defineConfig({plugins:[vue()]});");
 await fs.writeFile(path.join(app,'src/main.js'),"import {createApp} from 'vue';import App from './App.vue';createApp(App).mount('#app');");
 const vue=path.join(app,'src/App.vue');
 await fs.writeFile(vue,'<template><div>seed</div></template>');
 const evidence='synthetic design observation (not Figma)';await fs.writeFile(path.join(proof,'fixture.txt'),evidence);
 const ev={evidencePath:'fixture.txt',evidenceSha256:hash(Buffer.from(evidence))};
 const rr=(id,parentId,order,role,box,style={},text=null)=>({id,path:id,parentId,order,role,box,style,text,required:true,source:'FIGMA_UI_MEASURED',...ev});
 const regions=[rr('frame-root',null,0,'main',{width:375,height:800},{clipContent:true}),rr('one','frame-root',0,'region',{x:20,y:20,width:320,height:80},{backgroundColor:'#eeeeee'}),rr('label-one','one',0,'text',null,{},'First'),rr('two','frame-root',1,'region',{x:20,y:120,width:320,height:80},{backgroundColor:'#eeeeee'}),rr('label-two','two',0,'text',null,{},'Second')];
 const frame={id:'frame-root',width:375,height:800},raw=path.join(root,'inventory.json'),census=path.join(root,'census.json'),cfg=path.join(root,'config.json');
 await json(raw,{schemaVersion:1,method:'AUTHENTICATED_VIEW_ONLY_BROWSER',synthetic:true,frame,inspectorActor:'fixture',completeInventory:true,regions});
 const nodes=regions.map(r=>({id:r.id,path:r.path,parentId:r.parentId,order:r.order,childCount:regions.filter(x=>x.parentId===r.id).length,expanded:true,childrenObserved:true,...ev}));
 // Missing panel sweeps is a scope failure, not evidence integrity failure.
 await json(census,{schemaVersion:1,method:'AUTHENTICATED_VIEW_ONLY_BROWSER',synthetic:true,frameId:'frame-root',actor:'fixture',nodes,sweeps:[]});
 const url='http://127.0.0.1:5198/';
 await json(cfg,{schemaVersion:1,appRoot:app,evidenceRoot:proof,url,fixtureOnly:true});
 invoke('init',['--config',cfg]);
 const inspection=invoke('submit',['--action','inspect','--inventory',raw,'--census',census,'--max-cost','6']);
 assert.equal(inspection.censusStatus,'BLOCKED');assert.equal(inspection.analysis.tasks,3);
 invoke('submit',['--action','plan'],1);
 invoke('submit',['--action','plan','--partial-reason','synthetic missing observations']);
 async function render(first,second,width=320,clip=true){
  const markup='<main data-design-qa="frame-root">'+(first?'<section class="first" data-design-qa="one"><span data-design-qa="label-one">First</span></section>':'')+(second?'<section class="second" data-design-qa="two"><span data-design-qa="label-two">Second</span></section>':'')+'</main>';
  await fs.writeFile(vue,'<template>'+markup+'</template><style>body{margin:0}main{width:375px;height:800px;position:relative;overflow:'+(clip?'hidden':'visible')+'}.first,.second{position:absolute;left:20px;height:80px;background:#eee}.first{top:20px;width:'+width+'px}.second{top:120px;width:320px}</style>');
 }
 server=spawn(process.execPath,[path.join(repo,'node_modules','vite','bin','vite.js'),'--host','127.0.0.1','--port','5198','--strictPort'],{cwd:app,stdio:['ignore','ignore','pipe']});
 let err='';server.stderr.on('data',x=>err+=x);let ready=false;
 for(let i=0;i<100;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,200))}
 assert(ready,err);
 invoke('next');await render(false,false,320,false);
 const first=invoke('submit',['--action','checkpoint','--partial-reason','fixture scaffold']);
 assert.equal(first.mode,'FIRST_RENDER_OBSERVED');
 assert((await load(first.artifact.diff)).issues.some(x=>x.regionId==='frame-root'&&x.comparison.property==='clipContent'));
 invoke('next');await render(true,false);
 const second=invoke('submit',['--action','checkpoint','--partial-reason','fixture property coverage']);
 assert.equal(second.mode,'INCREMENTAL_SOURCE_AND_RENDER_CHANGED');
 invoke('next');await render(true,true,240);
 const rejected=invoke('submit',['--action','checkpoint'],2);
 assert(rejected.regressed.some(x=>x.regionId==='one'&&x.property==='width'));
 await render(true,true,320);
 const third=invoke('submit',['--action','checkpoint','--partial-reason','fixture property coverage']);
 assert.equal(third.regressed.length,0);assert.equal(third.mode,'INCREMENTAL_SOURCE_AND_RENDER_CHANGED');
 assert.equal(invoke('next').stage,'REPAIR_READY');
 invoke('submit',['--action','repair-start','--max-attempts','2']);
 const n=await load(path.join(work,'repair','native-repair.json'));
 assert.equal(n.coverageStatus,'OBSERVED_SUBSET_ONLY');
 const fin=invoke('finish');
 assert.equal(fin.status,'PARTIAL');assert(fin.reasons.includes('CENSUS_PARTIAL'));assert(fin.reasons.includes('PROPERTY_OR_LAYER_COVERAGE_PARTIAL'));assert.equal(fin.absent.length,0);assert.equal(fin.unfinished.length,0);
 const events=await fs.readdir(path.join(work,'events'));assert(events.length>=17);
 console.log('V648_RUNTIME_RESULTS '+JSON.stringify({fixtureOnly:true,realVue:true,realFigma:false,modelCalls:0,tasks:3,clippingDetected:true,regressionRejected:true,scopedRepairInitialized:true,partialNeverPass:true,processEvents:events.length}));
}finally{if(server){server.kill('SIGTERM');await new Promise(r=>setTimeout(r,150));if(server.exitCode===null)server.kill('SIGKILL')}await fs.rm(root,{recursive:true,force:true})}
