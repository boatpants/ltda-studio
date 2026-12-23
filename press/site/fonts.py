# Cuts each font down to the letters the site uses. "0" always stays: browsers measure ch with it.
import json,os,subprocess
from fontTools.ttLib import TTFont; from fontTools import subset; from fontTools.varLib import instancer
H=os.path.dirname(os.path.abspath(__file__))
words=json.loads(subprocess.run(["node","--input-type=module","-e",f"import * as S from '{H}/site.mjs';const w=[],go=o=>typeof o==='string'?w.push(o):(o.in||[]).forEach(go);S.pages.forEach(p=>go(p.top));console.log(JSON.stringify(w.join('')))"],capture_output=True,text=True,check=True).stdout)
def cut(f,chars,out):
    o=subset.Options(); o.flavor="woff2"; o.layout_features=["kern","liga","ccmp","mark","mkmk","calt"]; o.name_IDs=[]; o.hinting=False
    s=subset.Subsetter(o); s.populate(text="".join(chars)); s.subset(f); f.flavor="woff2"; f.save(f"{H}/fonts/{out}"); print(out,os.path.getsize(f"{H}/fonts/{out}"),"bytes")
json.dump(sorted(set(words)),open(f"{H}/fonts/letters.json","w"),ensure_ascii=False)
cut(TTFont(os.environ["BODY_FONT"]),set(words+words.upper()+"0"),"body.woff2")
cut(instancer.instantiateVariableFont(TTFont(os.environ["TITLE_FONT"]),{"wght":800}),set("ALEXIVY-TOWNLEYPROJECTS 0"),"title.woff2")
