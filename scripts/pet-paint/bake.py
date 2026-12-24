"""Offline: a body's paint map (src/ark-scene/pet-paint.ts), from its published near skin and rig (gltf-transform dequantize'd).

bake.py <slug> <out.png> [<donor slug for the fur's fine light and shade> [<donor slug for the tabby's bars>]]
One RGBA image, 1024 x 1024 in four quarters, each drawn on the body's own texture layout (near, far and rig share it):
  top left       R the fur's fine light and shade (0.5: its middle), its own markings taken out; G bars (1: a stripe);
                 B a smooth patch field, evened out (a threshold is a share of the body); A keep: 1 its eyes
  top right      R muzzle (up to 0.8; above it, to 1, the nose); G blaze (1 the face's middle line, 0 half a face out); B head (0 not the head, 0.4 its chin, 1 its crown); A ears
  bottom left    R along the trunk (0 rump, 1 throat); G round it (0 belly, 1 spine); B legs (toes 1, up to 0 at the body); A tail (0 body, 1 tip)
  bottom right   R a coarse mottle (tortoiseshell, merle), G brindle's thin bars, B spots, each evened out; A the outside of its shoulders and thighs
Every A is stored as 1 - 0.75 x its value.
"""
import json,os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from glb import G
import numpy as np
from PIL import Image
H='/Users/lennybeadle/AnimalDex-work/pet-look/'
slug,out=sys.argv[1:3]; donor=sys.argv[3] if len(sys.argv)>3 else slug; bars=sys.argv[4] if len(sys.argv)>4 else None
r=G(H+f'plain/{slug}/rig.glb'); P=r.P; w=r.bw; n={k:i for i,k in enumerate(r.names)}
W=lambda *p: sum((w[:,i] for k,i in n.items() if any(k.startswith(q) for q in p)),np.zeros(len(P)))
ss=lambda a,b,x: (lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
x,y,z=P.T; lo,hi=P.min(0),P.max(0); size=(hi-lo).max()
beh=json.load(open(H+f'live/{slug}/ark.json'))
head=np.clip(W('head','jaw','ear'),0,1); ear=np.clip(W('ear'),0,1); tail=np.clip(W('tail'),0,1); neck=np.clip(W('neck'),0,1)
leg=np.clip(W('leg'),0,1); low=np.clip(W(*[f'leg{a}{b}_{c}' for a in '01' for b in 'LR' for c in('lower','foot','toe')]),0,1)
# the head: its box, its eyes (the glossy eyes' centres the look pass was made with, else the head's own middle), its tip
H0=head>.6; hz0,hz1=np.percentile(z[H0&(ear<.3)],[2,100]); hx=np.median(x[H0]); hw=np.percentile(abs(x[H0&(ear<.2)]-hx),97)
eyes=json.load(open(H+'eyes.json')).get(slug)
tip=P[np.argmax(np.where(H0,z,-9))]
if eyes: ez=(eyes[0][2]+eyes[1][2])/2; ey=(eyes[0][1]+eyes[1][1])/2; hx=(eyes[0][0]+eyes[1][0])/2; er=eyes[2]
else: ez=hz0+.62*(hz1-hz0); ey=np.percentile(y[H0&(ear<.2)],62); er=.012
ml=max(hz1-ez,.02)
# muzzle: ahead of the eyes and below them; the chin with it
muz=head*(1-ear)*np.maximum(ss(ez+.12*ml,ez+.5*ml,z)*(1-ss(ey-.05*ml,ey+.35*ml,y-.0)), ss(ez-.1*ml,ez+.3*ml,z)*(1-ss(ey-1.0*ml,ey-.55*ml,y)))
blaze=head*(1-ear)*np.clip(1-abs(x-hx)/hw,0,1)*ss(ez-1.2*ml,ez-.5*ml,z)*ss(ey-1.1*ml,ey-.2*ml,y)
# along the trunk: joints would be best; the hips' and the neck's own weights give its ends
crown=ss(ey-.15*ml,ey+.5*ml,y+.35*(ez-z)); headf=head*(.4+.6*crown)
trunk=(leg<.35)&(tail<.3)&(head<.3)
z0=np.average(z,weights=W('hips')+1e-9)-.08*size; z1=np.average(z,weights=neck+1e-9)
along=np.clip((z-z0)/(z1-z0),0,1); along=np.where(head>.5,1,along)
# round it: between the belly and the spine at each place along
bn=24; q=np.clip((along*bn).astype(int),0,bn-1); b0=np.full(bn,np.nan); b1=np.full(bn,np.nan)
# (the shoulders and thighs carry the legs' weight: the belly line there is read across from the open middle, and under the
# neck from everything that is not lower leg)
body=(tail<.3)&(head<.3)&(low<.08); zl=np.average(z,weights=W('leg0L_upper','leg0R_upper')+1e-9); ql=int(np.clip((zl-z0)/(z1-z0),0,1)*bn)
for i in range(bn):
    m=trunk&(q==i); a_=body&(q==i)
    if m.sum()>8: b1[i]=np.percentile(y[m],97)
    if a_.sum()>8 and ((i<ql and leg[a_].mean()<.45) or i>ql+2): b0[i]=np.percentile(y[a_],3)
if np.isnan(b0[:ql+1]).all(): b0[ql//2]=np.percentile(y[body&(q<=ql)],8)
ok=~np.isnan(b0); I=np.arange(bn); b0=np.interp(I,I[ok],b0[ok]); ok=~np.isnan(b1); b1=np.interp(I,I[ok],b1[ok])
k=np.array([1,2,3,2,1])/9; pad=lambda v:np.convolve(np.pad(v,2,'edge'),k,'valid'); b0,b1=pad(b0),pad(b1)
yb=np.interp(along*bn-.5,I,b0); yt=np.interp(along*bn-.5,I,b1); round_=np.clip((y-yb)/np.maximum(yt-yb,1e-4),0,1)
# the neck and throat hang forward: under it counts as chest by where it faces
face=r.N/np.maximum(np.linalg.norm(r.N,axis=1,keepdims=True),1e-9); round_=np.clip(round_+.24*face[:,1]-.12*np.clip(face[:,2],0,1)*(along>.8),0,1)
# legs: 1 at the toes to 0 where the leg meets the body
floor=np.zeros(len(P)); top=np.zeros(len(P)); lv=np.zeros(len(P))
for a in '01':
    for b in 'LR':
        lw=np.clip(W(f'leg{a}{b}_'),0,1); m=lw>.5; f=y[m].min(); t=np.average(y,weights=np.clip(W(f'leg{a}{b}_upper'),0,1)+1e-9)+.05*size
        lv=np.maximum(lv,np.clip((t-y)/(t-f),0,1)*ss(.25,.6,lw))
tl=np.zeros(len(P)); tn=sorted(k for k in n if k.startswith('tail'))
for i,k_ in enumerate(tn): tl+=w[:,n[k_]]*(i+.6)
tl=np.clip(tl/len(tn),0,1)*ss(.2,.6,tail)
# keep: the eyes, the nose, inside the mouth
keep=np.zeros(len(P))
if eyes:
    for e in eyes[:2]: keep=np.maximum(keep,1-ss(1.05*er,1.45*er,np.linalg.norm(P-np.array(e),axis=1)))
S=512
# the near and far models are cut from the same skin on their own: a sliver of theirs the rig dropped still needs its place,
# so all three are drawn, the rig last; a near or far corner takes the values of the rig's corners nearest to it
extra=[G(H+f'plain/{slug}/{l}.glb') for l in('far','near')]
def nearest(p):
    o_=np.empty((len(p),3),int); w_=np.empty((len(p),3))
    for i in range(0,len(p),512):
        d2=((p[i:i+512,None]-P[None])**2).sum(-1); k3=np.argpartition(d2,3,axis=1)[:,:3]; o_[i:i+512]=k3; w_[i:i+512]=1/(np.take_along_axis(d2,k3,1)+1e-8)
    return o_,w_/w_.sum(1,keepdims=True)
near_=[nearest(g.P) for g in extra]
AI=[]; AUV=[]; n0=0
for g in(*extra,r): AI.append(np.asarray(g.I).reshape(-1,3)+n0); AUV.append(g.UV); n0+=len(g.P)
AI=np.concatenate(AI); AUV=np.concatenate(AUV)
def raster(vals,S):
    vals=np.concatenate([*[(vals[k_]*w_[...,None]).sum(1) for k_,w_ in near_],vals])
    # twice: first a rim of a pixel round every triangle (a sliver of fur smaller than a pixel still gets one), then the triangles
    V=np.zeros((S,S,vals.shape[1])); C=np.zeros((S,S),bool)
    for rim in(1.0,0.0):
        for t in AI:
            uv=AUV[t]*S; a,b=np.floor(uv.min(0)-rim).astype(int),np.ceil(uv.max(0)+rim).astype(int); a=np.maximum(a,0); b=np.minimum(b,S-1)
            if (b<a).any(): continue
            X,Y=np.meshgrid(np.arange(a[0],b[0]+1)+.5,np.arange(a[1],b[1]+1)+.5); (ax,ay),(bx,by),(cx,cy)=uv
            d=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
            if abs(d)<1e-9:
                if rim:
                    yy,xx=np.clip(uv.mean(0)[::-1].astype(int),0,S-1); V[yy,xx]=vals[t].mean(0); C[yy,xx]=True
                continue
            l0=((by-cy)*(X-cx)+(cx-bx)*(Y-cy))/d; l1=((cy-ay)*(X-cx)+(ax-cx)*(Y-cy))/d; l2=1-l0-l1
            # (each weight's distance in pixels from its own edge)
            e0=abs(d)/max(np.hypot(bx-cx,by-cy),1e-9); e1=abs(d)/max(np.hypot(ax-cx,ay-cy),1e-9); e2=abs(d)/max(np.hypot(ax-bx,ay-by),1e-9)
            m=(l0*e0>=-rim)&(l1*e1>=-rim)&(l2*e2>=-rim)
            if not m.any(): continue
            L=np.clip(np.stack([l0,l1,l2],-1)[m],0,1); L/=L.sum(1,keepdims=True)
            yy,xx=(Y[m]-.5).astype(int),(X[m]-.5).astype(int); V[yy,xx]=L@vals[t]; C[yy,xx]=True
    return V,C
def dilate(a,c,it):
    a,c=a.copy(),c.copy()
    for _ in range(it):
        nc=c.copy()
        for d in((0,1),(0,-1),(1,0),(-1,0),(1,1),(-1,-1),(1,-1),(-1,1)):
            sc=np.roll(c,d,(0,1)); f=sc&~nc; a[f]=np.roll(a,d,(0,1))[f]; nc|=f
        c=nc
    return a
lin=lambda im:np.asarray(im.convert('RGB').resize((S,S),Image.LANCZOS)).astype(float)/255
lum=lambda t:(t**2.2)@np.array([.2126,.7152,.0722])
V,C=raster(np.column_stack([P,keep]),S); pos=V[...,:3]
def vox(val,size_,mask=C):
    o_=np.zeros((S,S))
    for o in(0,.25,.5,.75):
        k3=np.floor((pos-lo+o*size_)/size_).astype(np.int64); key=(k3[...,0]*1000003+k3[...,1]*1009+k3[...,2])[C]; u,inv=np.unique(key,return_inverse=True)
        o_[C]+=(np.bincount(inv,val[C])/np.bincount(inv))[inv]/4
    return o_
def fine(s,at):
    L=lum(lin(G(H+f'plain/{s}/near.glb').img())); lg=np.log(np.maximum(L,.004)); return lg-vox(lg,size/at),L
shade,_=fine(donor,34); big,_=fine(donor,9)
sd=max(np.std(shade[C]),1e-3); shade=np.clip(shade*min(1,(.20 if donor!=slug else .11)/sd),-.55,.45)
bar=np.zeros((S,S))
if bars:
    b,_=fine(bars,8); lo_,hi_=np.percentile(b[C],[12,88]); bar=1-np.clip((b-lo_)/(hi_-lo_),0,1)
own=lin(G(H+f'plain/{slug}/near.glb').img()); L=lum(own)
# the nose leather: the dark or pink skin at the very tip
d=np.linalg.norm(pos-tip,axis=-1); nr=.42*ml; ring=C&(d<1.6*nr)&(d>nr); 
nose=(1-ss(.55*nr,nr,d))
if ring.sum()>20:
    ref=np.median(own[ring],axis=0); away=np.linalg.norm(own-ref,axis=-1); nose=nose*ss(.25,.55,vox(ss(.10,.22,away),nr*.6))
cat=slug.endswith('-cat') or slug.startswith('domestic-cat') or slug.startswith('domestic-longhair') or slug=='british-shorthair'
KEEP=V[...,3]
if not cat and eyes:
    # (a dog's eye is dark: pale skin round it is its body's coat, not the eye)
    de=np.min([np.linalg.norm(pos-np.array(e),axis=-1) for e in eyes[:2]],axis=0); KEEP=KEEP*np.maximum(1-ss(.45*er,.7*er,de),1-ss(.07,.16,L))
rng=np.random.default_rng(11); N=rng.random((13,13,13))
def noise(p):
    i=np.floor(p).astype(int); f=p-i; f=f*f*(3-2*f); o=0
    for a in(0,1):
        for b in(0,1):
            for c in(0,1): o=o+(f[...,0] if a else 1-f[...,0])*(f[...,1] if b else 1-f[...,1])*(f[...,2] if c else 1-f[...,2])*N[(i[...,0]+a)%13,(i[...,1]+b)%13,(i[...,2]+c)%13]
    return o
pn=(pos-lo)/size*4.2; pf=.72*noise(pn+.3)+.28*noise(pn*2.3+4.7); e=np.zeros((S,S)); o=np.argsort(np.argsort(pf[C])); e[C]=o/len(o)
A=np.stack([.5*np.exp(shade),bar,e,KEEP],-1); A=dilate(A,C,20)
h=S; Q=np.column_stack([muz,blaze,headf,ear,along,round_,lv,tl]); M,Cm=raster(Q,h);
tc=r.UV[r.I].mean(1)*h; got=M[np.clip(tc[:,1].astype(int),0,h-1),np.clip(tc[:,0].astype(int),0,h-1)]; off=np.abs(got-Q[r.I].mean(1)).max(1); T=P[r.I]; ar=np.linalg.norm(np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]),axis=1); print('misplaced share of the skin',round(float(ar[off>.25].sum()/ar.sum()),4),'tris',int((off>.25).sum()));
M[...,0]=np.maximum(M[...,0]*.8,np.where(nose*C>.02,.8+.2*nose,0)); M=dilate(M,Cm,12)
root=leg*ss(.1,.6,np.abs(face[:,0]))*(np.sign(face[:,0])==np.sign(x-hx))
p3=raster(np.column_stack([P,root]),h)[0]
def even(v):
    o_=np.zeros((h,h)); q_=np.argsort(np.argsort(v[Cm])); o_[Cm]=q_/len(q_); return o_
pq=(p3[...,:3]-lo)/size
mot=even(.6*noise(pq*13+1.7)+.4*noise(pq*27+6.1)); bri=even(np.sin(pq[...,2]*150+4.5*noise(pq*7+2.2)*2+pq[...,1]*18)+.9*noise(pq*22+3.3)); spo=even(noise(pq*19+8.8))
X=dilate(np.stack([mot,bri,spo,p3[...,3]],-1),Cm,12)
im=np.zeros((2*S,2*S,4)); im[:S,:S]=A; im[:S,S:]=M[...,:4]; im[S:,:S]=M[...,4:]; im[S:,S:]=X
# A is kept well above 0 (stored 1 - 0.75 x): a decoder that goes through premultiplied alpha loses the colours under a clear pixel
im=np.clip(im,0,1); im[...,3]=1-.75*im[...,3]
# a few steps a channel are enough for each, and pack to a third
im=(np.clip(im,0,1)*255+.5).astype(int); q=np.full((2,2,4),4); q[0,0]=[8,16,4,8]; q[1,1]=[8,16,8,8]
for i in(0,1):
    for j in(0,1): at=(slice(i*S,(i+1)*S),slice(j*S,(j+1)*S)); im[at]=np.minimum(255,(im[at]+q[i,j]//2)//q[i,j]*q[i,j])
Image.fromarray(im.astype(np.uint8),'RGBA').save(out,'webp',lossless=True,quality=100,method=6,exact=True)
print(slug,os.path.getsize(out),'eyes' if eyes else 'NO EYES','ml',round(ml,3),'keep',round(float(KEEP[C].mean()),4))
