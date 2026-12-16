# Варианты иконки и лист размеров: uv run --with cairosvg --with pillow python docs/icon/variants.py (из корня репозитория)
import math, io, os, cairosvg
PLANT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../src/core/plant.ts'))
from PIL import Image, ImageDraw
L1,L2,D1,D2 = '#a6d08a','#7db874','#4e8048','#3b6a3a'
BARK,BARKD = '#9a6a48','#6e4a32'
def poly(pts, fill): return f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x,y in pts)}" fill="{fill}" stroke="{fill}" stroke-width="2" stroke-linejoin="round"/>'
def svg(body): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">{body}</svg>'

def conifer(cx, base, h, w, light, dark, tiers=3):
    out=[]
    th = h*0.13; trunk_top = base - th
    out.append(poly([(cx-w*0.07,base),(cx,base),(cx,trunk_top),(cx-w*0.07,trunk_top)],BARK))
    out.append(poly([(cx,base),(cx+w*0.07,base),(cx+w*0.07,trunk_top),(cx,trunk_top)],BARKD))
    crown = h-th
    for i in range(tiers):
        k = i/tiers
        bot = trunk_top - crown*k*0.78
        top = trunk_top - crown*(0.42 + k*0.58) if i<tiers-1 else base-h
        top = trunk_top - crown*min(1,(i+1)/tiers*1.0+0.12) if i<tiers-1 else base-h
        half = w/2*(1-k*0.28)
        out.append(poly([(cx,top),(cx-half,bot),(cx,bot+ h*0.02)],light))
        out.append(poly([(cx,top),(cx+half,bot),(cx,bot+h*0.02)],dark))
    return ''.join(out)

def grove():
    return svg(conifer(300,900,430,300,'#8fbf78','#4a7a44') + conifer(740,900,610,370,'#7db874','#3f6e3c') + conifer(515,920,800,450,L1,D1,4))

def leaf(b, tip, width, light, dark):
    bx,by=b; tx,ty=tip
    dx,dy=tx-bx,ty-by; ln=math.hypot(dx,dy); nx,ny=-dy/ln,dx/ln
    m1=(bx+dx*0.42+nx*width, by+dy*0.42+ny*width)
    m2=(bx+dx*0.42-nx*width, by+dy*0.42-ny*width)
    return poly([b,m1,tip],light)+poly([b,m2,tip],dark)

def sprout():
    B=(420,780)
    body = poly([(402,780),(420,780),(420,930),(402,930)],BARK)+poly([(420,780),(438,780),(438,930),(420,930)],BARKD)
    body += leaf(B,(150,470),95,L1,D1)
    body += leaf(B,(900,130),150,L1,D2)
    return svg(body)

def pot_tree():
    import subprocess, json
    s = subprocess.run(['node','--experimental-strip-types','-e',('''
import { tree, pot, toSvg, bounds, speciesById } from "'+PLANT+'";
const t = tree(speciesById("apple"), 6, 3, 11); const p = pot("#c9774a");
const all=[...t,...p]; const b=bounds(all); console.log(JSON.stringify({svg: toSvg(all), b}));
''').replace("'+PLANT+'", PLANT)],capture_output=True,text=True)
    d=json.loads(s.stdout.strip().splitlines()[-1]); b=d['b']
    w=b['x1']-b['x0']; h=b['y1']-b['y0']; sz=max(w,h)*1.04
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{b["x0"]-(sz-w)/2} {b["y0"]-(sz-h)/2} {sz} {sz}">{d["svg"]}</svg>'


def fir(cx, base, h, w, tiers):
    shades=[('#b2d896','#5f9455'),('#9ccc82','#4e8048'),('#86bd72','#40703d'),('#74ad64','#365f34')]
    out=[]; th=h*0.12; tt=base-th
    out.append(poly([(cx-w*0.08,base),(cx,base),(cx,tt-20),(cx-w*0.08,tt-20)],BARK))
    out.append(poly([(cx,base),(cx+w*0.08,base),(cx+w*0.08,tt-20),(cx,tt-20)],BARKD))
    crown=h-th; tier_h=crown/(tiers*0.62+0.38)
    for i in reversed(range(tiers)):
        pass
    for i in range(tiers-1,-1,-1):
        pass
    order=list(range(tiers))[::-1]
    for i in order[::-1][::-1]:
        pass
    for i in sorted(range(tiers), key=lambda i:-i):
        bot=tt - i*tier_h*0.62; top=bot-tier_h
        half=w/2*(1-i*0.2)
        l,d=shades[min(3,tiers-1-i) if False else i%4]
        out.append(poly([(cx,top),(cx-half,bot),(cx,bot-tier_h*0.08)],l))
        out.append(poly([(cx,top),(cx+half,bot),(cx,bot-tier_h*0.08)],d))
    return ''.join(out)
def grove2():
    return svg(fir(215,930,420,270,2)+fir(480,930,620,330,3)+fir(780,930,860,400,4))
def sprout2(pot=False):
    body=''
    if pot:
        B=(470,590)
        body+=poly([(442,580),(470,580),(470,720),(442,720)],BARK)+poly([(470,580),(498,580),(498,720),(470,720)],BARKD)
        body+=poly([(292,712),(512,712),(512,776),(282,776)],'#de9364')+poly([(512,712),(732,712),(742,776),(512,776)],'#b9693f')
        body+=poly([(306,776),(512,776),(512,972),(350,972)],'#c9774a')+poly([(512,776),(718,776),(674,972),(512,972)],'#9a5432')
        body+=leaf(B,(120,300),120,L1,D1)+leaf(B,(930,52),190,L1,D2)
    else:
        B=(430,790)
        body+=poly([(400,780),(430,780),(430,950),(400,950)],BARK)+poly([(430,780),(460,780),(460,950),(430,950)],BARKD)
        body+=leaf(B,(110,450),140,L1,D1)+leaf(B,(930,90),230,L1,D2)
    return svg(body)
designs={'grove':grove2(),'sprout':sprout2(),'potsprout':sprout2(True),'pot':pot_tree()}
for k,v in designs.items(): open(f'{k}.svg','w').write(v)
def render(s, size):
    png=cairosvg.svg2png(bytestring=s.encode(),output_width=size*4,output_height=size*4)
    return Image.open(io.BytesIO(png)).convert('RGBA').resize((size,size),Image.Resampling.LANCZOS)
sizes=[16,24,32,48,64,128,256]
W=sum(sizes)+20*len(sizes)+20; H=(260+20)*2*len(designs)
sheet=Image.new('RGBA',(W,H),'#ffffff')
y=0
for k,v in designs.items():
    for bg in ['#f3f3f0','#141614']:
        ImageDraw.Draw(sheet).rectangle([0,y,W,y+280],fill=bg)
        x=20
        for s in sizes:
            im=render(v,s); sheet.alpha_composite(im,(x,y+140-s//2)); x+=s+20
        y+=280
sheet.save('sheet.png')
