#!/usr/bin/env node
/** Deterministic decomposition of an observed design inventory. No Figma API, no page-specific names. */
import {cliArg,load,fileHash,atomicWrite,required,sha256} from './core.mjs';
const input=cliArg('design'),out=cliArg('out'),maxCost=Number(cliArg('max-cost','30'));
required(input&&out&&Number.isInteger(maxCost)&&maxCost>=6&&maxCost<=100,'Usage: region-planner.mjs --design VERIFIED.json --out PLAN.json [--max-cost 30]');
const d=await load(input);
required(d.schemaVersion===1&&d.status==='VERIFIED_EVIDENCE_FILES'&&Array.isArray(d.regions)&&d.regions.length>0&&d.regions.length<=5000,'VERIFIED_DESIGN_INVENTORY_REQUIRED');
required(Number.isFinite(d.frame?.width)&&d.frame.width>0&&Number.isFinite(d.frame?.height)&&d.frame.height>0,'INVALID_FRAME');
const by=new Map(),children=new Map([[null,[]]]);
for(const r of d.regions){
 required(typeof r.id==='string'&&r.id&&!by.has(r.id)&&typeof r.role==='string'&&Number.isInteger(r.order)&&r.order>=0,'INVALID_OR_DUPLICATE_REGION');
 required(['FIGMA_UI_MEASURED','FIGMA_UI_OBSERVED'].includes(r.source),'UNOBSERVED_REGION:'+r.id);
 by.set(r.id,r);children.set(r.id,[]);
}
for(const r of by.values()){
 const parent=r.parentId??null;required(children.has(parent)&&parent!==r.id,'UNKNOWN_OR_SELF_PARENT:'+r.id);children.get(parent).push(r.id);
}
const norm=x=>String(x??'').toLowerCase().trim();
const numeric=(r,k)=>Number.isFinite(r.box?.[k])?r.box[k]:null;
const ordered=(a,b)=>by.get(a).order-by.get(b).order||a.localeCompare(b);
for(const ids of children.values()){ids.sort(ordered);required(new Set(ids.map(id=>by.get(id).order)).size===ids.length,'DUPLICATE_SIBLING_ORDER')}
const seen=new Set(),active=new Set(),stats=new Map(),desc=new Map(),patterns=new Map();
const leafCost=r=>1+(r.text?1:0)+(r.assetKind&&!['none','NONE'].includes(r.assetKind)?2:0)+Math.min(3,Math.ceil(Object.keys(r.style??{}).length/5));
const layoutKeys=['display','layoutMode','flexDirection','gap','paddingTop','paddingBottom','paddingLeft','paddingRight','alignItems','justifyContent','backgroundColor','borderRadius'];
const shape=r=>{
 const b=r.box??{},s=r.style??{};
 return [norm(r.role),r.text!=null?'text':'no-text',r.assetKind??null,
  ...['width','height'].map(k=>Number.isFinite(b[k])?Math.round(b[k]*2)/2:null),
  ...layoutKeys.map(k=>s[k]??null)];
};
function walk(id,depth){
 required(depth<=128&&!active.has(id)&&!seen.has(id),'CYCLE_OR_EXCESSIVE_DEPTH:'+id);
 active.add(id);seen.add(id);
 const kids=children.get(id);for(const k of kids)walk(k,depth+1);
 const r=by.get(id),list=[id,...kids.flatMap(k=>desc.get(k))];desc.set(id,list);
 const cost=leafCost(r)+kids.reduce((n,k)=>n+stats.get(k).cost,0);
 const fingerprint=sha256(Buffer.from(JSON.stringify([shape(r),kids.map(k=>stats.get(k).fingerprint)])));
 stats.set(id,{cost,fingerprint,depth});active.delete(id);
 if(kids.length&&list.length>=2&&numeric(r,'width')>0&&numeric(r,'height')>0){if(!patterns.has(fingerprint))patterns.set(fingerprint,[]);patterns.get(fingerprint).push(id)}
}
for(const id of children.get(null))walk(id,0);
required(seen.size===by.size,'UNREACHABLE_OR_CYCLIC_TREE');
const tasks=[],owner=new Map();
const bound=ids=>{
 const boxes=ids.map(id=>by.get(id).box).filter(b=>b&&['x','y','width','height'].every(k=>Number.isFinite(b[k]))&&b.width>0&&b.height>0);
 if(!boxes.length)return null;
 const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
 return {x,y,width:Math.max(...boxes.map(b=>b.x+b.width))-x,height:Math.max(...boxes.map(b=>b.y+b.height))-y};
};
const important=r=>['navigation','main','region','form','dialog','table','list','card','header','footer','section'].includes(norm(r.role))||Object.keys(r.style??{}).some(k=>['backgroundColor','layoutMode','display','gap','paddingTop','paddingBottom'].includes(k)&&r.style[k]!=null);
const meaningful=id=>children.get(id).length>0&&(important(by.get(id))||stats.get(id).cost>=Math.ceil(maxCost/3));
function create(kind,roots,ids,dep,why){
 const taskId='T'+String(tasks.length+1).padStart(3,'0'),b=bound(ids),p=by.get(roots[0])?.parentId??null;
 const cost=ids.reduce((n,id)=>n+leafCost(by.get(id)),0);
 const t={taskId,kind,rootRegionIds:roots,regionIds:ids,requiredRegionIds:ids.filter(id=>by.get(id).required!==false),
  dependsOn:dep?[dep]:[],parentRegionId:p,complexity:cost,bounds:b,reason:why,
  layoutContextRegionIds:p?[p]:[],adjacentTaskIds:[],reuseCandidates:[]};
 for(const id of ids){required(!owner.has(id),'DUPLICATE_OWNERSHIP:'+id);owner.set(id,taskId)}
 tasks.push(t);return t;
}
function near(a,b){
 const x=by.get(a).box,y=by.get(b).box;
 if(!x||!y||!['x','y','width','height'].every(k=>Number.isFinite(x[k])&&Number.isFinite(y[k])))return false;
 const dx=Math.max(0,x.x-(y.x+y.width),y.x-(x.x+x.width)),dy=Math.max(0,x.y-(y.y+y.height),y.y-(x.y+x.height));
 const horizontalOverlap=Math.min(x.x+x.width,y.x+y.width)-Math.max(x.x,y.x);
 const verticalOverlap=Math.min(x.y+x.height,y.y+y.height)-Math.max(x.y,y.y);
 return (horizontalOverlap>0||verticalOverlap>0)&&Math.hypot(dx,dy)<=Math.max(8,Math.min(d.frame.width,d.frame.height)*.035);
}
function partition(ids,dep){
 let batch=[],cost=0;
 function flush(){if(batch.length){create('SECTION',batch,batch.flatMap(id=>desc.get(id)),dep,batch.length>1?'Adjacent low-complexity siblings':'Independent subtree');batch=[];cost=0}}
 for(const id of ids){
  const s=stats.get(id),r=by.get(id),kids=children.get(id);
  if(kids.length&&s.cost>maxCost){
   flush();const scaffold=create('SCAFFOLD',[id],[id],dep,'Parent layout before complex descendant sections');partition(kids,scaffold.taskId);
  }else if(meaningful(id)){
   flush();create('SECTION',[id],desc.get(id),dep,'Observed meaningful subtree');
  }else{
   if(batch.length&&(cost+s.cost>maxCost||!near(batch.at(-1),id)))flush();
   batch.push(id);cost+=s.cost;
  }
 }
 flush();
}
for(const root of children.get(null)){
 const kids=children.get(root);
 if(kids.length){const scaffold=create('SCAFFOLD',[root],[root],null,'Frame geometry and common layout prerequisites');partition(kids,scaffold.taskId)}
 else create('SECTION',[root],[root],null,'Standalone observed region');
}
required(owner.size===by.size,'INCOMPLETE_REGION_OWNERSHIP');
const index=new Map(tasks.map(t=>[t.taskId,t]));
const sequence=new Map(tasks.map((t,i)=>[t.taskId,i]));
for(const ids of children.values()){
 for(let i=1;i<ids.length;i++){
  const a=owner.get(ids[i-1]),b=owner.get(ids[i]);if(a!==b){index.get(a).adjacentTaskIds.push(b);index.get(b).adjacentTaskIds.push(a)}
 }
}
const repeated=[];
for(const [fingerprint,ids] of patterns){
 const groups=new Map();
 for(const id of ids){const p=by.get(id).parentId??null;if(!groups.has(p))groups.set(p,[]);groups.get(p).push(id)}
 for(const [parentId,instances] of groups){
  if(instances.length<2)continue;
  instances.sort(ordered);
  const record={patternId:'R'+String(repeated.length+1).padStart(3,'0'),fingerprint,parentRegionId:parentId,instanceRegionIds:instances,taskIds:[...new Set(instances.map(id=>owner.get(id)))],
   limitation:'Structural/style similarity only. Inspect content, variants and actual behavior before component reuse.'};
  repeated.push(record);for(const id of record.taskIds)index.get(id).reuseCandidates.push(record.patternId);
 }
}
for(const t of tasks){
 t.adjacentTaskIds=[...new Set(t.adjacentTaskIds)].sort();
 t.integrationRegionIds=[...new Set([...t.layoutContextRegionIds,...t.adjacentTaskIds.flatMap(id=>index.get(id).rootRegionIds)])];
 required(t.dependsOn.every(id=>index.has(id)&&sequence.get(id)<sequence.get(t.taskId)),'DEPENDENCY_ORDER_INVALID');
}
const report={schemaVersion:1,status:'REGION_PLAN_READY',designSha256:await fileHash(input),frameId:d.frame.id,policy:{maxCost,partition:'observed hierarchy + measured sibling geometry + complexity + semantic role/style signals',dependency:'ancestor scaffold first; adjacent regions recheck at integration',notModelGenerated:true},
 tasks,repeatedComponentCandidates:repeated,coverage:{totalRegions:by.size,assignedRegions:owner.size,requiredRegions:[...by.values()].filter(r=>r.required!==false).length,assignedRequiredRegions:[...owner.keys()].filter(id=>by.get(id).required!==false).length},
 finalIntegration:{required:true,regionIds:[...by.keys()].sort(),checks:['full-screen capture','cross-section spacing/alignment','shared component variants','asset identity/crop/scroll','independent final review']},
 limitations:['Semantic boundaries are deterministic hypotheses based on supplied observed inventory, not image segmentation or guaranteed optimal architecture.','Missing Figma observations cannot be recovered by planning.','Repeated shapes do not prove interchangeable behavior.','No region is dropped or marked visually correct by the planner.']};
await atomicWrite(out,report);console.log(JSON.stringify({status:report.status,tasks:tasks.length,scaffolds:tasks.filter(t=>t.kind==='SCAFFOLD').length,regions:owner.size,repeatedPatterns:repeated.length}));
