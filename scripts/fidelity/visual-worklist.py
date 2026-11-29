#!/usr/bin/env python3
"""Prioritize visual discrepancies using independently captured same-size PNGs and mapped design regions.
A worklist is diagnostic, not automatic proof or a new independent scoring rubric."""
import argparse, json, hashlib, math
from pathlib import Path
from PIL import Image, ImageChops, ImageStat
p=argparse.ArgumentParser()
for flag in ('reference','reference-sha256','actual','runtime','design','mapping','out'): p.add_argument('--'+flag,required=True)
a=p.parse_args()
def load(p): return json.loads(Path(p).read_text(encoding='utf-8'))
def sha(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()
d=load(a.design); m=load(a.mapping); runtime=load(a.runtime)
if sha(a.reference)!=a.reference_sha256 or sha(a.actual)!=runtime.get('screenshotSha256') or sha(a.design)!=m.get('designSha256') or sha(a.runtime)!=m.get('runtimeSha256'): raise SystemExit('VISUAL_EVIDENCE_HASH_MISMATCH')
with Image.open(a.reference) as im: ref=im.convert('RGB')
with Image.open(a.actual) as im: act=im.convert('RGB')
if ref.size!=act.size: raise SystemExit('SAME_SIZE_REQUIRED_NO_RESIZE')
regions={x['id']:x for x in d['regions']}; nodes={x['id']:x for x in runtime['elements']}
rows=[]; unknown=[]
for link in m['mappings']:
 r=regions[link['regionId']]; box=r.get('box') or {}; node=nodes.get(link.get('nodeId'))
 if link['status']!='MATCHED_CANDIDATE' or not node or not all(isinstance(box.get(k),(int,float)) for k in ('x','y','width','height')):
  unknown.append({'regionId':r['id'],'reason':'REGION_NOT_MAPPED_OR_NO_BOUNDS'});continue
 x,y,w,h=(box[k] for k in ('x','y','width','height'))
 rect=(max(0,math.floor(x)),max(0,math.floor(y)),min(ref.width,math.ceil(x+w)),min(ref.height,math.ceil(y+h)))
 if rect[2]<=rect[0] or rect[3]<=rect[1]:
  unknown.append({'regionId':r['id'],'reason':'OUTSIDE_CAPTURE_CHECK_SCROLL_STATE'});continue
 diff=ImageChops.difference(ref.crop(rect),act.crop(rect)); mean=sum(ImageStat.Stat(diff).mean)/3
 # Geometry is a measured hypothesis, not automatically a causal CSS diagnosis.
 actual=node.get('box') or {}; delta={k:actual[k]-box[k] for k in ('x','y','width','height') if isinstance(actual.get(k),(int,float))}
 hints=[]
 if any(abs(v)>1 for v in delta.values()): hints.append('GEOMETRY_OR_PARENT_LAYOUT')
 if r.get('text') is not None: hints.append('GLYPH_FONT_LINEBOX_AND_WRAP')
 if r.get('assetKind') or r.get('role') in ('img','image','icon'): hints.append('ASSET_IDENTITY_CROP_VECTOR_AND_SCROLL')
 if not hints: hints.append('FILL_BORDER_SHADOW_OR_CHILD_LAYOUT')
 rows.append({'regionId':r['id'],'selector':link.get('selector'),'rect':rect,'meanAbsRgb':round(mean,5),'pixelArea':(rect[2]-rect[0])*(rect[3]-rect[1]),'geometryDelta':delta,'hypotheses':hints})
rows.sort(key=lambda r:-r['meanAbsRgb'])
report={'schemaVersion':1,'status':'VISUAL_DIAGNOSTIC_WORKLIST','referenceSha256':a.reference_sha256,'runtimeSha256':sha(a.runtime),'mappingSha256':sha(a.mapping),'fullMeanAbsRgb':sum(ImageStat.Stat(ImageChops.difference(ref,act)).mean)/3,'regions':rows,'unknown':unknown,'warning':'Overlapping regions are not additive. Pixel differences include rendering/asset/state variance; inspect actual CSS and remeasure. Never use as hidden Gold.'}
Path(a.out).write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'status':report['status'],'regions':len(rows),'unknown':len(unknown)}))
