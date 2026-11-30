/** v6.4.8: lossless planning projection. Classification is a hypothesis, never visual proof. */
import {required,sha256} from './core.mjs';
const norm=v=>String(v??'').trim().toLowerCase();
const present=v=>v!==null&&v!==undefined&&v!=='';
const measured=r=>Object.values(r.box??{}).some(Number.isFinite)||Object.values(r.style??{}).some(present)||present(r.text)||present(r.assetKind)&&norm(r.assetKind)!=='none';
const role=r=>norm(r.role);
const asset=r=>present(r.assetKind)&&norm(r.assetKind)!=='none';
const text=r=>['text','heading','textbox'].includes(role(r))||present(r.text);
const interactive=r=>['button','link','textbox','input','checkbox','radio','switch','combobox','slider','tab'].includes(role(r));
function classify(r,kids){
 if(interactive(r))return 'INTERACTIVE';
 if(asset(r)||['img','image','icon','vector','svg'].includes(role(r)))return /vector|svg|icon/.test(norm(r.assetKind)+' '+role(r))&&!/raster_or_svg_img/.test(norm(r.assetKind))?'VECTOR_ASSET':'RASTER_OR_VECTOR_ASSET';
 if(kids.length||['main','frame','container','section','region','list','table','navigation','form','dialog','card'].includes(role(r)))return 'LAYOUT';
 if(text(r))return 'TEXT';
 return 'VISUAL_ELEMENT';
}
export function buildGraph(d){
 required(d.schemaVersion===1&&d.status==='VERIFIED_EVIDENCE_FILES'&&Array.isArray(d.regions)&&d.regions.length>0&&d.regions.length<=5000,'VERIFIED_OBSERVED_INVENTORY_REQUIRED');
 const nodes=new Map(),kids=new Map([[null,[]]]);
 for(const r of d.regions){
  required(typeof r.id==='string'&&r.id&&!nodes.has(r.id)&&Number.isInteger(r.order)&&r.order>=0&&['FIGMA_UI_MEASURED','FIGMA_UI_OBSERVED'].includes(r.source),'INVALID_REGION');
  nodes.set(r.id,r);kids.set(r.id,[]);
 }
 for(const r of nodes.values()){const p=r.parentId??null;required(kids.has(p)&&p!==r.id,'UNKNOWN_PARENT');kids.get(p).push(r.id)}
 for(const a of kids.values()){a.sort((x,y)=>nodes.get(x).order-nodes.get(y).order||x.localeCompare(y));required(new Set(a.map(id=>nodes.get(id).order)).size===a.length,'DUPLICATE_SIBLING_ORDER')}
 const roots=kids.get(null);required(roots.length===1,'SINGLE_FRAME_ROOT_REQUIRED');
 const raw=[],units=[],unresolved=[],seen=new Set(),byId=new Map();
 function visit(id,owner,depth){
  required(!seen.has(id)&&depth<=128,'INVALID_TREE');seen.add(id);
  const r=nodes.get(id),keep=owner===null||r.required!==false||measured(r);
  const type=keep?classify(r,kids.get(id)):kids.get(id).length?'STRUCTURAL_CANDIDATE':'UNCLASSIFIED';
  const unitId=keep?id:owner;
  const rec={sourceId:id,sourceParentId:r.parentId??null,unitId,type,disposition:keep?'INDEPENDENT_UNIT':'NEEDS_SEMANTIC_EVIDENCE',required:r.required!==false,evidenceSha256:r.evidenceSha256??null};
  raw.push(rec);byId.set(id,rec);
  if(keep){
   const unit={id,parentId:owner,kind:type,sourceRegionIds:[id],unresolvedSourceIds:[],region:{...r,parentId:owner}};
   units.push(unit);
  }else unresolved.push(id);
  for(const k of kids.get(id))visit(k,unitId,depth+1);
 }
 visit(roots[0],null,0);required(seen.size===nodes.size,'UNREACHABLE_OR_CYCLIC_TREE');
 const um=new Map(units.map(u=>[u.id,u]));
 for(const r of raw)if(r.disposition!=='INDEPENDENT_UNIT'){um.get(r.unitId).sourceRegionIds.push(r.sourceId);um.get(r.unitId).unresolvedSourceIds.push(r.sourceId)}
 // Projection is for planning/runtime matching only; unmeasured records remain explicit in graph.
 const siblingOrders=new Map();
 for(const u of units){const p=u.parentId??null;u.region.order=siblingOrders.get(p)??0;siblingOrders.set(p,u.region.order+1)}
 const projection={...d,claimedInventoryComplete:false,scope:'OBSERVED_RENDER_UNITS_ONLY',regions:units.map(u=>u.region),
 requiredRegionIds:units.filter(u=>u.region.required!==false).map(u=>u.id),
 evidenceFiles:(d.evidenceFiles??[]).filter(e=>um.has(e.regionId)),graphUnresolvedSourceIds:unresolved,
 warning:'Projection is not exhaustive Figma coverage. Every omitted source layer is tracked as unresolved in the rendering graph.'};
 return {schemaVersion:1,status:'RENDER_GRAPH_RECORDED',frame:d.frame,raw,units,projection,unresolvedSourceIds:unresolved,
 coverage:{sourceLayers:raw.length,assignedSourceLayers:raw.length,renderUnits:units.length,requiredUnits:projection.requiredRegionIds.length,unresolvedSourceLayers:unresolved.length},
 limitation:'An unmeasured layer is not assumed decorative or covered by an SVG. Its owner is an inspection hint only. No visual proof or Gold score is generated.'};
}
const box=r=>r.box??{};
const style=r=>r.style??{};
const prop=(r,k)=>['x','y','width','height'].includes(k)?box(r)[k]:k==='text'?r.text:k==='assetKind'?r.assetKind:style(r)[k];
const geometry=['x','y','width','height'];
const layout=['paddingTop','paddingBottom','paddingLeft','paddingRight','gap','alignItems','justifyContent','clipContent'];
const typography=['fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','color','text'];
const appearance=['backgroundColor','borderRadius','opacity'];
const image=['assetKind','objectFit','objectPosition','opacity'];
export function planProperties(graph){
 const obligations=[];
 for(const u of graph.units){
  const r=u.region,kind=u.kind;
  const fields=new Set(geometry);
  if(kind==='LAYOUT'||kind==='INTERACTIVE')layout.forEach(x=>fields.add(x));
  if(kind==='TEXT'||text(r))typography.forEach(x=>fields.add(x));
  if(kind==='LAYOUT'||kind==='VISUAL_ELEMENT'||kind==='INTERACTIVE')appearance.forEach(x=>fields.add(x));
  if(kind.includes('ASSET'))image.forEach(x=>fields.add(x));
  for(const k of Object.keys(r.style??{}))if(present(prop(r,k)))fields.add(k);
  for(const k of fields){
   const value=prop(r,k),p=r.propertyEvidence?.[k];
   const status=present(value)?'OBSERVED':p?.status==='NOT_APPLICABLE'?'NOT_APPLICABLE':p?.status==='NOT_EXPOSED'?'NOT_EXPOSED':'NEEDS_INSPECTION';
   obligations.push({unitId:u.id,property:k,expected:present(value)?value:null,
    status,evidenceSha256:present(value)?r.evidenceSha256??null:p?.evidenceSha256??null,reason:p?.reason??null,
    policy:'Applicability may be resolved by direct evidence; absence is not NOT_APPLICABLE.'});
  }
 }
 const groups=graph.units.filter(u=>u.unresolvedSourceIds.length).map(u=>({unitId:u.id,sourceIds:u.unresolvedSourceIds,action:'Resolve actual render units and asset ownership; do not match every internal vector to DOM or assume coverage.'}));
 return {schemaVersion:1,status:'PROPERTY_PLAN_RECORDED',obligations,unresolvedGroups:groups,counts:{total:obligations.length,observed:obligations.filter(x=>x.status==='OBSERVED').length,needsInspection:obligations.filter(x=>x.status==='NEEDS_INSPECTION').length,notExposed:obligations.filter(x=>x.status==='NOT_EXPOSED').length,notApplicable:obligations.filter(x=>x.status==='NOT_APPLICABLE').length},limitation:'Conservative inspection queue, not a claim every property applies. Missing values never become a match.'};
}
export function evaluateProperties(plan,diff){
 const obs=new Map((diff.observations??[]).map(x=>[JSON.stringify([x.regionId,x.property]),x]));
 const rows=plan.obligations.map(x=>{
  const a=obs.get(JSON.stringify([x.unitId,x.property]));
  const valid=x.status==='OBSERVED'&&a&&JSON.stringify(a.expected)===JSON.stringify(x.expected)&&typeof a.match==='boolean';
  return {...x,evaluation:x.status==='NOT_APPLICABLE'?'NOT_APPLICABLE':valid?(a.match?'MATCH':'MISMATCH'):'NOT_EVALUABLE'};
 });
 const counts={MATCH:0,MISMATCH:0,NOT_EVALUABLE:0,NOT_APPLICABLE:0};for(const x of rows)counts[x.evaluation]++;
 return {schemaVersion:1,status:counts.NOT_EVALUABLE||counts.MISMATCH||plan.unresolvedGroups.length?'PARTIAL_PROPERTY_COVERAGE':'MEASURED_PROPERTIES_CLEAR_NEEDS_VISUAL_REVIEW',counts,rows,unresolvedGroups:plan.unresolvedGroups,
 evaluableRatio:(counts.MATCH+counts.MISMATCH)/Math.max(1,rows.length-counts.NOT_APPLICABLE)};
}
const multiset=values=>{const m=new Map();for(const v of values)m.set(v,(m.get(v)??0)+1);return m};
const similarity=(a,b)=>{let i=0,n=0;for(const k of new Set([...a.keys(),...b.keys()])){i+=Math.min(a.get(k)??0,b.get(k)??0);n+=Math.max(a.get(k)??0,b.get(k)??0)}return n?i/n:0};
export function repeatedCandidates(d,graph){
 const by=new Map(d.regions.map(r=>[r.id,r])),kids=new Map();
 for(const r of d.regions){const p=r.parentId??null;if(!kids.has(p))kids.set(p,[]);kids.get(p).push(r.id)}
 const memo=new Map();
 function sig(id){if(memo.has(id))return memo.get(id);
  const r=by.get(id),list=[role(r)+':'+(asset(r)?'asset':text(r)?'text':'other')],sub=kids.get(id)??[];
  for(const k of sub)list.push(...sig(k).list);
  const s={list,m:multiset(list),size:list.length,hasMeaning:list.some(x=>/asset|:text/.test(x))};
  memo.set(id,s);return s;
 }
 const owner=new Map(graph.raw.map(r=>[r.sourceId,r.unitId])),result=[];
 for(const [p,ids] of kids){
  const eligible=ids.filter(id=>sig(id).size>=3&&sig(id).hasMeaning).sort((a,b)=>by.get(a).order-by.get(b).order);
  const groups=[];
  for(const id of eligible){
   const a=sig(id),g=groups.find(g=>g.every(other=>{
    const b=sig(other);return role(by.get(id))===role(by.get(other))&&Math.min(a.size,b.size)/Math.max(a.size,b.size)>=.65&&similarity(a.m,b.m)>=.8;
   }));
   if(g)g.push(id);else groups.push([id]);
  }
  for(const ids of groups.filter(g=>g.length>=2)){
   const unitIds=[...new Set(ids.flatMap(id=>{const out=[];function walk(k){out.push(owner.get(k));for(const c of kids.get(k)??[])walk(c)}walk(id);return out}))];
   result.push({patternId:'R'+String(result.length+1).padStart(3,'0'),parentSourceId:p,instanceSourceIds:ids,unitIds,confidence:'SIMILAR_STRUCTURE_CANDIDATE_ONLY'});
  }
 }
 return result;
}
export function planWork(d,graph,maxCost=16){
 required(Number.isInteger(maxCost)&&maxCost>=6&&maxCost<=100,'INVALID_COMPLEXITY_LIMIT');
 const units=graph.units,by=new Map(units.map(u=>[u.id,u])),kids=new Map();
 for(const u of units){const p=u.parentId??null;if(!kids.has(p))kids.set(p,[]);kids.get(p).push(u.id)}
 const cost=u=>1+(u.kind.includes('ASSET')?2:u.kind==='TEXT'?1:0)+Math.min(2,Math.ceil(Object.keys(u.region.style??{}).length/6));
 const sub=new Map();function collect(id){const list=[id,...(kids.get(id)??[]).flatMap(collect)];sub.set(id,list);return list}
 for(const id of kids.get(null)??[])collect(id);
 const sum=ids=>ids.reduce((n,id)=>n+cost(by.get(id)),0),tasks=[],owner=new Map();
 function add(kind,ids,roots){
  const taskId='T'+String(tasks.length+1).padStart(3,'0'),scope=new Set(ids);
  const deps=[...new Set(ids.map(id=>by.get(id).parentId).filter(p=>p&&!scope.has(p)).map(p=>owner.get(p)))];
  required(deps.every(Boolean),'PARENT_DEPENDENCY_MISSING');
  const t={taskId,kind,regionIds:ids,rootRegionIds:roots,requiredRegionIds:ids.filter(id=>by.get(id).region.required!==false),dependsOn:deps,complexity:sum(ids),reuseCandidates:[],integrationRegionIds:[]};
  for(const id of ids){required(!owner.has(id),'DUPLICATE_UNIT_TASK');owner.set(id,taskId)}tasks.push(t);
 }
 function partition(ids){
  let batch=[],roots=[];
  const flush=()=>{if(batch.length)add('SECTION',batch,roots);batch=[];roots=[]};
  for(const id of ids){
   const subtree=sub.get(id);
   if(subtree.length>1&&sum(subtree)>maxCost){flush();add('SCAFFOLD',[id],[id]);partition(kids.get(id)??[])}
   else {if(batch.length&&sum(batch)+sum(subtree)>maxCost)flush();batch.push(...subtree);roots.push(id)}
  }
  flush();
 }
 for(const id of kids.get(null)??[]){if((kids.get(id)??[]).length){add('SCAFFOLD',[id],[id]);partition(kids.get(id))}else add('SECTION',[id],[id])}
 required(owner.size===units.length,'UNASSIGNED_RENDER_UNIT');
 const repeated=repeatedCandidates(d,graph);
 for(const t of tasks){
  const own=new Set(t.regionIds);
  t.reuseCandidates=repeated.filter(p=>p.unitIds.some(id=>own.has(id))).map(p=>p.patternId);
  t.integrationRegionIds=[...new Set(t.regionIds.flatMap(id=>{const p=by.get(id).parentId;return p?[p,...(kids.get(p)??[])]:[]}))].filter(id=>!own.has(id));
 }
 return {schemaVersion:1,status:'REGION_PLAN_READY',frameId:d.frame.id,tasks,repeatedComponentCandidates:repeated,coverage:{totalRegions:units.length,assignedRegions:owner.size,requiredRegions:graph.coverage.requiredUnits,assignedRequiredRegions:graph.coverage.requiredUnits,unresolvedSourceLayers:graph.coverage.unresolvedSourceLayers},policy:{maxCost,partition:'render units and subtree cost; small adjacent subtrees batched',notModelGenerated:true},finalIntegration:{required:true,regionIds:units.map(u=>u.id)}};
}
