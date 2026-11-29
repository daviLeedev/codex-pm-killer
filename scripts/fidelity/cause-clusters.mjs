#!/usr/bin/env node
/** Rank evidence-linked repair hypotheses without pretending correlation proves CSS causality. */
import {cliArg,load,fileHash,atomicWrite,required} from './core.mjs';
const diffPath=cliArg('issues'),tracePath=cliArg('trace'),out=cliArg('out');
required(diffPath&&tracePath&&out,'Usage: cause-clusters.mjs --issues DIFF --trace TRACE --out PLAN');
const [d,t]=await Promise.all([load(diffPath),load(tracePath)]);
required(d.status==='ISSUES_RECORDED'&&t.inputIssuesSha256===await fileHash(diffPath),'TRACE_DIFF_BINDING_REQUIRED');
const kebab=s=>String(s??'').replace(/[A-Z]/g,x=>'-'+x.toLowerCase());
const priority={P0:0,P1:1,P2:2},clusters=[],assigned=new Set();
const blocking=d.issues.filter(i=>['P0','P1'].includes(i.severity));
const traceById=new Map((t.issues??[]).map(x=>[x.issueId,x]));
function make(issues,hypothesis){
 const properties=new Set(issues.map(i=>kebab(i.comparison?.property)));
 if(hypothesis.kind==='SHARED_PARENT_OFFSET')for(const p of ['margin','margin-top','margin-left','padding','padding-top','padding-left','gap','row-gap','column-gap','align-items','justify-content','position','top','left','transform'])properties.add(p);
 const cssCandidates=[];
 for(const i of issues){
 const traced=traceById.get(i.issueId);
 const candidates=hypothesis.kind==='SHARED_PARENT_OFFSET'?[...(traced?.ancestorRules??[]),...(traced?.rules??[])]:[...(traced?.rules??[]),...(traced?.ancestorRules??[])];
 for(const r of candidates){
  const props=(r.cssProperties??[]).filter(p=>properties.has(p.name));
  if(props.length)cssCandidates.push({issueId:i.issueId,selector:r.selector,sourceFile:r.source?.localFile??null,sourceGrade:r.source?.grade,ancestorDepth:r.ancestorDepth??0,properties:props});
 }
 }
 const severity=issues.some(x=>x.severity==='P0')?'P0':'P1';
 clusters.push({clusterId:'cluster:'+issues.map(x=>x.issueId).sort().join('|'),issueIds:issues.map(x=>x.issueId),severity,hypothesis,
  affectedRegionIds:[...new Set(issues.flatMap(i=>[i.regionId,...(i.impactRegionIds??[])]).concat(hypothesis.parentId?[hypothesis.parentId]:[]))],
  cssCandidates:cssCandidates.slice(0,12),requireFullPageRegression:true,requireExplicitTargetMatches:true});
 for(const i of issues)assigned.add(i.issueId);
}
for(const i of blocking.filter(x=>x.severity==='P0'&&x.category==='STRUCTURE'))make([i],{kind:'STRUCTURAL_MISSING',confidence:'MEASURED_MAPPING_CANDIDATE'});
for(const h of d.rootCauseCandidates??[]){
 const related=blocking.filter(i=>!assigned.has(i.issueId)&&h.affectedRegionIds?.includes(i.regionId)&&i.comparison?.property===h.axis);
 if(related.length>=2)make(related,{kind:'SHARED_PARENT_OFFSET',parentId:h.parentId,axis:h.axis,delta:h.commonDelta,confidence:'CORRELATION_REQUIRES_CAUSAL_TEST'});
}
for(const i of blocking)if(!assigned.has(i.issueId))make([i],{kind:'LOCAL_RULE_OR_COMPONENT',confidence:'CANDIDATE_ONLY'});
clusters.sort((a,b)=>priority[a.severity]-priority[b.severity]||b.issueIds.length-a.issueIds.length||a.clusterId.localeCompare(b.clusterId));
await atomicWrite(out,{schemaVersion:1,status:'CAUSE_CLUSTERS_READY',inputIssuesSha256:await fileHash(diffPath),inputTraceSha256:await fileHash(tracePath),clusters,
 limitation:'Shared offset and matched rules are hypotheses; only a fresh same-scope patch measurement confirms improvement.'});
console.log(JSON.stringify({clusters:clusters.length,blocking:blocking.length}));
