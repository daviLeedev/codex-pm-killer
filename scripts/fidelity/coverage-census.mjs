#!/usr/bin/env node
/** Reconcile visible layer tree census with measured design inventory. Host collects UI evidence only. */
import {cliArg,load,fileHash,atomicWrite,required,verifiedFile,isSha} from './core.mjs';
const censusPath=cliArg('census'),designPath=cliArg('design'),root=cliArg('evidence-root'),out=cliArg('out');
required(censusPath&&designPath&&root&&out,'Usage: coverage-census.mjs --census FILE --design VERIFIED.json --evidence-root DIR --out REPORT.json');
const [c,d]=await Promise.all([load(censusPath),load(designPath)]);
const errors=[],fail=x=>errors.push(x);
required(c.schemaVersion===1&&Array.isArray(c.nodes)&&c.nodes.length>0,'LAYER_CENSUS_REQUIRED');
required(d.status==='VERIFIED_EVIDENCE_FILES'&&Array.isArray(d.regions),'VERIFIED_INVENTORY_REQUIRED');
if(c.method!=='AUTHENTICATED_VIEW_ONLY_BROWSER'||c.frameId!==d.frame.id||!c.actor)fail('WRONG_FRAME_OR_METHOD');
if(!Array.isArray(c.sweeps)||c.sweeps.length<2)fail('TWO_LAYER_PANEL_SWEEPS_REQUIRED');
const nodes=new Map(),regions=new Map(d.regions.map(x=>[x.id,x])),seen=new Set(),order=new Set(),evidence=[];
 const fixtureOnly=c.synthetic===true;
 if(fixtureOnly&&!process.argv.includes('--fixture-only'))fail('SYNTHETIC_CENSUS_REQUIRES_EXPLICIT_FIXTURE_MODE');
async function proof(x,label){
 try{required(isSha(x.evidenceSha256)&&x.evidencePath,'PROOF_REQUIRED');evidence.push(await verifiedFile(root,x.evidencePath,x.evidenceSha256))}
 catch(e){fail(label+': '+e.message)}
}
for(const x of c.nodes){
 if(typeof x.id!=='string'||!x.id||nodes.has(x.id)){fail('DUPLICATE_OR_EMPTY_NODE');continue}
 nodes.set(x.id,x);
 if(typeof x.path!=='string'||!x.path||!Number.isInteger(x.order)||x.order<0||!Number.isInteger(x.childCount)||x.childCount<0)fail('INVALID_NODE_METADATA:'+x.id);
 const key=JSON.stringify([x.parentId??null,x.order]);if(order.has(key))fail('DUPLICATE_ORDER:'+x.id);order.add(key);
 if(x.expanded!==true&&x.childCount>0)fail('COLLAPSED_BRANCH:'+x.id);
 if(x.childrenObserved!==true)fail('CHILDREN_NOT_OBSERVED:'+x.id);
 await proof(x,'NODE_PROOF:'+x.id);
}
if([...nodes.values()].filter(x=>x.parentId==null).length!==1)fail('SINGLE_ROOT_REQUIRED');
for(const x of nodes.values()){
 if(x.parentId!=null&&!nodes.has(x.parentId))fail('ORPHAN:'+x.id);
 if([...nodes.values()].filter(y=>y.parentId===x.id).length!==x.childCount)fail('CHILD_COUNT_MISMATCH:'+x.id);
 let cur=x,visited=new Set();while(cur){if(visited.has(cur.id)){fail('CYCLE:'+x.id);break}visited.add(cur.id);cur=nodes.get(cur.parentId)}
 const r=regions.get(x.id);
 if(!r){fail('UNMEASURED_LAYER:'+x.id);continue}
 seen.add(x.id);
 if(r.path!==x.path||(r.parentId??null)!==(x.parentId??null)||r.order!==x.order)fail('INVENTORY_TREE_MISMATCH:'+x.id);
 if(!['FIGMA_UI_MEASURED','FIGMA_UI_OBSERVED'].includes(r.source))fail('UNOBSERVED_LAYER:'+x.id);
}
for(const id of regions.keys())if(!seen.has(id))fail('INVENTORY_NOT_IN_CENSUS:'+id);
const sweepIds=new Set();
for(const sweep of Array.isArray(c.sweeps)?c.sweeps:[]){
 if(!sweep.id||sweepIds.has(sweep.id))fail('DUPLICATE_SWEEP');sweepIds.add(sweep.id);
 if(!Array.isArray(sweep.nodeIds)||new Set(sweep.nodeIds).size!==sweep.nodeIds.length||sweep.nodeIds.length!==nodes.size||sweep.nodeIds.some(id=>!nodes.has(id)))fail('SWEEP_INCOMPLETE:'+sweep.id);
 if(sweep.reachedTop!==true||sweep.reachedBottom!==true)fail('SCROLL_BOUNDARY_NOT_OBSERVED:'+sweep.id);
 await proof(sweep,'SWEEP_PROOF:'+sweep.id);
}
for(const r of d.regions){
 const entry=(d.evidenceFiles??[]).find(e=>e.regionId===r.id&&e.sha256===r.evidenceSha256);
 if(!entry){fail('MEASUREMENT_PROOF_MISSING:'+r.id);continue}
 await proof({evidencePath:entry.path,evidenceSha256:entry.sha256},'MEASURED_PROOF:'+r.id);
}
const result={schemaVersion:1,fixtureOnly,status:errors.length?'BLOCKED':'CENSUS_RECONCILED',frameId:c.frameId,actor:c.actor,
 designSha256:await fileHash(designPath),censusSha256:await fileHash(censusPath),observedNodes:nodes.size,matchedNodes:seen.size,
 evidenceCount:evidence.length,errors,limitation:'Host-supplied visible UI evidence and census consistency only. No proof of hidden/unexposed Figma nodes or independent authentication.'};
await atomicWrite(out,result);console.log(JSON.stringify(result));if(errors.length)process.exitCode=2;
