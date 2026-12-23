# Schritt 2: Haltung, Hände, Unterteilung, Kopf. Erzeugt shape.npz im Quellordner.
from base import *
used=clean(VS,body); Ps,T=used
# Innenflächen des Kopfes (Augen- und Mundhöhle) entfernen
ny=JS[0]['neck'][1]; inner=np.zeros(len(Ps[0]),bool)
for P,J,H in zip(Ps,JS,HU): q,l=H[2](P); inner|=(l<.945*q)&(P[:,1]>J['neck'][1]+.6)&(abs(P[:,0])<1)
Ps,T=clean(Ps,T[~inner[T].any(1)])
par=np.arange(len(Ps[0]))
def find(i):
    while par[i]!=i: par[i]=par[par[i]]; i=par[i]
    return i
for t in T:
    a,b,c=map(find,t); par[b]=a; par[find(c)]=a
root=np.array([find(i) for i in range(len(par))]); big=np.bincount(root).argmax(); Ps,T=clean(Ps,T[root[T[:,0]]==big])
# Löcher schließen
def fill(Ps,T):
    dire={}
    for t in T.tolist():
        for i in range(3): dire[(t[i],t[(i+1)%3])]=1
    nx={}
    for (u,v) in dire:
        if (v,u) not in dire: nx.setdefault(v,[]).append(u)
    add=[]; F=[]
    while nx:
        s0=next(iter(nx)); L=[s0]; c=nx[s0].pop()
        if not nx[s0]: del nx[s0]
        while c!=s0 and c in nx:
            L.append(c); d=nx[c].pop()
            if not nx[c]: del nx[c]
            c=d
        if len(L)>2:
            k=len(Ps[0])+len(add); add.append(L); F+=[[L[i],L[(i+1)%len(L)],k] for i in range(len(L))]
    print('geschlossene Öffnungen',[len(x) for x in add]); return [np.r_[P,[P[L].mean(0) for L in add]] for P in Ps],np.r_[T,F]
Ps,T=fill(Ps,T)
ARM=np.radians(19)
def pose(P,J):
    P=P.copy()
    # Finger entspannt krümmen und zusammenführen (linke Seite, gespiegelt für rechts)
    for sg in(1,-1):
        mir=np.array([sg,1,1]); Q=P*mir; F=[[J[f'l-finger-{f}-{k}'] for k in(1,2,3,4)] for f in range(1,6)]; near=Q[:,0]>3.6
        segs=[(f,k,F[f][k],F[f][k+1]) for f in range(5) for k in range(3)]; D=np.full((len(Q),5),9.); 
        for f,k,a,b in segs:
            u=b-a; t=np.clip((Q-a)@u/(u@u),0,1); D[:,f]=np.minimum(D[:,f],np.linalg.norm(Q-a-t[:,None]*u,axis=1))
        own=D.argmin(1); n=np.cross(F[4][0]-F[1][0],F[2][3]-F[2][0]); n/=np.linalg.norm(n); mid=F[2][3]-F[2][0]; mid/=np.linalg.norm(mid)
        if n[1]>0: n=-n   # Handfläche zeigt zum Körper bzw. nach unten
        for f in range(5):
            ch=[x.copy() for x in F[f]]; sel=near&(own==f)
            u=ch[3]-ch[0]; u/=np.linalg.norm(u); ax=np.cross(u,n); ax/=np.linalg.norm(ax)
            sp=np.arcsin(np.clip(np.cross(u,mid)@n,-1,1))*(.62 if f else .25)
            L=(Q-ch[0])@u; w=ss((L+.12)/.3)*sel; Q=rot(Q,ch[0],n,w*sp); ch=[ch[0]]+[rot(c[None],ch[0],n,np.array([sp]))[0] for c in ch[1:]]; ax=rot(ax[None],np.zeros(3),n,np.array([sp]))[0]
            for k,a in enumerate(([.12,.22,.15] if f==0 else [.30+.05*f,.42,.26])):
                u=ch[k+1]-ch[k]; u/=np.linalg.norm(u); w=ss(((Q-ch[k])@u+.09)/.2)*sel; Q=rot(Q,ch[k],ax,w*a); ch=ch[:k+1]+[rot(c[None],ch[k],ax,np.array([a]))[0] for c in ch[k+1:]]
        # Arm senken
        S=J['l-shoulder']; x=Q[:,0]; g=(x-1.80)+(S[1]-.65-Q[:,1])*-.32; w=ss((g+.42)/1.25)*((Q[:,1]>1)|(x>3))*(x>1.15)
        Q=rot(Q,S,np.array([0,0,1.]),-ARM*w); P=np.where(((w>0)|near)[:,None],Q*mir,P)
    return P
def edges(T): return np.unique(np.sort(np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[0,2]]]),axis=1),axis=0)
def split(Ps,T,thr):
    E=edges(T); P=Ps[0]; L=np.linalg.norm(P[E[:,0]]-P[E[:,1]],axis=1); E=E[L>thr]; n=len(P); key={tuple(e):n+i for i,e in enumerate(E.tolist())}
    Ps=[np.r_[p,(p[E[:,0]]+p[E[:,1]])/2] for p in Ps]; R=[]
    for t in T.tolist():
        m=[key.get((min(t[i],t[(i+1)%3]),max(t[i],t[(i+1)%3]))) for i in range(3)]; c=sum(x is not None for x in m)
        if c==0: R.append(t)
        elif c==3: a,b,d=t; x,y,z=m; R+=[[a,x,z],[x,b,y],[z,y,d],[x,y,z]]
        else:
            if c==1:
                i=next(i for i in range(3) if m[i] is not None)
            else: i=(next(i for i in range(3) if m[i] is None)+1)%3
            a,b,d=t[i],t[(i+1)%3],t[(i+2)%3]; x=m[i]
            if c==1: R+=[[a,x,d],[x,b,d]]
            else: y=m[(i+1)%3]; R+=[[x,b,y],[a,x,y],[a,y,d]]
    return Ps,np.array(R)
def lap(P,T,w,it):
    E=edges(T); n=len(P); deg=np.bincount(E.ravel(),minlength=n); c=np.sort(np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[0,2]]]),axis=1); u,k=np.unique(c,axis=0,return_counts=True); w=np.broadcast_to(w,n).copy(); w[u[k==1].ravel()]=0
    for _ in range(it):
        for f in(w,-w*1.02 if TAUB else None):
            if f is None: continue
            s=np.stack([np.bincount(E[:,0],P[E[:,1],i],n)+np.bincount(E[:,1],P[E[:,0],i],n) for i in range(3)],1); P=P+f[:,None]*(s/deg[:,None]-P)
    return P
TAUB=True
Ps=[pose(P,J) for P,J in zip(Ps,JS)]
Ps,T=split(Ps,T,.09); Ps=[lap(P,T,.5,3) for P in Ps]
Ps,T=split(Ps,T,.115); Ps=[lap(P,T,.5,3) for P in Ps]
Ps,T=split(Ps,T,.103); Ps=[lap(P,T,.5,2) for P in Ps]
# Brust und Becken wie bei einer Schaufensterfigur glätten
def calm(P,J):
    global TAUB
    TAUB=False; hip=J['l-upper-leg'][1]; sh=J['l-shoulder'][1]; x=abs(P[:,0]); y=P[:,1]; z=P[:,2]
    a=np.exp(-((x/.5)**2+((y-(hip-.75))/.75)**2)**2)*(1+0*z)
    P=lap(P,T,.5*a,70); e=np.exp(-((x/.42)**2+((y-(hip-.1))/1.15)**2)**2)*(z<.1); P=lap(P,T,.5*e,160)
    b=np.exp(-(((x-1.0)/.75)**2+((y-(sh-1.35))/.75)**2)**2)*(z>.1); P=lap(P,T,.5*b,24)
    m=(P[:,0]>.5)&(P[:,0]<1.35)&(abs(y-(sh-1.0))<.9); c=P[np.flatnonzero(m)[P[m,2].argmax()]]
    for sg in(1,-1): b=np.exp(-(np.linalg.norm(P-c*[sg,1,1],axis=1)/.46)**3); P=lap(P,T,.5*b,380)
    TAUB=True; return P
Ps=[calm(P,J) for P,J in zip(Ps,JS)]
# Kopf auf die weiche Hülle legen; am Hals läuft das Netz ohne Naht weiter
def shead(P,T,J,H):
    global TAUB
    TAUB=False; c,f,_=H; w=ss((P[:,1]-J['neck'][1]-.35)/.4)*(abs(P[:,0])<1.3); v=P-c; w=w*(1-ss((np.degrees(np.arccos(np.clip(v[:,1]/np.linalg.norm(v,axis=1),-1,1)))-112-20*np.clip(v[:,2],0,1))/14))
    for it in range(14):
        P=lap(P,T,.5*w,8 if it<10 else 2); q,l=f(P); P=P+(w*(q/l-1))[:,None]*(P-c)
    TAUB=True; return P
Ps=[shead(P,T,J,H) for P,J,H in zip(Ps,JS,HU)]
def turnJ(J):
    J=dict(J); S=J['l-shoulder']
    for k in J:
        if k in('l-elbow','l-hand','l-hand-2','l-hand-3'): J[k]=rot(J[k][None],S,np.array([0,0,1.]),np.array([-ARM]))[0]
    return J
J=turnJ(JS[0]); nb=len(Ps[0])
if __name__=='__main__':
    print('Punkte',len(Ps[0]),'Flächen',len(T)); np.savez(D+'/shape.npz',M=Ps[0],F=Ps[1],T=T,nb=nb,**{'J_'+k:v for k,v in J.items()})
