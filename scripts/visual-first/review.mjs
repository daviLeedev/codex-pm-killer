#!/usr/bin/env node
/** Full visual-first CLI. Comparison implementation is shared byte-for-byte with C. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {cliArg,load,atomicWrite,fileHash,required} from '../fidelity/core.mjs';
import {config,newDir,compare,summary} from './compare-core.mjs';
const op=process.argv[2],dir=path.dirname(fileURLToPath(import.meta.url));
const print=x=>console.log(JSON.stringify(x));
const unique=a=>new Set(a).size===a.length;
async function verifiedReport(folder){
 const r=await load(path.join(folder,'report.json')),c=await load(path.join(folder,'config.json'));
 required(r.status==='DIAGNOSTIC_ONLY'&&r.configSha256===await fileHash(path.join(folder,'config.json'))&&r.actualSha256===await fileHash(path.join(folder,'actual.png'))&&r.referenceSha256===await fileHash(c.reference),'BASELINE_EVIDENCE_CHANGED');
 return {r,c};
}
if(op==='compare'){
 const c=await config(cliArg('config')),out=await newDir(cliArg('out'),c);
 print({report:path.join(out,'report.json'),...summary(await compare(c,out))});
}else if(op==='inspect'){
 const folder=await fs.realpath(cliArg('before')), {r,c}=await verifiedReport(folder);
 const component=cliArg('component'),hotspot=cliArg('hotspot');
 const h=hotspot!==null?r.visual.hotspots[Number(hotspot)]:null;
 required(component||h,'COMPONENT_OR_HOTSPOT_REQUIRED');
 const overlap=(a,b)=>Math.min(a.x+a.width,b.x+b.width)>Math.max(a.x,b.x)&&Math.min(a.y+a.height,b.y+b.height)>Math.max(a.y,b.y);
 const selected=r.scopes.filter(x=>component?x.id===component:h&&x.actualBox&&overlap(x.actualBox,h.box));
 const scopes=selected.map(x=>({...x,nodes:(x.nodes??[]).filter(n=>!h||overlap(n.box,h.box)).slice(0,30)}));
 const checks=r.checks.filter(x=>selected.some(s=>s.id===x.componentId));
 // CDP trace is optional and uses existing real measured mismatch contract, not fabricated errors.
 let trace=null;
 if(process.argv.includes('--trace')){
  const issues=checks.filter(x=>x.status==='MISMATCH'&&x.selector).slice(0,5).map(x=>({issueId:x.id,regionId:x.componentId,domSelector:x.selector,comparison:{property:x.property}}));
  if(issues.length){
   const input=path.join(folder,'trace-input.json'),out=path.join(folder,'trace.json');
   await atomicWrite(input,{status:'ISSUES_RECORDED',issues});
   const t=spawnSync(process.execPath,[path.resolve(dir,'../fidelity/trace-css.mjs'),'--url',c.url,'--issues',input,'--out',out,'--project-root',c.appRoot,'--width',String(c.width),'--height',String(c.height)],{cwd:c.appRoot,encoding:'utf8',timeout:60000});
   required([0,2].includes(t.status),'TRACE_FAILED:'+t.stderr);trace=out;
  }
 }
 print({component,hotspot:h,scopes,checks,trace,next:'Inspect actual Figma properties and relevant source. Do not equate a pixel hotspot with a proven CSS cause.'});
}else if(op==='verify'){
 const folder=await fs.realpath(cliArg('before')), {r:before,c}=await verifiedReport(folder);
 const ids=(cliArg('targets','')).split(',').filter(Boolean),regions=(cliArg('regions','')).split(',').filter(Boolean);
 required(ids.length+regions.length>0&&unique(ids)&&unique(regions),'EXPLICIT_REPAIR_TARGET_REQUIRED');
 required(ids.every(id=>before.checks.some(x=>x.id===id&&x.status==='MISMATCH')),'TARGET_MUST_BE_PREVIOUS_MEASURED_MISMATCH');
 required(regions.every(id=>before.visual.regions.some(x=>x.id===id&&x.status==='MEASURED'&&x.mae>0)),'VISUAL_TARGET_MUST_HAVE_MEASURED_DIFFERENCE');
 const out=await newDir(cliArg('out'),c),after=await compare(c,out);
 const am=new Map(after.checks.map(x=>[x.id,x])),ar=new Map(after.visual.regions.map(x=>[x.id,x])),reasons=[];
 const targetComponents=new Set([...regions,...before.checks.filter(x=>ids.includes(x.id)).map(x=>x.componentId)]);
 for(const id of ids)if(am.get(id)?.status!=='MATCH')reasons.push('TARGET_NOT_MATCH:'+id);
 for(const id of regions)if(!(ar.get(id)?.status==='MEASURED'&&ar.get(id).mae<before.visual.regions.find(x=>x.id===id).mae&&after.scopes.find(x=>x.id===id)?.status==='LOCATED_CANDIDATE'))reasons.push('VISUAL_TARGET_NOT_IMPROVED_OR_UNMAPPED:'+id);
 for(const x of before.checks)if(x.status==='MATCH'&&am.get(x.id)?.status!=='MATCH')reasons.push('MEASURED_REGRESSION:'+x.id);
 for(const x of before.scopes)if(x.status==='LOCATED_CANDIDATE'&&after.scopes.find(y=>y.id===x.id)?.status!=='LOCATED_CANDIDATE')reasons.push('COMPONENT_LOST:'+x.id);
 for(const x of before.visual.regions)if(x.status==='MEASURED'&&!targetComponents.has(x.id)&&(!(ar.get(x.id)?.status==='MEASURED')||ar.get(x.id).mae>x.mae+.15))reasons.push('OUTSIDE_COMPONENT_WORSENED:'+x.id);
 for(const x of before.visual.regions)if(x.status==='MEASURED'&&targetComponents.has(x.id)&&ar.get(x.id)?.status==='MEASURED'&&ar.get(x.id).mae>x.mae+.15)reasons.push('TARGET_COMPONENT_PIXEL_REGRESSION:'+x.id);
 if(after.visual.global.mae>before.visual.global.mae+.05)reasons.push('GLOBAL_PIXEL_REGRESSION');
 if(after.brokenImages.some(x=>!before.brokenImages.includes(x)))reasons.push('NEW_BROKEN_IMAGE');
 if(!before.horizontalOverflow&&after.horizontalOverflow)reasons.push('NEW_HORIZONTAL_OVERFLOW');
 const verdict={status:reasons.length?'REJECT':ids.length?'MEASURED_TARGETS_RESOLVED_NEEDS_REVIEW':'VISUAL_IMPROVEMENT_NEEDS_REVIEW',reasons,targets:ids,regions,beforeMae:before.visual.global.mae,afterMae:after.visual.global.mae,
 warning:'No source edits or automatic rollback. Revert only your own rejected changes. Full-page RGB and declared checks cannot prove all unobserved behavior; review scroll, fonts and interaction independently.'};
 await atomicWrite(path.join(out,'verdict.json'),verdict);print(verdict);if(reasons.length)process.exitCode=2;
}else throw Error('Usage: review.mjs compare --config FILE --out NEW_DIR | inspect --before DIR --component ID or --hotspot INDEX [--trace] | verify --before DIR --out NEW_DIR --targets CHECK_IDS or --regions COMPONENT_IDS');
