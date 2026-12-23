# Schritt 1: Grundform (männlich/weiblich) aus MakeHuman hm08 (CC0). Aufruf: python3 base.py <Ordner mit base.obj und *.target>
import sys, os, numpy as np
D=sys.argv[1]
V=[];G={};g=None
for l in open(D+'/base.obj'):
    p=l.split()
    if not p: continue
    if p[0]=='v': V.append([float(x) for x in p[1:4]])
    elif p[0]=='g': g=p[1]
    elif p[0]=='f': G.setdefault(g,[]).append([int(x.split('/')[0])-1 for x in p[1:]])
V=np.array(V)
def make(ts):
    W=V.copy()
    for n,w in ts:
        for l in open(f'{D}/{n}.target'):
            if l[0]=='#' or not l.strip(): continue
            i,*d=l.split(); W[int(i)]+=w*np.array([float(x) for x in d])
    return W
def sex(s,mx): return make([(f'universal-{s}-young-maxmuscle-averageweight',mx),(f'universal-{s}-young-averagemuscle-averageweight',1-mx),(f'caucasian-{s}-young',1)])
VS=[sex('male',1.12),sex('female',.95)]
def tri(fs): return np.array([t for f in fs for t in ([f[:3],[f[0],f[2],f[3]]] if len(f)==4 else [f])])
body=tri(G['body']); eyes=tri([f for k in G if 'eye' in k and 'joint' not in k and 'lash' not in k for f in G[k]])
def clean(Ps,T): u=np.unique(T); m=np.full(len(Ps[0]),-1); m[u]=np.arange(len(u)); return [P[u] for P in Ps],m[T]
def ss(x): x=np.clip(x,0,1); return x*x*(3-2*x)
def rot(p,o,ax,an): # Drehung um Achse durch o, Winkel je Punkt
    d=p-o; c=np.cos(an)[:,None]; s=np.sin(an)[:,None]; return o+d*c+np.cross(ax,d)*s+np.outer(d@ax,ax)*(1-c)
def joints(W): return {k[6:]:W[sorted({i for f in fs for i in f})].mean(0) for k,fs in G.items() if k.startswith('joint-')}
JS=[joints(W) for W in VS]
# --- Kopf: äußere Hülle als weich gezeichnete Kugelkarte (Radius je Richtung)
def hull(W,J,U=96,R=72):
    c=np.array([0,J['head'][1]+.12,.42]); lo=J['neck'][1]-.4; T=np.r_[body,eyes]; A=W[T]; A=A[(A[:,:,1].max(1)>lo)&(abs(A[:,:,0]).max(1)<1.3)]
    th=np.linspace(0,np.pi,R+1); ph=2*np.pi*np.arange(U)/U; d=np.stack([np.outer(np.sin(th),np.cos(ph)),np.outer(np.cos(th),np.ones(U)),np.outer(np.sin(th),np.sin(ph))],-1).reshape(-1,3)
    e1=A[:,1]-A[:,0]; e2=A[:,2]-A[:,0]; s=c-A[:,0]; q=np.cross(s,e1); r=np.full(len(d),np.nan)
    for i,x in enumerate(d):
        h=np.cross(x,e2); a=(e1*h).sum(1); a[abs(a)<1e-9]=1e-9; u=(s*h).sum(1)/a; v=(q@x)/a; t=(e2*q).sum(1)/a; ok=(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6)&(t>0)&(t<1.75)
        if ok.any(): r[i]=t[ok].max()
    r=r.reshape(R+1,U)
    for j in range(R+1):
        b=np.isnan(r[j])
        if b.all(): r[j]=r[j-1]
        elif b.any(): r[j,b]=np.interp(np.flatnonzero(b),np.flatnonzero(~b),r[j,~b],period=U)
    raw=r.copy()
    for _ in range(4):
        k=np.r_[r[1:2],r,r[-2:-1]]; r=.4*r+.15*(np.roll(r,1,1)+np.roll(r,-1,1))+.15*(k[:-2]+k[2:])
    q=r.copy() # Mulden wie einen offenen Mund auffüllen
    for _ in range(26):
        k=np.r_[q[1:2],q,q[-2:-1]]; q=.4*q+.15*(np.roll(q,1,1)+np.roll(q,-1,1))+.15*(k[:-2]+k[2:])
    r=np.maximum(r,q-.035)
    for _ in range(2):
        k=np.r_[r[1:2],r,r[-2:-1]]; r=.4*r+.15*(np.roll(r,1,1)+np.roll(r,-1,1))+.15*(k[:-2]+k[2:])
    def at(P,m):
        v=P-c; l=np.linalg.norm(v,axis=1); a=np.arccos(np.clip(v[:,1]/l,-1,1))/np.pi*R; b=(np.arctan2(v[:,2],v[:,0])%(2*np.pi))/(2*np.pi)*U; i=np.minimum(a.astype(int),R-1); j=b.astype(int)%U; f=a-i; g=b-np.floor(b); k=(j+1)%U
        return (m[i,j]*(1-g)+m[i,k]*g)*(1-f)+(m[i+1,j]*(1-g)+m[i+1,k]*g)*f,l
    return c,lambda P:at(P,r),lambda P:at(P,raw)
HU=[hull(W,J) for W,J in zip(VS,JS)]
