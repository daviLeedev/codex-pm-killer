#!/usr/bin/env python3
"""Visual discrepancy localization; identical capture dimensions required. No implicit alignment or masks."""
import argparse, json, math
from pathlib import Path
from PIL import Image, ImageChops, ImageStat

def analyze(reference, actual, components, tile=16, threshold=12):
    if reference.size != actual.size:
        raise ValueError("SAME_SIZE_REQUIRED: capture the same viewport/state, do not resize")
    w,h=reference.size
    if w*h>20_000_000: raise ValueError("IMAGE_SIZE_LIMIT")
    diff=ImageChops.difference(reference,actual)
    def stats(rect):
        crop=diff.crop(rect)
        s=ImageStat.Stat(crop)
        mae=sum(s.mean)/3
        # Max channel difference catches saturated colored detail; tiles suppress isolated AA noise.
        mask=ImageChops.lighter(ImageChops.lighter(*crop.split()[:2]),crop.split()[2])
        count=sum(mask.histogram()[threshold:])
        return {"mae":round(mae,6),"changedFraction":round(count/max(1,crop.width*crop.height),6)}
    grid={}
    for y in range(0,h,tile):
        for x in range(0,w,tile):
            r=(x,y,min(w,x+tile),min(h,y+tile))
            s=stats(r)
            if s["changedFraction"]>=.035 or s["mae"]>=2:
                grid[(x//tile,y//tile)]=r
    hotspots=[]
    while grid:
        start=min(grid); stack=[start]; boxes=[]
        while stack:
            key=stack.pop()
            if key not in grid: continue
            boxes.append(grid.pop(key))
            x,y=key
            stack.extend([(x-1,y),(x+1,y),(x,y-1),(x,y+1)])
        r=(min(b[0] for b in boxes),min(b[1] for b in boxes),max(b[2] for b in boxes),max(b[3] for b in boxes))
        hotspots.append({"box":{"x":r[0],"y":r[1],"width":r[2]-r[0],"height":r[3]-r[1]},"tiles":len(boxes),**stats(r)})
    hotspots.sort(key=lambda x:-(x["mae"]*x["box"]["width"]*x["box"]["height"]))
    regions=[]
    for c in components:
        b=c["box"]
        r=(max(0,math.floor(b["x"])),max(0,math.floor(b["y"])),min(w,math.ceil(b["x"]+b["width"])),min(h,math.ceil(b["y"]+b["height"])))
        if r[2]<=r[0] or r[3]<=r[1]:
            regions.append({"id":c["id"],"status":"OUTSIDE_CAPTURE"});continue
        regions.append({"id":c["id"],"status":"MEASURED",**stats(r)})
    return {"width":w,"height":h,"global":stats((0,0,w,h)),"regions":regions,"hotspots":hotspots[:40],"hotspotCount":len(hotspots),
      "warning":"RGB differences are diagnostic, not proof of cause. Compare same fonts, content, viewport and interaction state. Small differences below tile thresholds may still matter."}

def main():
    p=argparse.ArgumentParser()
    for k in ("reference","actual","components","out"): p.add_argument("--"+k,required=True)
    a=p.parse_args()
    with Image.open(a.reference) as i: ref=i.convert("RGB")
    with Image.open(a.actual) as i: act=i.convert("RGB")
    c=json.loads(Path(a.components).read_text(encoding="utf-8"))
    report=analyze(ref,act,c)
    Path(a.out).write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
if __name__=="__main__": main()
