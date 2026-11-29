#!/usr/bin/env node
// New, independently specified synthetic design + actual Vue/Chromium mutation experiment.
// NOT a model A/B experiment. No API or Figma access.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn,spawnSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const old=process.env.PMK_BASELINE_ROOT;
assert(old,'PMK_BASELINE_ROOT required, pinned v6.4.3 checkout');
const root=path.join(repo,'.heldout-'+randomUUID()),app=path.join(root,'app'),proof=path.join(root,'proof');
const out=path.resolve(process.env.PMK_BENCHMARK_OUT??path.join(repo,'heldout-results.json'));
const hash=x=>createHash('sha256').update(x).digest('hex');
const save=async(p,x)=>{await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,JSON.stringify(x,null,2)+'\n')};
const load=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const now=()=>performance.now();
function call(base,script,args,allowed=[0]){
 const r=spawnSync(process.execPath,[path.join(base,'scripts/fidelity',script),...args],{cwd:repo,encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024});
 if(!allowed.includes(r.status))throw Error(script+': '+r.stdout+' '+r.stderr);
 return r;
}
const cases=[
 {id:'width',region:'Primary',props:['width']},
 {id:'height',region:'Primary',props:['height']},
 {id:'padding',region:'Primary',props:['paddingLeft']},
 {id:'font',region:'Label',props:['fontSize']},
 {id:'fill',region:'Primary',props:['backgroundColor']},
 {id:'blank',region:'Label',props:['text']},
 {id:'missing',region:'Badge',props:['element_present']},
 {id:'duplicate',region:'Badge',props:['mapping','element_present'],note:'ambiguity is a safety flag, not a confirmed diagnosis'},
 {id:'gap',region:'Row',props:['gap']},
 {id:'visualgap',region:'Secondary',props:['x'],note:'rendered gap via coordinate error, not direct gap diagnosis'},
 {id:'broken',region:'Photo',props:['imageLoaded','assetKind','element_present']},
 {id:'opacity',region:'Badge',props:['element_present'],note:'target is a child hidden by ancestor; parent findings separately retained'}
];
const variants=['settings-flex','catalog-grid'];
const markup=`<script setup>
const q=new URLSearchParams(location.search),mode=q.get('case')||'clean',layout=q.get('layout')||'settings-flex';
const copy=layout==='settings-flex'?{primary:'Save settings',secondary:'Cancel',label:'Notifications',badge:'Enabled'}:{primary:'Add product',secondary:'Details',label:'New arrivals',badge:'In stock'};
const hint=id=>q.get('hints')==='off'?undefined:id;
const img='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2280%22 height=%2240%22%3E%3Crect width=%2280%22 height=%2240%22 fill=%22%23466a8e%22/%3E%3C/svg%3E';
</script>
<template>
<main class="frame" :class="[mode,layout]" :data-design-qa="hint('Frame')" data-case="Frame">
 <section class="row" :data-design-qa="hint('Row')" data-case="Row">
  <button class="primary" :data-design-qa="hint('Primary')" data-case="Primary">{{copy.primary}}</button>
  <button class="secondary" :data-design-qa="hint('Secondary')" data-case="Secondary">{{copy.secondary}}</button>
 </section>
 <section class="details" :data-design-qa="hint('Details')" data-case="Details">
  <p class="label" :data-design-qa="hint('Label')" data-case="Label">{{mode==='blank'?'':copy.label}}</p>
  <p v-if="mode!=='missing'" class="badge" :data-design-qa="hint('Badge')" data-case="Badge">{{copy.badge}}</p>
  <p v-if="mode==='duplicate'" class="badge" :data-design-qa="hint('Badge')" data-case="Badge">{{copy.badge}}</p>
  <img class="photo" :data-design-qa="hint('Photo')" data-case="Photo" :src="mode==='broken'?'/missing-image.png':img" alt="Product image">
 </section>
</main>
</template>
<style>
*{box-sizing:border-box} body{margin:0;font-family:Arial,sans-serif}
.frame{width:375px;height:800px;padding:16px}
.row{display:flex;align-items:start;gap:12px;width:343px;height:64px}
.catalog-grid .row{display:grid;grid-template-columns:120px 120px;justify-content:start;align-items:start}
button{border:0;padding:0;background:#335577;font-size:14px;color:white;width:120px;height:40px}
.primary{padding-left:8px}
.details{display:flex;flex-direction:column;gap:8px;width:343px;height:160px}
.label{margin:0;width:160px;height:24px;font-size:16px;line-height:24px}
.badge{margin:0;width:100px;height:24px;background:#d8e8dc;font-size:14px;line-height:24px}
.photo{width:80px;height:40px;object-fit:cover}
.width .primary{width:104px}
.height .primary{height:30px}
.padding .primary{padding-left:18px}
.font .label{font-size:12px}
.fill .primary{background:#884422}
.gap .row{gap:20px}
.visualgap .secondary{transform:translateX(9px)}
.opacity .details{opacity:0}
</style>`;
function reference(layout){
 const settings=layout==='settings-flex';
 const rows=[
 {id:'Frame',role:'main',parentId:null,order:0,box:{width:375,height:800,x:0,y:0}},
 {id:'Row',role:'region',parentId:'Frame',order:0,box:{width:343,height:64,x:16,y:16},style:{gap:12}},
 {id:'Primary',role:'button',parentId:'Row',order:0,text:settings?'Save settings':'Add product',box:{width:120,height:40,x:16,y:16},style:{paddingLeft:8,backgroundColor:'#335577'}},
 {id:'Secondary',role:'button',parentId:'Row',order:1,text:settings?'Cancel':'Details',box:{width:120,height:40,x:148,y:16}},
 {id:'Details',role:'region',parentId:'Frame',order:1,box:{width:343,height:160,x:16,y:80}},
 {id:'Label',role:'text',parentId:'Details',order:0,text:settings?'Notifications':'New arrivals',box:{width:160,height:24},style:{fontSize:16}},
 {id:'Badge',role:'text',parentId:'Details',order:1,text:settings?'Enabled':'In stock',box:{width:100,height:24}},
 {id:'Photo',role:'img',parentId:'Details',order:2,assetKind:'raster_or_svg_img',box:{width:80,height:40}}
 ];
 return rows.map(r=>({...r,path:(!r.parentId?'Frame':r.parentId==='Frame'?'Frame/'+r.id:'Frame/'+r.parentId+'/'+r.id),required:true,source:'FIGMA_UI_MEASURED',evidencePath:'reference.txt',evidenceSha256:hash('Synthetic reference; no Figma access')}));
}
// Independent browser assertions: do not use either engine's report to establish ground truth.
async function truth(page,layout){
 return page.evaluate(({settings})=>{
  const get=id=>document.querySelector('[data-case="'+id+'"]'),r=id=>get(id)?.getBoundingClientRect(),s=id=>getComputedStyle(get(id)),n=v=>parseFloat(v);
  const badge=get('Badge');
  const ancestorVisible=el=>{while(el){const c=getComputedStyle(el);if(c.visibility==='hidden'||c.display==='none'||Number(c.opacity)===0)return false;el=el.parentElement}return true};
  const img=get('Photo');
  return {width:r('Primary').width===120,height:r('Primary').height===40,padding:n(s('Primary').paddingLeft)===8,
   font:n(s('Label').fontSize)===16,fill:s('Primary').backgroundColor==='rgb(51, 85, 119)',
   blank:get('Label').textContent.trim()===(settings?'Notifications':'New arrivals'),missing:!!badge,
   duplicate:document.querySelectorAll('[data-case="Badge"]').length===1,
   gap:n(s('Row').gap)===12,visualgap:r('Secondary').left-r('Primary').right===12,
   broken:img.complete&&img.naturalWidth>0,opacity:!!badge&&ancestorVisible(badge)};
 },{settings:layout==='settings-flex'});
}
function flag(diff,mapping,c){
 const matched=(diff.issues??[]).filter(i=>i.regionId===c.region&&c.props.includes(i.comparison?.property));
 const unknown=(diff.unknown??[]).filter(i=>i.regionId===c.region&&c.props.includes(i.property));
 const ambiguity=c.id==='duplicate'&&mapping.mappings.some(m=>m.regionId===c.region&&m.status==='AMBIGUOUS_MAPPING');
 return {flagged:matched.length>0||ambiguity,confirmed:matched.length>0,issueIds:matched.map(x=>x.issueId),unknown:unknown.map(x=>x.reason),ambiguity,
  otherIssues:(diff.issues??[]).filter(i=>!matched.includes(i)).map(x=>x.issueId)};
}
let server,browser;
const results={schemaVersion:1,kind:'ENGINE_MUTATION_COMPARISON_NOT_MODEL_AB',baselineCommit:'2d0de48ec6a8c6f5a94ca3338b8d221cf8d3dd90',candidateCommit:'49a4b78a854ccc183e5872a42429960528cf2f33',
 syntheticReference:true,realVue:true,modelCalls:0,scope:'24 targeted defect cases (12 each), 24 matched healthy target checks; explicit mapping hints in primary suite; flags include ambiguity only for duplicate; no repair or token claims',cases:[],hintless:[]};
try{
 await fs.mkdir(path.join(app,'src'),{recursive:true});await fs.mkdir(proof,{recursive:true});
 await save(path.join(app,'package.json'),{name:'heldout-vue',private:true,type:'module'});
 await fs.writeFile(path.join(app,'index.html'),'<html><head><meta charset="UTF-8"></head><body><div id="app"></div><script type="module" src="/src/main.js"></script></body></html>');
 await fs.writeFile(path.join(app,'vite.config.mjs'),"import {defineConfig} from 'vite'; import vue from '@vitejs/plugin-vue'; export default defineConfig({plugins:[vue()]});");
 await fs.writeFile(path.join(app,'src/main.js'),"import {createApp} from 'vue';import App from './App.vue';createApp(App).mount('#app');");
 await fs.writeFile(path.join(app,'src/App.vue'),markup);await fs.writeFile(path.join(proof,'reference.txt'),'Synthetic reference; no Figma access');
 server=spawn(path.join(repo,'node_modules','.bin','vite'),['--host','127.0.0.1','--port','5193','--strictPort'],{cwd:app,stdio:['ignore','ignore','pipe']});
 let stderr='';server.stderr.on('data',x=>stderr+=x);
 let ready=false;for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:5193/')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,200))}
 assert(ready,'Vite unavailable '+stderr);
 browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:375,height:800}});
 for(const layout of variants){
  const folder=path.join(root,layout);await fs.mkdir(folder,{recursive:true});
  const raw=path.join(folder,'raw.json'),design=path.join(folder,'design.json');
  await save(raw,{schemaVersion:1,method:'AUTHENTICATED_VIEW_ONLY_BROWSER',synthetic:true,inspectorActor:'synthetic-heldout',frame:{id:'Frame',width:375,height:800},completeInventory:true,regions:reference(layout)});
  call(repo,'inventory.mjs',['--input',raw,'--evidence-root',proof,'--out',design]);
  async function run(mode,hints=true){
   const name=mode+(hints?'':'-hintless'),dir=path.join(folder,name);await fs.mkdir(dir,{recursive:true});
   const url='http://127.0.0.1:5193/?layout='+layout+'&case='+mode+'&hints='+(hints?'on':'off');
   await page.goto(url);await page.locator('[data-case=Photo]').waitFor();await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode().catch(()=>{}))));
   const observed=await truth(page,layout);
   if(mode==='clean')assert(Object.values(observed).every(Boolean),'bad independent clean fixture '+JSON.stringify(observed));
   else assert.equal(observed[mode],false,'mutation did not cause targeted defect: '+mode);
   const runtime=path.join(dir,'runtime.json'),captureStart=now();
   call(repo,'discover-dom.mjs',['--url',url,'--width','375','--height','800','--out',runtime]);
   const captureMs=Math.round(now()-captureStart),engines={};
   for(const [version,base] of [['6.4.3',old],['6.4.4',repo]]){
    const mp=path.join(dir,version+'-map.json'),dp=path.join(dir,version+'-diff.json'),start=now();
    call(base,'match-regions.mjs',['--design',design,'--runtime',runtime,'--out',mp],[0,2]);
    call(base,'detect.mjs',['--design',design,'--runtime',runtime,'--mapping',mp,'--out',dp]);
    engines[version]={mapping:await load(mp),diff:await load(dp),ms:Math.round(now()-start)};
   }
   return {observed,captureMs,engines};
  }
  const clean=await run('clean');
  for(const c of cases){
   const mutation=await run(c.id);
   const row={layout,case:c.id,target:c.region,properties:c.props,note:c.note??null,independentClean:clean.observed[c.id],independentDefect:!mutation.observed[c.id],captureMs:mutation.captureMs,engines:{}};
   for(const version of ['6.4.3','6.4.4']){
    const x=mutation.engines[version],y=clean.engines[version];
    row.engines[version]={defect:flag(x.diff,x.mapping,c),healthy:flag(y.diff,y.mapping,c),analysisMs:x.ms};
   }
   results.cases.push(row);console.log('MUTATION '+JSON.stringify(row));await save(out,results);
  }
  // Separate exploratory stress test: no data-design-qa hint, clean and actual width mutation.
  for(const mode of ['clean','width']){
   const x=await run(mode,false);
   const entry={layout,mode,engines:{}};
   for(const v of ['6.4.3','6.4.4'])entry.engines[v]={counts:x.engines[v].mapping.counts,issues:x.engines[v].diff.issues.map(i=>i.issueId),unknown:x.engines[v].diff.unknown.length,
    widthFlag:flag(x.engines[v].diff,x.engines[v].mapping,cases[0]).flagged};
   results.hintless.push(entry);console.log('HINTLESS '+JSON.stringify(entry));
  }
 }
 results.summary={};
 for(const v of ['6.4.3','6.4.4']){
  const xs=results.cases.map(c=>c.engines[v]),tp=xs.filter(x=>x.defect.flagged).length,fp=xs.filter(x=>x.healthy.flagged).length;
  results.summary[v]={targetedDefects:xs.length,flagged:tp,confirmed:xs.filter(x=>x.defect.confirmed).length,missed:xs.length-tp,healthyChecks:xs.length,falsePositiveHealthyTargets:fp,recall:tp/xs.length,healthyTargetSpecificity:1-fp/xs.length,medianAnalysisMs:xs.map(x=>x.analysisMs).sort((a,b)=>a-b)[Math.floor(xs.length/2)]};
 }
 results.status='MEASURED';await save(out,results);console.log('HELDOUT_RESULTS '+JSON.stringify({summary:results.summary,hintless:results.hintless}));
}finally{
 if(browser)await browser.close();if(server)server.kill('SIGTERM');await fs.rm(root,{recursive:true,force:true});
}
