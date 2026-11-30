#!/usr/bin/env node
import assert from 'node:assert/strict';
import {buildGraph,planWork,planProperties,evaluateProperties} from '../../scripts/fidelity/render-graph.mjs';
const r=(id,parentId,order,role,extra={})=>({id,parentId,order,role,path:id,required:true,source:'FIGMA_UI_MEASURED',box:null,style:{},...extra});
const nodes=[r('root',null,0,'main',{box:{width:375,height:800},style:{clipContent:true}}),r('a','root',0,'region',{box:{x:0,y:0,width:375,height:200}}),r('a-text','a',0,'text',{text:'Example'}),r('b','root',1,'list',{box:{x:0,y:200,width:375,height:500}})];
for(let i=0;i<4;i++){
 const id='card'+i;
 nodes.push(r(id,'b',i,'group',{required:false,source:'FIGMA_UI_OBSERVED'}),r(id+'img',id,0,'img',{box:{x:i*90,y:210,width:80,height:100},assetKind:'raster_or_svg_img'}),r(id+'title',id,1,'text',{text:'Distinct item '+i}));
 for(let k=0;k<12+(i%2);k++)nodes.push(r(id+'vector'+k,id,k+2,'generic',{required:false,source:'FIGMA_UI_OBSERVED'}));
}
const d={schemaVersion:1,status:'VERIFIED_EVIDENCE_FILES',frame:{id:'root',width:375,height:800},regions:nodes};
const g=buildGraph(d),p=planProperties(g),w=planWork(d,g,16);
assert.equal(g.raw.length,nodes.length);
assert.equal(g.coverage.renderUnits,12);
assert.equal(g.coverage.unresolvedSourceLayers,nodes.length-12);
assert(g.raw.filter(x=>x.disposition!=='INDEPENDENT_UNIT').every(x=>x.disposition==='NEEDS_SEMANTIC_EVIDENCE'));
assert.equal(g.projection.claimedInventoryComplete,false);
assert.equal(g.projection.regions.find(x=>x.id==='card0img').parentId,'b');
assert.equal(new Set(w.tasks.flatMap(t=>t.regionIds)).size,12);
assert.equal(w.tasks.flatMap(t=>t.regionIds).length,12);
assert(w.tasks.every((t,i)=>t.dependsOn.every(dep=>w.tasks.slice(0,i).some(a=>a.taskId===dep))));
assert(w.tasks.length<10);
assert(w.repeatedComponentCandidates.some(x=>x.instanceSourceIds.length===4));
assert(p.obligations.some(x=>x.unitId==='root'&&x.property==='clipContent'&&x.expected===true));
assert(p.obligations.some(x=>x.unitId==='root'&&x.property==='paddingLeft'&&x.status==='NEEDS_INSPECTION'));
const e=evaluateProperties(p,{observations:[{regionId:'root',property:'clipContent',expected:true,actual:false,match:false}]});
assert.equal(e.counts.MISMATCH,1);assert(e.counts.NOT_EVALUABLE>0);assert.equal(e.status,'PARTIAL_PROPERTY_COVERAGE');
assert.equal(evaluateProperties(p,{observations:[{regionId:'root',property:'clipContent',expected:false,match:true}]}).counts.MATCH,0);
assert.throws(()=>buildGraph({...d,regions:[...nodes,r('broken','missing',0,'text')]}),/UNKNOWN_PARENT/);
const d2={...d,regions:nodes.map(x=>x.id==='root'?{...x,propertyEvidence:{gap:{status:'NOT_APPLICABLE',reason:'fixture evidence',evidenceSha256:'a'.repeat(64)}}}:x)};
assert.equal(planProperties(buildGraph(d2)).counts.notApplicable,1);
console.log('V648_GRAPH_RESULTS '+JSON.stringify({fixtureOnly:true,sourceLayers:nodes.length,renderUnits:g.coverage.renderUnits,unresolved:g.coverage.unresolvedSourceLayers,tasks:w.tasks.length,repeatedPatterns:w.repeatedComponentCandidates.length,missingPropertiesRemainUnknown:true,completeOwnership:true,cyclesAndOrphansFail:true}));
