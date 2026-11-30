/** Local Vue/Chromium test, synthetic reference, no model/Figma calls. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),root=path.join(repo,'.v649-'+randomUUID()),app=path.join(root,'app'),variants=path.join(root,'variants'),review=path.join(variants,'D/codex-pm-killer/scripts/visual-first/review.mjs'),coreReview=path.join(variants,'C/pmk-visual-core/scripts/visual-first/review.mjs');
let server;
const json=(p,x)=>fs.writeFile(p,JSON.stringify(x,null,2));
const load=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const run=(script,args,expected=0)=>{
 const r=spawnSync(process.execPath,[script,...args],{cwd:repo,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024});
 assert.equal(r.status,expected,r.stdout+' '+r.stderr);return r.stdout.trim()?JSON.parse(r.stdout):null;
};
try{
 await fs.mkdir(path.join(app,'src'),{recursive:true});
 const built=run(path.join(repo,'scripts/package-benchmark-variants.mjs'),['--out',variants]);assert.equal(built.status,'PACKAGED_FROZEN_VARIANTS');
 await json(path.join(app,'package.json'),{name:'v649-fixture',private:true,type:'module'});
 await fs.writeFile(path.join(app,'index.html'),'<html><body><div id="app"></div><script type="module" src="/src/main.js"></script></body></html>');
 await fs.writeFile(path.join(app,'vite.config.mjs'),"import {defineConfig} from 'vite'; import vue from '@vitejs/plugin-vue'; export default defineConfig({plugins:[vue()]});");
 await fs.writeFile(path.join(app,'src/main.js'),"import {createApp} from 'vue';import App from './App.vue';createApp(App).mount('#app');");
 const vue=path.join(app,'src/App.vue');
 async function render(width=300,padding=12,footer='#eeeeee',badge=true){
  await fs.writeFile(vue,'<template><main><header><span class="title">Men</span></header><section class="card"><span class="title">Men</span>'+(badge?'<b class="badge">New</b>':'')+'</section><footer>Footer</footer></main></template><style>*{box-sizing:border-box}body{margin:0}main{width:375px;height:300px;font:16px Arial}header{height:40px;background:#ddd;padding:4px}.card{margin:10px;width:'+width+'px;height:100px;background:#9ab;padding:'+padding+'px}.badge{margin-left:8px}footer{height:50px;background:'+footer+'}</style>');
 }
 await render();
 server=spawn(process.execPath,[path.join(repo,'node_modules','vite','bin','vite.js'),'--host','127.0.0.1','--port','5199','--strictPort'],{cwd:app,stdio:['ignore','ignore','pipe']});
 let err='';server.stderr.on('data',x=>err+=x);
 const url='http://127.0.0.1:5199/';let ready=false;
 for(let i=0;i<100;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,200))}
 assert(ready,err);
 const {chromium}=await import('playwright');const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 const ref=path.join(root,'reference.png');
 try{const page=await browser.newPage({viewport:{width:375,height:300},deviceScaleFactor:1});await page.goto(url);await page.evaluate(()=>document.fonts.ready);await page.locator('.badge').waitFor();await page.screenshot({path:ref,animations:'disabled'})}finally{await browser.close()}
 const cfg=path.join(root,'config.json'),before=path.join(root,'before');
 const check=(id,componentId,selector,property,expected)=>({id,componentId,selector,property,expected,source:'FIGMA_UI_MEASURED'});
 await json(cfg,{schemaVersion:1,appRoot:app,url,reference:ref,width:375,height:300,components:[
  {id:'header',selector:'header',box:{x:0,y:0,width:375,height:40}},
  {id:'card',selector:'.card',box:{x:10,y:50,width:300,height:100}},
  {id:'footer',selector:'footer',box:{x:0,y:160,width:375,height:50}}
 ],checks:[
  check('width','card',':scope','width',300),check('padding','card',':scope','paddingLeft',12),
  check('badge','card','.badge','elementPresent',true),check('title','card','.title','text','Men'),
  check('footer','footer',':scope','backgroundColor','#eeeeee')
 ]});
 await render(260,20,'#eeeeee',false);
 const b=run(review,['compare','--config',cfg,'--out',before]);
 assert(b.mae>0&&b.hotspots>0);
 const cBefore=path.join(root,'before-c');
 const c=run(coreReview,['compare','--config',cfg,'--out',cBefore]);
 assert.deepEqual({...b,report:null},{...c,report:null});
 assert.deepEqual(await load(path.join(before,'report.json')),await load(path.join(cBefore,'report.json')));
 assert.deepEqual(await fs.readFile(path.join(before,'actual.png')),await fs.readFile(path.join(cBefore,'actual.png')));
 run(coreReview,['inspect','--before',cBefore,'--component','card'],1);
 run(coreReview,['verify','--before',cBefore,'--out',path.join(root,'forbidden'),'--targets','width'],1);
 await assert.rejects(fs.access(path.join(root,'forbidden')));
 const report=await load(path.join(before,'report.json'));
 assert.equal(report.checks.find(x=>x.id==='title').status,'MATCH');
 assert(report.checks.find(x=>x.id==='title').selector.includes('section'));
 assert.equal(report.checks.find(x=>x.id==='badge').status,'MISMATCH');
 const inspected=run(review,['inspect','--before',before,'--component','card','--trace']);
 assert(inspected.trace);const traced=await load(inspected.trace);assert.equal(traced.status,'CSS_RULES_RECORDED');assert(traced.issues.some(x=>x.rules.some(r=>r.cssProperties.some(p=>p.name==='width'&&p.value==='260px'))));
 assert(inspected.scopes.every(x=>x.id==='card'));
 await render(300,12,'#ff0000',true);
 const bad=run(review,['verify','--before',before,'--out',path.join(root,'bad'),'--targets','width,padding,badge'],2);
 assert(bad.reasons.includes('MEASURED_REGRESSION:footer'));
 await render();
 const good=run(review,['verify','--before',before,'--out',path.join(root,'good'),'--targets','width,padding,badge','--regions','card']);
 assert.equal(good.status,'MEASURED_TARGETS_RESOLVED_NEEDS_REVIEW');assert(good.afterMae<good.beforeMae);
 const packageDir=path.join(root,'package');
 const pack=run(path.join(repo,'scripts/package-visual-first.mjs'),['--out',packageDir]);
 assert(pack.files===14);await assert.rejects(fs.access(path.join(packageDir,'scripts/runtime/pmk.mjs')));
 const cfg2=path.join(root,'ambiguous.json'),original=await load(cfg);original.components.find(x=>x.id==='card').selector='.title';await json(cfg2,original);
 const amb=run(review,['compare','--config',cfg2,'--out',path.join(root,'ambiguous')]);
 assert(amb.missingScopes.includes('card'));assert.equal(amb.checks.find(x=>x.id==='title').status,'NOT_EVALUABLE');
 console.log('V649_VISUAL_FIRST_RESULTS '+JSON.stringify({fixtureOnly:true,realVue:true,realFigma:false,modelCalls:0,scopedText:true,missingElementDetected:true,visualHotspots:true,multiPropertyAndStructureFix:true,regressionRejected:true,ambiguousNotEvaluable:true,leanFiles:pack.files,packagedCDCompareIdentical:true,cInspectVerifyBlocked:true,dCssTrace:true,beforeMae:good.beforeMae,afterMae:good.afterMae}));
}finally{if(server){server.kill('SIGTERM');await new Promise(r=>setTimeout(r,200));if(server.exitCode===null)server.kill('SIGKILL')}await fs.rm(root,{recursive:true,force:true})}
