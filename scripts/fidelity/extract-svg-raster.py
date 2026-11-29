#!/usr/bin/env python3
"""Extract embedded raster fills from an authorized, validated Figma layer SVG.
Does not access Figma, URLs or the network. Never claims source-photo fidelity from a rendered crop."""
import argparse, base64, hashlib, io, json, re, xml.etree.ElementTree as ET
from pathlib import Path
from PIL import Image
p=argparse.ArgumentParser()
p.add_argument('--svg',required=True); p.add_argument('--expected-sha256',required=True)
p.add_argument('--out',required=True); p.add_argument('--receipt',required=True)
a=p.parse_args()
def sha(b): return hashlib.sha256(b).hexdigest()
raw=Path(a.svg).read_bytes()
if len(raw)>16*1024*1024 or sha(raw)!=a.expected_sha256: raise SystemExit('INVALID_OR_CHANGED_SVG')
receipt=json.loads(Path(a.receipt).read_text(encoding='utf-8'))
if receipt.get('status')!='FIGMA_LAYER_EXPORT_BYTES_VERIFIED' or receipt.get('sha256')!=a.expected_sha256 or receipt.get('method') not in ('COPY_AS_SVG','FIGMA_EXPORT_SVG'): raise SystemExit('AUTHORIZED_VERIFIED_LAYER_RECEIPT_REQUIRED')
if re.search(br'<!DOCTYPE|<!ENTITY',raw,re.I): raise SystemExit('UNSAFE_XML')
root=ET.fromstring(raw)
ns='{http://www.w3.org/2000/svg}'
if root.tag!=ns+'svg': raise SystemExit('SVG_ROOT_REQUIRED')
out=Path(a.out); out.mkdir(parents=True,exist_ok=False)
fills=[]
for el in root.iter(ns+'image'):
 href=el.get('href') or el.get('{http://www.w3.org/1999/xlink}href') or ''
 m=re.fullmatch(r'data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)',href,re.I)
 if not m: continue
 payload=base64.b64decode(re.sub(r'\s','',m[2]),validate=True)
 if len(payload)>16*1024*1024: raise SystemExit('RASTER_SIZE_LIMIT')
 fmt=m[1].lower()
 with Image.open(io.BytesIO(payload)) as im:
  if im.width*im.height>40_000_000 or im.format.lower()!=fmt: raise SystemExit('RASTER_FORMAT_OR_DIMENSION_MISMATCH')
  w,h=im.size; im.verify()
 with Image.open(io.BytesIO(payload)) as im: im.load()
 digest=sha(payload); name=digest+'.'+('jpg' if fmt=='jpeg' else fmt)
 target=out/name
 if not target.exists(): target.write_bytes(payload)
 fills.append({'imageId':el.get('id'),'path':name,'sha256':digest,'width':w,'height':h,
  'svgImageGeometry':{k:el.get(k) for k in ('x','y','width','height','transform','preserveAspectRatio')},
  'source':'AUTHORIZED_SVG_EMBEDDED_RASTER','fullImportedPhotoProven':False,'cropAndScrollCoverageVerified':False})
report={'schemaVersion':1,'status':'EMBEDDED_RASTERS_EXTRACTED_NEEDS_VISUAL_SELECTION' if fills else 'NO_EMBEDDED_RASTER','svgSha256':sha(raw),'regionId':receipt.get('regionId'),'fills':fills,
 'warning':'Extracted bytes may already be cropped/resampled. Multiple fills require visual selection. Compare original and scrolled states independently.'}
(out/'raster-manifest.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'status':report['status'],'fills':len(fills)}))
