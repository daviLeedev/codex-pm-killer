#!/usr/bin/env node
/** Visual-first QA: one comparison, optional scoped inspection, one independent recapture after edits.
 * No Figma API, model calls, Gold, pre-build state machine, or exhaustive layer inventory.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {cliArg,load,atomicWrite,fileHash,required,sha256} from '../fidelity/core.mjs';
const dir=path.dirname(fileURLToPath(import.meta.url));
const print=x=>console.log(JSON.stringify(x));
const unique=a=>new Set(a).size===a.length;
const keys=['elementPresent','width','height','x','y','paddingTop','paddingBottom','paddingLeft','paddingRight','gap','rowGap','columnGap','fontSize','fontWeight','lineHeight','letterSpacing','borderRadius','opacity','backgroundColor','color','objectFit','objectPosition','clipContent','alignItems','justifyContent','text','imageLoaded'];
const number=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?\d+(\.\d+)?(px)?$/.test(v)?parseFloat(v):null;
const color=v=>{
 if(typeof v!=='string')return null;
 const s=v.toLowerCase().trim();if(/^#[\da-f]{3}$/.test(s))return '#'+[...s.slice(1)].map(c=>c+c).join('');
 if(/^#[\da-f]{6}$/.test(s))return s;
 const m=s.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/);
 return m&&m.slice(1).every(x=>+x<=255)?'#'+m.slice(1).map(x=>(+x).toString(16).padStart(2,'0')).join(''):null;
};
function match(expected,actual,property,tolerance){
 if(actual===null||actual===undefined||expected===null||expected===undefined)return null;
 if(['backgroundColor','color'].includes(property)){const a=color(expected),b=color(actual);return a&&b?a===b:null}
 if(typeof expected==='number'||number(expected)!==null&&property!=='text'){const a=number(expected),b=number(actual);return a!==null&&b!==null?Math.abs(a-b)<=tolerance:null}
 if(typeof expected==='boolean')return typeof actual==='boolean'?expected===actual:null;
 return typeof actual==='string'&&typeof expected==='string'?actual===expected:null;
}
export async function config(file){
 const c=await load(file);
 required(c&&c.schemaVersion===1&&typeof c.url==='string'&&typeof c.reference==='string','CONFIG_REQUIRED');
 c.appRoot=await fs.realpath(c.appRoot);c.reference=await fs.realpath(c.reference);
 const url=new URL(c.url);
 required(['localhost','127.0.0.1','[::1]'].includes(url.hostname)&&['http:','https:'].includes(url.protocol),'LOCAL_APP_ONLY');
 required(Number.isInteger(c.width)&&Number.isInteger(c.height)&&c.width>0&&c.height>0&&c.width*c.height<=20_000_000,'INVALID_VIEWPORT');
 c.captureMode??='viewport';required(['viewport','fullPage'].includes(c.captureMode),'INVALID_CAPTURE_MODE');
 c.components??=[];required(Array.isArray(c.components)&&c.components.length<=80&&unique(c.components.map(x=>x.id)),'COMPONENT_IDS_REQUIRED');
 for(const x of c.components){
  required(typeof x.id==='string'&&x.id&&typeof x.selector==='string'&&x.selector&&x.box&&['x','y','width','height'].every(k=>Number.isFinite(x.box[k]))&&x.box.width>0&&x.box.height>0,'INVALID_COMPONENT');
 }
 c.checks??=[];required(Array.isArray(c.checks)&&c.checks.length<=200&&unique(c.checks.map(x=>x.id)),'CHECK_IDS_REQUIRED');
 for(const x of c.checks){
  required(typeof x.id==='string'&&x.id&&c.components.some(k=>k.id===x.componentId)&&typeof x.selector==='string'&&keys.includes(x.property)&&['number','string','boolean'].includes(typeof x.expected)&&['FIGMA_UI_MEASURED','FIGMA_UI_OBSERVED'].includes(x.source),'INVALID_TARGET_CHECK');
  x.tolerance??=typeof x.expected==='number'?1:0;
  required(Number.isFinite(x.tolerance)&&x.tolerance>=0&&x.tolerance<=10,'INVALID_TOLERANCE');
 }
 c.referenceSha256=await fileHash(c.reference);return c;
}
export async function newDir(out,c){
 const abs=path.resolve(out);
 required(abs!==c.appRoot&&!abs.startsWith(path.join(c.appRoot,'src')+path.sep)&&abs!==path.join(c.appRoot,'src')&&!abs.startsWith(path.join(c.appRoot,'public')+path.sep)&&abs!==path.join(c.appRoot,'public'),'PRIVATE_OUTPUT_OUTSIDE_SOURCE_REQUIRED');
 await fs.mkdir(path.dirname(abs),{recursive:true});await fs.mkdir(abs,{recursive:false});return abs;
}
async function capture(c,out){
 const require=createRequire(path.join(c.appRoot,'package.json'));
 let chromium;try{({chromium}=require('playwright'))}catch{({chromium}=require('@playwright/test'))}
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 let data,errors=[];
 try{
  const page=await browser.newPage({viewport:{width:c.width,height:c.height},deviceScaleFactor:1,reducedMotion:'reduce'});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(c.url,{waitUntil:'domcontentloaded',timeout:20000});
  required(new URL(page.url()).origin===new URL(c.url).origin,'UNEXPECTED_REDIRECT');
  await page.evaluate(async()=>{
   await document.fonts?.ready;
   await Promise.race([Promise.all([...document.images].map(i=>i.decode().catch(()=>{}))),new Promise(r=>setTimeout(r,3000))]);
  });
  // Explicit component selector is a host proposal. Resolve descendants only within that unique root.
  const collect=()=>page.evaluate(({components,checks,keys})=>{
   const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height}};
   const locator=e=>{let p=e,parts=[];while(p&&p!==document.body){const same=[...p.parentElement.children].filter(x=>x.tagName===p.tagName);parts.unshift(CSS.escape(p.tagName.toLowerCase())+':nth-of-type('+(same.indexOf(p)+1)+')');p=p.parentElement}return 'body'+(parts.length?' > '+parts.join(' > '):'')};
   const visible=e=>{const b=rect(e),s=getComputedStyle(e);if(b.width<=0||b.height<=0||s.visibility!=='visible')return false;for(let p=e;p;p=p.parentElement){const t=getComputedStyle(p);if(t.display==='none'||+t.opacity===0||t.contentVisibility==='hidden')return false}return true};
   const measure=e=>{const b=rect(e),s=getComputedStyle(e),v={...b};
    for(const k of keys)if(!(k in v))v[k]=k==='text'?e.innerText??e.textContent??'':k==='imageLoaded'?e.tagName==='IMG'?e.complete&&e.naturalWidth>0:null:k==='clipContent'?['hidden','clip'].includes(s.overflowX)&&['hidden','clip'].includes(s.overflowY)?true:s.overflowX==='visible'&&s.overflowY==='visible'?false:null:s[k]??null;
    return v};
   const select=(root,s)=>{try{return s===':scope'?[root]:[...root.querySelectorAll(s)]}catch{return null}};
   const scopes=[],observations=[],roots=new Map();
   for(const c of components){
    const hits=select(document,c.selector);
    if(!hits||hits.length!==1||!visible(hits[0])){scopes.push({id:c.id,status:!hits?'INVALID_SELECTOR':hits.length>1?'AMBIGUOUS':'MISSING_OR_HIDDEN',count:hits?.length??null});continue}
    const root=hits[0];roots.set(c.id,root);
    const elements=[root,...root.querySelectorAll('*')].filter(visible),bounded=elements.slice(0,400);
    scopes.push({id:c.id,status:'LOCATED_CANDIDATE',actualBox:rect(root),selector:locator(root),truncated:elements.length>bounded.length,
     nodes:bounded.map(e=>({selector:locator(e),tag:e.tagName.toLowerCase(),text:(e.innerText??e.textContent??'').trim().slice(0,100),box:rect(e),
      computed:Object.fromEntries(['display','position','flexDirection','gap','paddingTop','paddingBottom','paddingLeft','paddingRight','fontSize','fontFamily','lineHeight','objectFit','objectPosition','overflow'].map(k=>[k,getComputedStyle(e)[k]]))}))});
   }
   for(const k of checks){
    const root=roots.get(k.componentId),hits=root?select(root,k.selector):null;
    const scope=scopes.find(s=>s.id===k.componentId);
    if(k.property==='elementPresent'&&((hits&&hits.length<=1)||(k.selector===':scope'&&scope?.status==='MISSING_OR_HIDDEN'))){const found=!!hits?.length&&visible(hits[0]);observations.push({id:k.id,actual:found,selector:found?locator(hits[0]):null,reason:null});continue}
    if(!hits||hits.length!==1||!visible(hits[0])){observations.push({id:k.id,actual:null,selector:null,reason:hits?.length>1?'AMBIGUOUS_SCOPED_SELECTOR':'MISSING_HIDDEN_OR_UNRESOLVED'});continue}
    observations.push({id:k.id,actual:measure(hits[0])[k.property],selector:locator(hits[0]),reason:null});
   }
   return {scopes,observations,brokenImages:[...document.images].filter(e=>visible(e)&&(!e.complete||!e.naturalWidth)).map(locator),horizontalOverflow:document.documentElement.scrollWidth>innerWidth+1};
  },{components:c.components,checks:c.checks,keys});
  const first=await collect();await page.waitForTimeout(200);data=await collect();
  required(JSON.stringify(first)===JSON.stringify(data),'UNSTABLE_CAPTURE');
  await page.screenshot({path:path.join(out,'actual.png'),fullPage:c.captureMode==='fullPage',animations:'disabled',timeout:20000});
 }finally{await browser.close()}
 required(!errors.length,'PAGE_ERRORS:'+errors.slice(0,3).join('; '));
 const by=new Map(data.observations.map(x=>[x.id,x]));
 data.checks=c.checks.map(k=>{const a=by.get(k.id),m=match(k.expected,a.actual,k.property,k.tolerance);return {...k,...a,status:m===null?'NOT_EVALUABLE':m?'MATCH':'MISMATCH'}});
 delete data.observations;return data;
}
export async function compare(c,out){
 required(await fileHash(c.reference)===c.referenceSha256,'REFERENCE_CHANGED');
 const reportPath=path.join(out,'report.json'),configPath=path.join(out,'config.json'),visualPath=path.join(out,'visual.json'),components=path.join(out,'components.json');
 await atomicWrite(configPath,c);await atomicWrite(components,c.components);
 const runtime=await capture(c,out);
 const python=process.env.FIDELITY_PYTHON||(process.platform==='win32'?'python':'python3');
 const r=spawnSync(python,[path.join(dir,'pixels.py'),'--reference',c.reference,'--actual',path.join(out,'actual.png'),'--components',components,'--out',visualPath],{encoding:'utf8',timeout:60000});
 required(r.status===0,'VISUAL_COMPARE_FAILED: '+(r.stderr||r.error?.message||'unknown'));
 const visual=await load(visualPath);
 const report={schemaVersion:1,status:'DIAGNOSTIC_ONLY',referenceSha256:c.referenceSha256,configSha256:await fileHash(configPath),actualSha256:await fileHash(path.join(out,'actual.png')),visual,...runtime,
 warning:'Selectors and expected values are host observations, not independent Gold. Pixel similarity cannot certify interaction, typography or asset provenance.'};
 await atomicWrite(reportPath,report);return report;
}
export function summary(r){return {status:r.status,mae:r.visual.global.mae,hotspots:r.visual.hotspotCount,regions:r.visual.regions,checks:r.checks.map(x=>({id:x.id,status:x.status,expected:x.expected,actual:x.actual})),missingScopes:r.scopes.filter(x=>x.status!=='LOCATED_CANDIDATE').map(x=>x.id)}}
