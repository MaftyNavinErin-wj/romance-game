"""Draw a registered planning-scale relief plate from the game's terrain labels."""
from pathlib import Path
import json, math, re, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

project = Path(__file__).resolve().parents[3]
work = Path(sys.argv[1])
data = json.loads((work/'atlas-input.json').read_text(encoding='utf8'))
scale = 2
W, H = 960*scale, 740*scale
Y,X = np.mgrid[:H,:W].astype('float32') / scale
rng = np.random.default_rng(261205)
def soft(a, radius):
    raw=Image.fromarray(np.uint8(np.clip(a*255,0,255))).filter(ImageFilter.GaussianBlur(radius*scale))
    return np.asarray(raw,dtype='float32')/255
def ease(a):
    t=np.clip(a,0,1)
    return t*t*(3-2*t)
def noise(period):
    w,h=round(960/period)+2,round(740/period)+2
    n=rng.integers(0,256,(h,w),dtype='uint8')
    return np.asarray(Image.fromarray(n).resize((W,H),Image.Resampling.BICUBIC),dtype='float32')/255-.5
def brush(a,b,alpha):
    return a+(np.float32(b)-a)*np.clip(alpha,0,1)[...,None]

# Terrain polygons give coastlines and the distinction between frontier and cliffs.
# Grid classifications retain edits after river rasterization, roads, and city placement.
js=(project/'src/core/map.js').read_text(encoding='utf8')
terrain=data['terrain']
tt=['plain','hill','mountain','impassable','river','forest','water','coastal_water','deep_water']
mat=np.zeros((102,68),dtype='uint8')
for key,val in terrain.items():
    q,r=map(int,key.split(','));mat[q,r]=tt.index(val)
hx=6*math.sqrt(3)
# Find the nearest native odd-q center, including on column boundaries.
qi=np.rint((X-14)/9).astype(int); dd=np.full((H,W),1e8,dtype='float32')
kind=np.zeros((H,W),dtype='uint8')
for side in [0,-1,1]:
    q=np.clip(qi+side,0,101); r=np.clip(np.rint((Y-4-hx/2)/hx-(q%2)*.5).astype(int),0,67)
    d=(X-(14+q*9))**2+(Y-(4+(r+.5+(q%2)*.5)*hx))**2
    closer=d<dd;kind[closer]=mat[q[closer],r[closer]];dd=np.minimum(d,dd)
del qi,dd,closer,q,r,d
def weight(types,blur):
    return soft(np.isin(kind,[tt.index(t) for t in types]),blur)
cliffs=Image.new('L',(W,H))
interior=js.split('边界不可通行 (impassable)')[0].split('const TERRAIN_POLYS')[-1]
for pts in re.findall(r"type:'impassable',\s*(?:prio:\d+,\s*)?pts:'([^']+)'",interior):
    pp=[tuple(round(float(a)*scale) for a in p.split(',')) for p in pts.split()]
    ImageDraw.Draw(cliffs).polygon(pp,fill=255)
blocked=weight(['impassable'],3.4)
edges=(1-soft(np.asarray(cliffs,dtype='float32')/255,3))*blocked
mount=weight(['mountain','impassable'],4.4)*(1-edges)
foothill=weight(['hill'],5)
forest=weight(['forest'],4)
water=weight(['water','coastal_water','deep_water'],3.8)
sea=weight(['coastal_water','deep_water'],9)
ocean=weight(['deep_water'],14)

# False-color shaded relief is schematic. Relief amplitude is constrained by
# native passability; individual ridges and land-cover texture are art direction.
fine=noise(2.5);grain=rng.normal(0,1,(H,W)).astype('float32')
n1,n2,n3=noise(40),noise(15),noise(6)
wx=16*noise(32)+7*noise(13)+2*noise(4)
wy=18*noise(43)+8*noise(17)+2*noise(5)
northsouth=np.exp(-((X-399)/93)**2-((Y-151)/120)**2)+np.exp(-((X-738)/110)**2-((Y-493)/99)**2)
def ridge_field(u,v,interval):
    # Two-octave, domain-warped gradient noise. A folded field gives a branching
    # crest, while a second larger field controls peak height and saddle depth.
    gx=u/interval;gy=v/interval
    ix=np.floor(gx).astype('int32');iy=np.floor(gy).astype('int32')
    fx=gx-ix;fy=gy-iy
    px=fx*fx*fx*(fx*(6*fx-15)+10);py=fy*fy*fy*(fy*(6*fy-15)+10)
    angles=rng.uniform(-np.pi,np.pi,(225,225))
    cs=np.cos(angles).astype('float32');sn=np.sin(angles).astype('float32')
    z=0.
    for dx,dy in [(0,0),(1,0),(0,1),(1,1)]:
        sx=(ix+dx)%225;sy=(iy+dy)%225
        z=z+(cs[sy,sx]*(fx-dx)+sn[sy,sx]*(fy-dy))*(px if dx else 1-px)*(py if dy else 1-py)
    return np.maximum(0,1-np.abs(z)*2)**3
u=X+wx;v=Y+wy
rim=(1-northsouth)*ridge_field(u*.82+v*.36,v*1.6-u*.10,18)+northsouth*ridge_field(u*1.55+v*.14,v*.78-u*.32,21)
rim+=.30*ridge_field(u*.75-v*.55,v*1.32+u*.31,9)+.19*ridge_field(u*1.12+v*.52,v*.69-u*.32,5.4)
height=(mount*(8+9*rim+5.2*n1+3.2*n2)+foothill*(2.9+2.5*rim+1.9*n1)
        +forest*(1+1.1*rim+1.2*n2)+edges*(.35*rim)+.85*n1+.6*n2+.23*n3)
gy,gx=np.gradient(height,1/scale)
light=np.tanh((gx*.55+gy*.83)*.74)
haze=ease((Y-160)/390)
east=ease((X-360)/270)
base=np.empty((H,W,3),dtype='float32');base[:]=[199,185,151]
base=brush(base,[208,188,148],(1-haze)*(1-east)*.78)
base=brush(base,[194,194,155],east*.87)
base=brush(base,[163,181,145],haze*.88)
wetlands=np.exp(-((X-484)/115)**2-((Y-426)/63)**2)
basin=np.exp(-((X-223)/53)**2-((Y-426)/42)**2)
base=brush(base,[142,174,149],wetlands*.79)
base=brush(base,[185,179,134],basin*.79)
base=brush(base,[137,155,129],foothill*.63)
base=brush(base,[90,123,104],forest*.78)
base=brush(base,[123,136,113],mount*.90)
base=brush(base,[174,162,129],mount*(1-haze)*(1-east)*.36)
base=brush(base,[174,167,143],ease((rim-.6)*1.65)*mount*.58)
base=brush(base,[190,188,166],edges*.92)
# The national ink artwork contributes paper & rock texture only. Remove its
# regional tonal masses, coastline and river colors; destination rules control them.
ink=Image.open(project/'assets/maps/china-ink-base-v1-hd.png').convert('L')
ink=ink.resize((1360*scale,765*scale),Image.Resampling.LANCZOS).crop((0,12*scale,W,(740+12)*scale))
detail=(np.asarray(ink,dtype='float32')-np.asarray(ink.filter(ImageFilter.GaussianBlur(4*scale)),dtype='float32'))
tone=(light*(35+13*mount)+8*n1+6.5*n2+3.5*n3+1.6*fine+.65*grain+(np.clip(detail,-46,32))*(.27+.16*mount)*(1-.72*edges))
base+=tone[...,None]*np.array([1.04,1.,.85],dtype='float32')
paper=np.array([212,206,185],dtype='float32')+(2.2*n1+1.1*n2+.65*grain)[...,None]
base=base+(paper-base)*(edges*.88)[...,None]
# Ocean is low contrast. Coastal shallows and lakes retain a thin land-side shadow.
wet=np.zeros_like(base);wet[:]=[137,172,169]
wet=brush(wet,[134,163,165],sea*.8)
wet=brush(wet,[123,153,160],ocean*.75)
wet+=(5*n1+2.6*n2+1.2*fine+.44*grain)[...,None]
coast=ease((water-.41)/.19)
base=brush(base,[106,128,116],np.exp(-((water-.44)/.075)**2)*.52)
base=base+(wet-base)*coast[...,None]

# Preserve the game's native river vectors in their original coordinate space.
strokes=[river['d'] for river in data['rivers']]
river=Image.new('L',(W,H));draw=ImageDraw.Draw(river)
for ix,s in enumerate(strokes):
    seg=re.findall(r'([MQ])([^MQ]+)',s);pts=[]
    for cmd,arg in seg:
        v=list(map(float,re.findall(r'-?\d+(?:\.\d+)?',arg)))
        if cmd=='M':
            start=np.array(v);pts.append(tuple(start*scale));continue
        mid,end=np.array(v[:2]),np.array(v[2:])
        count=max(3,round(np.linalg.norm(end-start)*scale))
        for t in np.linspace(0,1,count)[1:]:
            c=(1-t)**2*start+2*(1-t)*t*mid+t*t*end;pts.append(tuple(c*scale))
        start=end
    pts=np.asarray(pts)
    window=np.hanning(15);window/=window.sum()
    curve=np.stack([np.convolve(np.pad(pts[:,j],7,mode='edge'),window,'valid') for j in [0,1]],axis=1)
    draw.line(list(map(tuple,curve)),fill=255,width=round(scale*(2.45 if ix in (0,3) else 1.52)),joint='curve')
riv=np.asarray(river.filter(ImageFilter.GaussianBlur(.30*scale)),dtype='float32')/255
# The authored river remains readable across city / road overrides in pale ink;
# the foreground blue is reserved for the matching river and water cells.
near=soft(np.isin(kind,[4,6,7,8]),5.4)
riv*=(.45+.55*ease((near-.03)/.14))*(1-.8*coast)*(1-.93*edges)
base=brush(base,[114,154,155],riv*.92)
result=Image.fromarray(np.uint8(np.clip(base,0,255)))
result.save(work/'terrain.webp',quality=91,method=6)
result.thumbnail((960,740));result.save(work/'atlas-terrain-review.jpg',quality=93)
