import base64, hashlib, io, json, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[2]
scripts=root/'scripts/fidelity'
def sha(b): return hashlib.sha256(b).hexdigest()
def put(p,x): p.write_text(json.dumps(x),encoding='utf-8');return sha(p.read_bytes())
with tempfile.TemporaryDirectory() as td:
 p=Path(td)
 img=Image.new('RGB',(80,40),(80,120,180));buf=io.BytesIO();img.save(buf,format='PNG');raw=buf.getvalue()
 svg=p/'input.svg';svg.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><image width="80" height="40" href="data:image/png;base64,'+base64.b64encode(raw).decode()+'"/></svg>')
 receipt=p/'receipt.json';digest=sha(svg.read_bytes())
 put(receipt,{'status':'FIGMA_LAYER_EXPORT_BYTES_VERIFIED','method':'FIGMA_EXPORT_SVG','sha256':digest,'regionId':'Image'})
 subprocess.run([sys.executable,str(scripts/'extract-svg-raster.py'),'--svg',str(svg),'--expected-sha256',digest,'--receipt',str(receipt),'--out',str(p/'fills')],check=True)
 r=json.loads((p/'fills/raster-manifest.json').read_text());assert r['fills'][0]['width']==80 and r['fills'][0]['height']==40
 assert (p/'fills'/r['fills'][0]['path']).read_bytes()==raw
 assert not r['fills'][0]['fullImportedPhotoProven']
 ref=p/'ref.png';actual=p/'actual.png';Image.new('RGB',(40,40),'white').save(ref)
 a=Image.new('RGB',(40,40),'white');a.paste((0,0,0),(0,0,20,20));a.save(actual)
 d=p/'d.json';rt=p/'rt.json';mp=p/'mp.json';out=p/'visual.json'
 dh=put(d,{'regions':[{'id':'Top','role':'text','text':'Example','box':{'x':0,'y':0,'width':20,'height':20}},{'id':'Bottom','box':{'x':20,'y':20,'width':20,'height':20}}]})
 rh=put(rt,{'screenshotSha256':sha(actual.read_bytes()),'elements':[{'id':'top','box':{'x':0,'y':0,'width':20,'height':20}},{'id':'bottom','box':{'x':20,'y':20,'width':20,'height':20}}]})
 put(mp,{'designSha256':dh,'runtimeSha256':rh,'mappings':[{'regionId':'Top','nodeId':'top','selector':'#top','status':'MATCHED_CANDIDATE'},{'regionId':'Bottom','nodeId':'bottom','selector':'#bottom','status':'MATCHED_CANDIDATE'}]})
 args=[sys.executable,str(scripts/'visual-worklist.py'),'--reference',str(ref),'--reference-sha256',sha(ref.read_bytes()),'--actual',str(actual),'--runtime',str(rt),'--design',str(d),'--mapping',str(mp),'--out',str(out)]
 subprocess.run(args,check=True)
 work=json.loads(out.read_text());assert work['regions'][0]['regionId']=='Top' and work['regions'][0]['meanAbsRgb']==255 and work['regions'][1]['meanAbsRgb']==0
 Image.new('RGB',(40,40),'blue').save(actual);assert subprocess.run(args).returncode!=0
 print('V646_VISUAL_ASSET_RESULTS '+json.dumps({'embeddedRasterBytesPreserved':True,'cropClaimNotInvented':True,'visualRegionRanking':True,'changedScreenshotRejected':True}))
