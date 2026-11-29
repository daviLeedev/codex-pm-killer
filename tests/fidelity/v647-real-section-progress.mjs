#!/usr/bin/env node
/** Real local Vue/Chromium incremental checkpoint smoke; synthetic design, no Figma/model calls. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),root=path.join(repo,'.v647-section-'+randomUUID()),app=path.join(root,'app'),workspace=path.join(root,'journal');
const json=(p,x)=>fs.writeFile(p,JSON.stringify(x,null,2));
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
function call(script,args,allowed=[0]){
 const r=spawnSync(process.execPath,[path.join(repo,'scripts/fidelity',script),...args],{cwd:repo,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024});
 assert(allowed.includes(r.status),script+' status '+r.status+': '+r.stdout+' '+r.stderr);return r;
}
let server;
try{
 await fs.mkdir(path.join(app,'src'),{recursive:true});
 await json(path.join(app,'package.json'),{name:'section-fixture',private:true,type:'module'});
 await fs.writeFile(path.join(app,'index.html'),'<html><body><div id="app"></div><script type="module" src="/src/main.js"></script></body></html>');
 await fs.writeFile(path.join(app,'vite.config.mjs'),"import {defineConfig} from 'vite';import vue from '@vitejs/plugin-vue';export default defineConfig({plugins:[vue()]});");
 await fs.writeFile(path.join(app,'src/main.js'),"import {createApp} from 'vue';import App from './App.vue';createApp(App).mount('#app');");
 const vue=path.join(app,'src/App.vue');
 async function write(second,width=320){
  await fs.writeFile(vue,'<template><main data-design-qa="root"><section class="first" data-design-qa="one"><span data-design-qa="label-one">First</span></section>'+(second?'<section class="second" data-design-qa="two"><span data-design-qa="label-two">Second</span></section>':'')+'</main></template><style>body{margin:0}main{width:375px;height:800px;position:relative}.first,.second{position:absolute;left:20px;height:80px;background:#eee}.first{top:20px;width:'+width+'px}.second{top:120px;width:320px}</style>');
 }
 await write(false);
 const design=path.join(root,'design.json'),plan=path.join(root,'plan.json');
 const r=(id,parentId,order,role,box,text)=>({id,path:id,parentId,order,role,box,text,required:true,source:'FIGMA_UI_MEASURED',style:{}});
 await json(design,{schemaVersion:1,status:'VERIFIED_EVIDENCE_FILES',frame:{id:'root',width:375,height:800},regions:[
  r('root',null,0,'main',{width:375,height:800}),
  r('one','root',0,'region',{x:20,y:20,width:320,height:80}),
  r('label-one','one',0,'text',null,'First'),
  r('two','root',1,'region',{x:20,y:120,width:320,height:80}),
  r('label-two','two',0,'text',null,'Second')
 ]});
 call('region-planner.mjs',['--design',design,'--out',plan]);
 const p=await read(plan);assert.equal(p.tasks.length,3);
 const run=(op,args=[],allowed=[0])=>call('section-progress.mjs',[op,'--workspace',workspace,...args],allowed);
 run('init',['--design',design,'--plan',plan]);
 server=spawn(process.execPath,[path.join(repo,'node_modules','vite','bin','vite.js'),'--host','127.0.0.1','--port','5197','--strictPort'],{cwd:app,stdio:['ignore','ignore','pipe']});
 let stderr='';server.stderr.on('data',x=>stderr+=x);const url='http://127.0.0.1:5197/';let ready=false;
 for(let n=0;n<120;n++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,200))}
 assert(ready,stderr);
 let count=0;
 async function capture(){
  const dir=path.join(root,'capture-'+(++count));await fs.mkdir(dir);
  const runtime=path.join(dir,'runtime.json'),mapping=path.join(dir,'mapping.json'),diff=path.join(dir,'diff.json');
  call('discover-dom.mjs',['--url',url,'--width','375','--height','800','--out',runtime]);
  call('match-regions.mjs',['--design',design,'--runtime',runtime,'--out',mapping],[0,2]);
  call('detect.mjs',['--design',design,'--runtime',runtime,'--mapping',mapping,'--out',diff]);
  return ['--runtime',runtime,'--mapping',mapping,'--diff',diff];
 }
 run('record',['--task',p.tasks[0].taskId,...await capture()]);
 run('record',['--task',p.tasks[1].taskId,...await capture()]);
 await write(true,240);await new Promise(r=>setTimeout(r,400));
 const failed=run('record',['--task',p.tasks[2].taskId,...await capture()],[2]);
 assert(JSON.parse(failed.stdout).regressed.some(x=>x.regionId==='one'&&x.property==='width'));
 await write(true,320);await new Promise(r=>setTimeout(r,400));
 run('record',['--task',p.tasks[2].taskId,...await capture()]);
 run('final',await capture());
 const final=await read(path.join(workspace,'sections.json'));assert.equal(final.status,'MEASURED_INTEGRATION_CLEAR_NEEDS_INDEPENDENT_REVIEW');
 console.log('V647_REAL_SECTION_RESULTS '+JSON.stringify({fixtureOnly:true,realVue:true,realFigma:false,modelCalls:0,tasks:p.tasks.length,regressionDetected:true,restored:true,freshCaptures:count,independentReviewStillRequired:true}));
}finally{if(server){server.kill('SIGTERM');await new Promise(r=>setTimeout(r,150));if(server.exitCode===null)server.kill('SIGKILL')}await fs.rm(root,{recursive:true,force:true})}
