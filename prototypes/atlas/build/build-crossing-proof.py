"""Independent field studies for adjoining planning tiles T02/T06, native map coordinates."""
from pathlib import Path
import json, re, math, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

scratch=Path(sys.argv[1])
dest=scratch
data=json.loads((scratch/'atlas-input.json').read_text(encoding='utf8'))
terrain=data['terrain']
S=6
rect=(193,193,187,154)
join=next(e for e in data['overlaps'] if e['a'].startswith('T02') and e['b'].startswith('T06'))
seam=join['mid']; band=join['rect']
ids={k:i for i,k in enumerate(['plain','hill','mountain','impassable','river','forest','water','coastal_water','deep_water'])}
mat=np.zeros((102,68),np.uint8)
for k,v in terrain.items():
 q,r=map(int,k.split(','));mat[q,r]=ids[v]

def clip(v):return np.clip(v,0,1)
def noise(x,y,s):
    i=np.floor(x);j=np.floor(y); a=x-i;b=y-j
    a=a*a*(3-2*a);b=b*b*(3-2*b)
    def val(i,j):
        k=np.sin(i*127.1+j*311.7+s*117.09)*43758.545312
        return (k-np.floor(k))-.5
    return (1-b)*((1-a)*val(i,j)+a*val(i+1,j))+b*((1-a)*val(i,j+1)+a*val(i+1,j+1))
def blur(mask,rad):
    return np.asarray(Image.fromarray(np.uint8(255*clip(mask))).filter(ImageFilter.GaussianBlur(rad*S)),dtype=np.float32)/255
def quad(p0,p1,p2):
    t=np.linspace(0,1,max(4,int((np.linalg.norm(p2-p1)+np.linalg.norm(p1-p0))*2)))[:,None]
    return (1-t)**2*p0+2*(1-t)*t*p1+t*t*p2
def road_points(pts):
    pts=np.array([(p['x'],p['y']) for p in pts]);mid=(pts[1:]+pts[:-1])/2
    return np.concatenate(([pts[0]],mid[0:1],*[quad(mid[i-1],pts[i],mid[i]) for i in range(1,len(mid))],mid[-1:],[pts[-1]]))
def river_points(d):
    points=[]
    for cmd,args in re.findall(r'([MQ])([^MQ]+)',d):
        v=np.array([float(i) for i in re.findall(r'-?\d+(?:\.\d+)?',args)])
        if cmd=='M':p0=v
        else:
            points.extend(quad(p0,v[:2],v[2:]));p0=v[2:]
    return points
def layers(x0,y0,w,h):
    shape=(int(round(w*S)),int(round(h*S)))
    roads=Image.new('L',shape);rivers=Image.new('L',shape);track=Image.new('L',shape)
    origin=np.array([x0,y0])
    def draw(im,pts,width):
        pts=np.array(pts);coord=(pts-origin)*S
        ImageDraw.Draw(im).line([tuple(p) for p in coord],width=width,fill=255,joint='curve')
    for r in data['roads']:
        runs=[];run=[]
        for p in r['points']:
            if p['road']:run.append(p)
            else:runs.append(run);run=[]
        for run in runs+[run]:
            if len(run)<2:continue
            trace=road_points(run)
            if {r['a'],r['b']}=={'changan','hanzhong'}:
                # Less than one native unit of verge variation, inside the same road cells.
                arc=np.r_[0,np.cumsum(np.linalg.norm(np.diff(trace,axis=0),axis=1))]
                progress=np.linspace(0,arc[-1],round(arc[-1]*5))
                trace=np.column_stack([np.interp(progress,arc,trace[:,axis]) for axis in (0,1)])
                dx,dy=np.gradient(trace,axis=0).T; mag=np.maximum(.0001,np.hypot(dx,dy))
                sway=.60*np.sin(progress/3.2+.5)*np.minimum(1,np.minimum(progress,progress[-1]-progress)/4)
                trace+=sway[:,None]*np.column_stack((-dy/mag,dx/mag))
                draw(track,trace,4)
            else:draw(roads,trace,2)
    for j,r in enumerate(data['rivers']):
        draw(rivers,river_points(r['d']),int((1.64 if j in (0,3) else .96)*S))
    return np.asarray(roads)/255.,np.asarray(rivers)/255.,np.asarray(track)/255.
def render(label,seed,y1,y2):
    # Each call builds its own nativespace raster, class masks, roads, ink, paper, and relief.
    # 6 native px outside the panel provide a filtering guard; no pixels borrowed from its neighbour.
    x0=rect[0]-6;y0=y1-6;w=rect[2]+12;h=y2-y1+12
    Y,X=np.mgrid[:round(h*S),:round(w*S)].astype('float64')/S;X+=x0;Y+=y0
    qi=np.rint((X-14)/9).astype(int); dmin=np.full(X.shape,1e9);cat=np.zeros(X.shape,np.uint8)
    H=6*math.sqrt(3)
    for j in [-1,0,1]:
        q=np.clip(qi+j,0,101);r=np.clip(np.rint((Y-4-H/2)/H-(q%2)*.5).astype(int),0,67)
        d=(X-(14+q*9))**2+(Y-(4+(r+.5+(q%2)*.5)*H))**2
        keep=d<dmin;cat[keep]=mat[q[keep],r[keep]];dmin=np.minimum(d,dmin)
    roads,river,track=layers(x0,y0,w,h)
    ridge=blur((cat==2)|(cat==3),3.3); cliff=blur(cat==3,2.3); hill=blur(cat==1,3.4)
    forest=blur(cat==5,2.5)
    # Shared large-scale folds come from geodata; secondary ridge fragments, vegetation,
    # fine shading and soil variation use distinct seeds in the two panels.
    lx=X+4.5*noise(X/20,Y/20,31)+1.55*noise(X/7,Y/6,97)
    ly=Y+5.1*noise(X/20,Y/17,51)+1.7*noise(X/6,Y/6,23)
    local=noise(X/4.2,Y/3.7,seed)
    # Long, nonperiodic ranges with branching toes. Each main crest falls away
    # along the road at a different point. The same hex strip remains mountainous.
    def crest(y,width):
        delta=(ly-y)/width
        return np.exp(-np.sqrt(delta**2+.025)+.158)
    north=crest(263-.13*(lx-280)+6*np.sin((lx-230)/19)+4*noise(lx/24,ly/23,143),6.2)
    spine=crest(288-.17*(lx-280)+7*np.sin((lx-252)/25)+3.5*noise(lx/23,ly/23,91),8.5)
    west=crest(304+.12*(lx-255)+4.5*np.sin(lx/16),5.6)*clip((309-lx)/47)
    cross=crest(278+.58*(lx-266)+5*np.sin(lx/10),6.4)*np.exp(-((lx-268)/48)**2)
    along=.72+.72*noise(lx/26,ly/33,143)
    major=along*np.maximum.reduce([.88*north,spine,west,.83*cross])
    coarse=noise(lx/21.,ly/15.,143)+.43*noise(lx/10.,ly/7.,132)
    ribs=.44*noise(lx/5.,ly/3.5,77)+.34*noise(lx/2.3,ly/2.9,78)+.22*noise(lx/1.1,ly/1.4,seed)
    minor=(1-np.abs(np.sin(coarse*5.7)))**1.5
    relief=6.5*major+2.5*minor+1.9*ribs+1.9*coarse
    # The low-amplitude shoulder falloff must stay continuous under a slope derivative.
    # A byte mask here produces false contour stripes even on a gentle mountainside.
    ft=np.fft.rfft2(track)
    fy=np.fft.fftfreq(track.shape[0])[:,None]
    fx=np.fft.rfftfreq(track.shape[1])[None,:]
    def smooth_track(radius):
        filt=np.exp(-2*np.pi**2*(radius*S)**2*(fx*fx+fy*fy))
        return np.fft.irfft2(ft*filt,s=track.shape,axes=(0,1))
    neartrack=clip(smooth_track(2.1)*8)
    broad=clip(smooth_track(4.4)*16)
    height=ridge*(4+cliff*3+relief)+hill*(1+2*major)+.72*noise(X/13,Y/12,11)
    # A shelf offset to one side leaves a visible uphill wall and downhill shoulder.
    shifted=np.roll(broad,-round(S*2.3),axis=1)
    H0=height-ridge*(broad*(2.6+.52*relief)+1.4*shifted+.55*neartrack)+.10*local
    gy,gx=np.gradient(H0,1/S)
    light=np.tanh((gx*.46+gy*.73)*.68)
    level=clip((Y-205)/150)
    col=np.zeros((*X.shape,3));col[:]=[192,179,146]
    def paint(base,color,a):return base+(np.array(color)-base)*clip(a)[...,None]
    col=paint(col,[170,173,134],level*.66)
    col=paint(col,[132,145,111],hill*.87)
    col=paint(col,[113,132,106],ridge*.89)
    col=paint(col,[141,141,118],cliff*.5)
    col=paint(col,[170,161,130],ridge*major*.52)
    col=paint(col,[141,147,116],ridge*broad*.20)
    col=paint(col,[102,129,100],forest*.78)
    tint=32*light+17*ribs*ridge+4*local+8*noise(X/13,Y/12,19)
    # Realistic small scale grain bounded so landscape remains quiet on a whole-map view.
    grain=noise(X/.32,Y/.29,seed)*2.6
    col+=(tint+grain)[...,None]*np.array([1.08,1.,.78])
    near=blur((cat==4)|(cat==6),4)
    water=blur(river,.09)*clip((near-.016)/.16)
    col=paint(col,[93,119,117],blur(water,.24)*.65)
    col=paint(col,[113,154,156],water*.98)
    road=blur(roads,.12)*(1-water)
    col=paint(col,[144,134,105],blur(road,.20)*.35)
    col=paint(col,[194,177,139],road*(.39+.2*local))
    trail=blur(track,.10)*(1-water)
    col=paint(col,[98,88,65],blur(track,.36)*(.32+.26*ridge)*(1-water))
    col=paint(col,[211,188,140],trail*(.50+.31*ridge+.13*local))
    im=Image.fromarray(np.uint8(np.clip(col,0,255)))
    wanted=(6*S,6*S,6*S+rect[2]*S,6*S+round((y2-y1)*S))
    im=im.crop(wanted);im.save(scratch/('crossing-study-'+label+'.png'))
    return im

# Match unrounded boundaries to native subpixel coordinates in both panels.
top=round((band['y']-rect[1])*S)
bottom=round((band['y']+band['h']-rect[1])*S)
mid=round((seam-rect[1])*S)
A=render('T02',20261206,rect[1],rect[1]+bottom/S)
B=render('T06',20261207,rect[1]+top/S,rect[1]+rect[3])
ua=np.array(A)[top:bottom].astype(float);ub=np.array(B)[:bottom-top].astype(float)
d=np.abs(ua-ub)
# Hard join diagnoses alignment. No feathering can conceal a misplaced feature.
proof=Image.new('RGB',(rect[2]*S,rect[3]*S))
proof.paste(A.crop((0,0,A.width,mid)),(0,0))
proof.paste(B.crop((0,mid-top,B.width,B.height)),(0,mid))
dest.mkdir(exist_ok=True,parents=True)
proof.save(dest/'crossing.webp',quality=91,method=6)
proof.thumbnail((700,700));proof.save(scratch/'atlas-crossing-proof-preview.jpg',quality=94)
print({'rect':rect,'top':top,'bottom':bottom,'middle':mid,'sharedMeanAbsoluteRGBDifference':round(d.mean(),3),'shared95percentileMaxChannelDifference':round(np.percentile(d.max(axis=2),95),2),'variedPixelsPercent':round(np.mean(np.any(d>0,axis=2))*100,2)})
