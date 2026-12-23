# Schritt 3: Muskelbereiche und Relief. Erzeugt assets/body.bin.
# Bereiche sind weiche Vielecke auf abgewickelten Körperteilen: Rumpf (Bogenlänge, Höhe), Arme und Beine (Winkel, Länge).
import sys, gzip, numpy as np
D=sys.argv[1]; d=np.load(D+'/shape.npz'); M,F,T,nb=d['M'],d['F'],d['T'],int(d['nb']); J={k[2:]:d[k] for k in d.files if k[:2]=='J_'}
IDS=['','frontdelt','sidedelt','reardelt','upperchest','lowerchest','biceps','triceps','forearms','upperabs','lowerabs','obliques','traps','midback','lats','lowerback','glutes','sideglute','quadmid','quadouter','quadinner','adductors','hamouter','haminner','calves','soleus','shins']
n=len(M); A=M.copy(); A[:,0]=abs(A[:,0])
def smooth(pts,k=10): # geschlossene Catmull-Rom-Kurve
    p=np.array(pts,float); a,b,c,e=np.roll(p,1,0),p,np.roll(p,-1,0),np.roll(p,-2,0); t=np.arange(k)[:,None,None]/k
    q=.5*(2*b+(c-a)*t+(2*a-5*b+4*c-e)*t*t+(3*b-a-3*c+e)*t**3); return q.transpose(1,0,2).reshape(-1,2)
def sdf(Q,pts): # >0 innen, Abstand zum Rand
    p=smooth(pts); q=np.roll(p,-1,0); D2=np.full(len(Q),1e9); ins=np.zeros(len(Q),bool)
    for a,b in zip(p,q):
        u=b-a; t=np.clip(((Q-a)@u)/(u@u+1e-12),0,1); D2=np.minimum(D2,((Q-a-t[:,None]*u)**2).sum(1)); c=(a[1]>Q[:,1])!=(b[1]>Q[:,1]); ins^=c&(Q[:,0]<(b[0]-a[0])*(Q[:,1]-a[1])/((b[1]-a[1]) or 1e-12)+a[0])
    return np.where(ins,1,-1)*np.sqrt(D2)
S,E,H,Hip,K,An=[J['l-'+k] for k in('shoulder','elbow','hand','upper-leg','knee','ankle')]
def limb(a,b,front,out): # t entlang, Winkel 0 vorn, + außen
    u=b-a; L=np.linalg.norm(u); u/=L; f=front-front@u*u; f/=np.linalg.norm(f); o=np.cross(u,f); o*=np.sign(o@out); r=A-a; t=r@u/L; x,y=r@f,r@o; return t,np.degrees(np.arctan2(y,x)),np.hypot(x,y),L
Z,X=np.array([0,0,1.]),np.array([1.,0,0])
ta,aa,ra,La=limb(S,E,Z,X); tf,af,rf,Lf=limb(E,H,Z,X); tt,at,rt,Lt=limb(Hip,K,Z,X); tc,ac,rc,Lc=limb(K,An,Z,X)
arm=(((A[:,0]-1.80)+(S[1]-.75-A[:,1])*-.20>0)&(A[:,0]>1.45)&(A[:,1]>.2)|(A[:,0]>2.6)&(A[:,1]>0))&(np.arange(n)<nb)
x,y,z=A.T; tor=~arm&(np.arange(n)<nb); leg=tor&(y<1.9)
# Rumpf: Bogenlänge ab Vorder- bzw. Rückenmitte
sf=np.full(n,9.); sb=np.full(n,9.); ys=np.arange(-.6,7.3,.1); ref=[]
for yy in ys:
    m=tor&(abs(y-yy)<.14); q=np.c_[x,z][m]
    w=np.percentile(q[:,0],99.5) if len(q)>9 else .7; mid=q[q[:,0]<.5,1] if len(q)>9 else np.array([-.5,.5]); zf,zb=(mid.max(),mid.min()) if len(mid) else (.5,-.5); ref.append((w,(zf+zb)/2,max(.3,(zf-zb)/2)))
R=np.array(ref); W=np.interp(y,ys,R[:,0]); C=np.interp(y,ys,R[:,1]); H2=np.interp(y,ys,R[:,2]); ph=np.arctan2(x/W,(z-C)/H2)
g=np.linspace(0,np.pi,181); 
for i in np.flatnonzero(tor&(y>-.7)):
    ds=np.hypot(W[i]*np.cos(g),H2[i]*np.sin(g))*(g[1]); c=np.cumsum(ds)-ds[0]; sf[i]=np.interp(ph[i],g,c); sb[i]=c[-1]-sf[i]
fr=np.c_[sf,y]; ba=np.c_[sb,y]
reg=[] # (Muskel, Abstand, Höhe, Randbreite)
def add(name,dist,amp=.09,edge=.16,where=None): reg.append((IDS.index(name),np.where(where if where is not None else True,dist,-9),amp,edge))
front=tor&(ph<2.0); back=tor&(ph>1.15)
add('upperchest',sdf(fr,[(.07,5.45),(.10,5.92),(.7,6.02),(1.35,5.98),(1.72,5.72),(1.85,5.5),(1.2,5.42),(.6,5.38)]),.07,.2,front)
add('lowerchest',sdf(fr,[(.07,5.36),(.6,5.30),(1.2,5.34),(1.92,5.40),(2.02,5.05),(1.75,4.62),(1.35,4.32),(.85,4.18),(.35,4.24),(.08,4.5)]),.13,.24,front)
for a,b,wt,wb in((4.10,3.62,.62,.66),(3.56,3.02,.66,.68),(2.96,2.44,.68,.66)): add('upperabs',sdf(fr,[(.05,b+.04),(.05,a-.04),(.12,a),(wt-.12,a),(wt,a-.08),(wb,b+.08),(wb-.12,b),(.12,b)]),.085,.15,front)
add('lowerabs',sdf(fr,[(.04,2.3),(.12,2.36),(.55,2.36),(.66,2.25),(.62,1.8),(.45,1.2),(.22,.78),(.05,.75)]),.05,.2,front)
add('obliques',sdf(fr,[(.76,3.55),(1.2,3.45),(1.75,3.35),(2.1,2.9),(2.15,2.35),(2.0,2.02),(1.45,1.86),(.95,1.45),(.62,1.12),(.72,1.75),(.78,2.5)]),.06,.24,tor)
for i in range(4): add('obliques',sdf(fr,[(1.22+.12*i,4.10-.21*i),(1.60+.13*i,4.33-.21*i),(2.02+.06*i,4.32-.24*i),(1.95+.07*i,4.18-.24*i),(1.58+.12*i,4.13-.21*i)]),.045,.09,front)
add('traps',sdf(ba,[(.05,6.0),(.05,7.0),(.5,7.25),(.78,6.75),(1.15,6.42),(1.75,6.25),(1.65,6.0),(1.15,5.86),(.6,5.78)]),.07,.2,tor&(y>5.6))
add('midback',sdf(ba,[(.06,5.70),(.62,5.68),(1.02,5.62),(1.0,5.1),(.78,4.7),(.42,4.1),(.07,3.45)]),.075,.2,back)
add('midback',sdf(ba,[(1.12,5.66),(1.7,5.68),(1.95,5.35),(1.75,5.02),(1.32,4.86),(1.02,4.82),(1.12,5.2)]),.07,.2,back)
add('lats',sdf(ba,[(.10,3.25),(.5,4.02),(.88,4.68),(1.4,4.74),(1.95,4.92),(2.3,4.7),(2.2,4.0),(1.85,3.3),(1.42,2.7),(.95,2.3),(.62,2.5),(.35,2.85)]),.10,.3,back)
add('lowerback',sdf(ba,[(.07,3.12),(.30,2.76),(.56,2.42),(.72,2.12),(.55,1.82),(.12,1.62),(.06,2.2)]),.07,.18,back)
add('sideglute',sdf(ba,[(.72,1.92),(1.15,2.10),(1.7,2.0),(2.15,1.55),(2.3,.95),(2.0,.85),(1.6,1.18),(1.1,1.52)]),.06,.2,tor)
add('glutes',sdf(ba,[(.10,1.42),(.55,1.70),(1.05,1.44),(1.55,1.08),(1.95,.62),(1.9,.1),(1.5,-.22),(.95,-.32),(.42,-.2),(.14,.12),(.08,.8)]),.08,.34,back)
def pol(t,a,r0,L,pts,wrap=0): # Vieleck in (Winkel, t) -> Längen
    ang=np.where(a<wrap,a+360,a) if wrap else a; return sdf(np.c_[np.radians(ang)*r0,t*L],[(np.radians(p)*r0,q*L) for p,q in pts])
th=leg|(tor&(y<1)); nog=~((y>.35)&(x<.45))
add('quadmid',pol(tt,at,.85,Lt,[(-2,.13),(12,.2),(24,.4),(22,.62),(8,.80),(-8,.78),(-20,.6),(-18,.38),(-8,.2)]),.09,.24,th)
add('quadouter',pol(tt,at,.85,Lt,[(24,.2),(50,.14),(88,.2),(104,.45),(98,.72),(66,.87),(30,.85),(24,.72),(29,.5)]),.08,.26,th)
add('quadinner',pol(tt,at,.8,Lt,[(-26,.6),(-40,.52),(-62,.66),(-78,.84),(-62,.965),(-34,.94),(-14,.85)]),.11,.22,th)
add('adductors',pol(tt,at,.85,Lt,[(-22,.2),(-42,.12),(-85,.17),(-118,.2),(-122,.45),(-98,.66),(-72,.62),(-44,.46),(-26,.33)]),.05,.26,th&nog)
add('hamouter',pol(tt,at,.85,Lt,[(177,.36),(150,.33),(116,.35),(109,.55),(108,.8),(118,.97),(138,.95),(160,.76),(176,.6)]),.085,.26,th)
add('haminner',pol(tt,at,.85,Lt,[(183,.36),(210,.33),(236,.4),(244,.6),(248,.8),(240,.97),(222,.96),(200,.76),(184,.6)],-1),.085,.26,th)
sh=tor&(y<-2.9)
add('calves',pol(tc,ac,.55,Lc,[(184,.09),(215,.06),(246,.13),(262,.27),(250,.40),(222,.485),(190,.45),(184,.3)],-1),.10,.24,sh)
add('calves',pol(tc,ac,.55,Lc,[(176,.09),(150,.06),(118,.12),(104,.26),(118,.38),(146,.44),(174,.42),(176,.28)],-1),.09,.24,sh)
add('soleus',pol(tc,ac,.5,Lc,[(180,.50),(145,.475),(112,.42),(96,.36),(94,.5),(120,.66),(160,.80),(200,.80),(240,.68),(268,.52),(262,.42),(235,.50)],-1),.05,.2,sh)
add('shins',pol(tc,ac,.5,Lc,[(6,.1),(30,.07),(50,.14),(54,.35),(40,.6),(18,.78),(6,.74),(4,.4)]),.055,.18,sh)
add('shins',pol(tc,ac,.5,Lc,[(60,.12),(84,.12),(92,.3),(84,.6),(72,.78),(56,.68),(62,.4)]),.05,.16,sh)
up=(np.arange(n)<nb)&(x>1.35)&(y>3.2); da=tf<.03
add('frontdelt',pol(ta,aa,.72,La,[(-52,-.02),(-28,-.26),(20,-.30),(38,-.1),(52,.2),(64,.46),(38,.36),(4,.24),(-32,.13)]),.09,.24,up)
add('sidedelt',pol(ta,aa,.72,La,[(26,-.30),(90,-.42),(140,-.30),(126,-.05),(106,.2),(84,.54),(68,.46),(56,.18),(42,-.1)]),.10,.24,up)
add('reardelt',pol(ta,aa,.72,La,[(146,-.30),(190,-.28),(222,-.05),(205,.14),(160,.3),(112,.44),(100,.46),(114,.18),(132,-.05)],-60),.09,.24,up)
add('biceps',pol(ta,aa,.52,La,[(-4,.34),(30,.42),(48,.56),(42,.78),(14,.95),(-18,.95),(-52,.8),(-66,.56),(-46,.36)]),.13,.24,up&arm&da)
add('biceps',pol(ta,aa,.52,La,[(66,.52),(88,.56),(92,.74),(70,.92),(48,.92),(54,.74)]),.05,.14,up&arm&da)
add('triceps',pol(ta,aa,.52,La,[(98,.52),(120,.45),(172,.30),(180,.5),(178,.74),(160,.82),(124,.86),(102,.78)],-75),.10,.22,up&arm&da)
add('triceps',pol(ta,aa,.52,La,[(186,.26),(222,.20),(262,.34),(274,.56),(256,.78),(214,.84),(188,.76),(184,.5)],-75),.10,.22,up&arm&da)
lo=arm&(ta>.86)&(x>2.3)
add('forearms',pol(tf,af,.42,Lf,[(0,.05),(60,-.02),(120,.02),(150,.12),(140,.4),(110,.68),(60,.76),(20,.6),(-2,.3)],-150),.075,.2,lo)
add('forearms',pol(tf,af,.42,Lf,[(-8,.08),(-60,.0),(-120,.02),(-160,.12),(-150,.4),(-110,.68),(-60,.72),(-20,.55)]),.075,.2,lo)
ds=np.stack([r[1] for r in reg],1); best=ds.argmax(1); bd=ds.max(1); amp=np.array([r[2] for r in reg])[best]; ed=np.array([r[3] for r in reg])[best]; rid=np.array([r[0] for r in reg])
t=np.clip(bd/ed,0,1); h=np.where(bd>-1,amp*(np.sin(t*np.pi/2)),0); ID=np.where(bd>-.075,rid[best],0)
groove=np.exp(-(bd/.05)**2)*(bd>-1)
E2=np.unique(np.sort(np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[0,2]]]),axis=1),axis=0); deg=np.maximum(1,np.bincount(E2.ravel(),minlength=n))
def nbr(v): v=np.asarray(v,float); f=lambda c: np.bincount(E2[:,0],c[E2[:,1]],n)+np.bincount(E2[:,1],c[E2[:,0]],n); return (f(v) if v.ndim==1 else np.stack([f(c) for c in v.T],1))/(deg if v.ndim==1 else deg[:,None])
def blur(v,k,w=.5):
    for _ in range(k): v=v+w*(nbr(v)-v)
    return v
def normals(P):
    fn=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]); N=np.stack([sum(np.bincount(T[:,i],fn[:,k],n) for i in range(3)) for k in range(3)],1); return N/(np.linalg.norm(N,axis=1)[:,None]+1e-9)
h=blur(h,4); chest=np.isin(rid[best],[4,5])
def relief(P,k): N=blur(normals(P),6); return P+(N/np.linalg.norm(N,axis=1)[:,None])*(h*k)[:,None]
def fair(P): # zitternde Kanten glätten, ohne die Form zu schrumpfen (Hände, Füße, Gesicht bleiben)
    w=(.5*((y<6.9)&(y>-7)&~(arm&(tf>.85))))[:,None]
    for _ in range(4): P=P+w*(nbr(P)-P); P=P-w*1.03*(nbr(P)-P)
    return P
M2=fair(relief(M,1.0)); F2=fair(relief(F,np.where(chest,.12,.6)))
# Verschattung aus Hohlräumen: Krümmung auf mehreren Weiten
def cav(P):
    N=normals(P); o=np.zeros(n)
    for k,s in((3,5.),(14,2.6),(50,1.3)): o+=np.clip(((blur(P,k)-P)*N).sum(1)*s,-.10,.42)
    return blur(np.clip(1-1.25*np.clip(o,0,1),.25,1),1)
AO=(cav(M2)+cav(F2))/2
def norm(P): P=P.copy(); P[:,1]-=P[:,1].min(); return P/P[:,1].max()
Pm,Pf=norm(M2),norm(F2)
if __name__=='__main__':
    assert n<65536; print({k:int((ID==i).sum()) for i,k in enumerate(IDS)})
    q=lambda P: np.round(P*32767).astype('<i2').tobytes()
    raw=np.array([n,len(T)],'<u4').tobytes()+q(Pm)+q(Pf)+T.astype('<u2').tobytes()+ID.astype('u1').tobytes()+np.round(AO*255).astype('u1').tobytes()+np.round(groove*255).astype('u1').tobytes()+np.round(blur(arm.astype(float),40)*255).astype('u1').tobytes()
    open(sys.argv[2],'wb').write(gzip.compress(raw,9)); print('Punkte',n,'Datei',round(len(gzip.compress(raw,9))/1e6,2),'MB')
    rng=np.random.default_rng(4); pal=rng.uniform(.15,.95,(27,3)); pal[0]=.35; np.savez(D+'/dbg.npz',M=Pm,F=Pf,T=T,C=pal[ID]*AO[:,None]); np.savez(D+'/clay.npz',M=Pm,F=Pf,T=T,C=np.full((n,3),.5)*AO[:,None])
