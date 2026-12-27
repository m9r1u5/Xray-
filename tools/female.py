# Builds the female model. Bones, muscles, vessels and nerves are the male anatomy at female size and shoulder width.
# The pelvis, uterus, ovaries and tubes are real female ones (Human Reference Atlas). The body outline follows MakeHuman's female body.
import re,json,struct,subprocess,numpy as np
from scipy.spatial import cKDTree
from scipy.interpolate import RBFInterpolator
import bake as B
from bake import P,SEG,J,NS,CEN
import oalib as O
SIZE=.93;SW=.142                            # height 1.62 m; shoulder joints 284 mm apart
isarm=np.array([k>=4 and (k-4)%21<18 for k in range(NS)]);ss=lambda t:(lambda u:u*u*(3-2*u))(np.clip(t,0,1))
def sim(a,b):
    ma,mb=a.mean(0),b.mean(0);U,S,V=np.linalg.svd((b-mb).T@(a-ma));D=np.diag([1,1,np.sign(np.linalg.det(U@V))]);R=U@D@V;s=(S*np.diag(D)).sum()/((a-ma)**2).sum();return s,R,mb-s*R@ma
ap=lambda T,v:T[0]*v@T[1].T+T[2]
def base(v,a,w):
    v=v*SIZE;wa=isarm[a[:,0]]*w+isarm[a[:,1]]*(1-w);wh=np.isin(a[:,0],[2,3])*w+np.isin(a[:,1],[2,3])*(1-w)
    s0=J['shoulderl'][0]*SIZE;kx=SW/s0;t=v[:,0]*(kx-1)*ss((v[:,1]-.98)/.15)*(1-wh);v[:,0]+=t*(1-wa)+np.sign(v[:,0])*s0*(kx-1)*wa;return v
PEL=('hip_bone_l','hip_bone_r','sacrum','coccyx');Q=[];old={}
for p in P:
    q=dict(p);q['v']=base(p['v'],p['a'],p['w'])
    if p['id'] in PEL:old[p['id']]=q['v'];continue
    if p['id'] in('prostate','urinary_bladder') or p['id'].startswith('seminal_gland'):continue
    Q.append(q)
def glb(f):
    b=open(f,'rb').read();n=struct.unpack('<I',b[12:16])[0];j=json.loads(b[20:20+n]);bb=b[20+n+8:];o={}
    def acc(i):
        a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];t={5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']];c={'SCALAR':1,'VEC3':3}[a['type']];return np.frombuffer(bb,t,a['count']*c,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,c)
    for x in j['nodes']:
        if 'mesh' in x:p=j['meshes'][x['mesh']]['primitives'][0];o[x['name'][5:]]=(acc(p['attributes']['POSITION']).astype(float),acc(p['indices']).reshape(-1,3).astype(int))
    return o
h=glb('/home/claude/ref/ccf_src/v1.3/models/VH_F_Pelvis.glb')
H_='/home/claude/ref/ccf_src/v1.3/models/VH_F_';h=glb(H_+'Pelvis.glb')
def weld(parts):
    v=np.vstack([p[0] for p in parts]);o=np.cumsum([0]+[len(p[0]) for p in parts[:-1]]);i=np.vstack([p[1]+k for p,k in zip(parts,o)])
    u,ix,inv=np.unique(np.round(v*2e4).astype(int),axis=0,return_index=True,return_inverse=True);i=inv.reshape(-1)[i];return v[ix],i[(i[:,0]!=i[:,1])&(i[:,1]!=i[:,2])&(i[:,0]!=i[:,2])]
hip={s:weld([h[f'{n}_compact_bone_{s.upper()}'] for n in('ilium','pubis','ischium')]) for s in 'lr'}
rng=np.random.default_rng(1)
def socket(s):                              # sphere that fills the hip socket
    v,i=hip[s];il,pu,isc=[h[f'{n}_compact_bone_{s.upper()}'][0] for n in('ilium','pubis','ischium')]
    c=il[np.argsort(cKDTree(pu).query(il)[0]+cKDTree(isc).query(il)[0])[:40]].mean(0);sg=1 if s=='l' else -1
    f=np.cross(v[i[:,1]]-v[i[:,0]],v[i[:,2]]-v[i[:,0]]);n=np.zeros_like(v);[np.add.at(n,i[:,k],f) for k in range(3)];n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-12
    m=(np.linalg.norm(v-c,axis=1)<.045);v,n=v[m],n[m];best=(0,)
    for _ in range(6000):
        q=v[rng.choice(len(v),4,False)];A=np.c_[2*q,np.ones(4)]
        try:s_=np.linalg.solve(A,(q**2).sum(1))
        except np.linalg.LinAlgError:continue
        rad=s_[3]+s_[:3]@s_[:3]
        if not .019**2<rad<.029**2:continue
        rad=rad**.5;dv=s_[:3]-v;l=np.linalg.norm(dv,axis=1);ok=(abs(l-rad)<.0012)&((n*dv).sum(1)/l>.7)
        if ok.sum()>best[0]:best=(ok.sum(),s_[:3],rad,len(v))
    print('hip socket',s,best[0],'points, radius mm',round(best[2]*1000,1));return best[1]
hc={s:socket(s) for s in 'lr'}
top=lambda v:v[v[:,1]>v[:,1].max()-.012].mean(0)
B.index(Q+[dict(l='bones',id=k,v=v) for k,v in old.items()]);J0=B.joints()[0];head={s:J0['hip'+s] for s in 'lr'}
def marks(a,hd):
    o=[]
    for s in 'lr':
        v=a['hip_bone_'+s];up=v[v[:,1]>np.median(v[:,1])+.02];lo=v[v[:,1]<np.median(v[:,1])]
        o+=[v[v[:,1].argmax()],up[up[:,2].argmax()],up[np.abs(up[:,0]).argmax()],up[up[:,2].argmin()],v[v[:,1].argmin()],lo[np.abs(lo[:,0]).argmin()],hd[s]]
    return np.array(o+[top(a['sacrum']),a['sacrum'][a['sacrum'][:,1].argmin()],a['coccyx'][a['coccyx'][:,1].argmin()]])
raw={'hip_bone_l':hip['l'][0],'hip_bone_r':hip['r'][0],'sacrum':h['sacrum'][0],'coccyx':h['coccyx'][0]}
A_=np.array([hc['l'],hc['r'],top(raw['sacrum'])]);C_=np.array([head['l'],head['r'],top(old['sacrum'])]);X=sim(A_,C_);mo=marks(old,head)
for _ in range(4):
    mr=marks({k:ap(X,v) for k,v in raw.items()},{s:ap(X,hc[s][None])[0] for s in 'lr'});Y=sim(np.vstack([mr,mr*[-1,1,1]]),np.vstack([mo,mo*[-1,1,1]]));X=(X[0],Y[1]@X[1],Y[1]@X[2])
k_=.88;R_=X[1];X=(k_,R_,(C_[:2].mean(0)*.6+C_[2]*.4)-k_*R_@(A_[:2].mean(0)*.6+A_[2]*.4))   # natural size for her height
f=lambda v:ap(X,v)
print('hip centres and sacrum off by mm',((f(A_)-C_)*1000).round())
new={'hip_bone_l':(f(hip['l'][0]),hip['l'][1]),'hip_bone_r':(f(hip['r'][0]),hip['r'][1])}
for k in('sacrum','coccyx'):v,i=weld([h[k]]);new[k]=(f(v),i)
wid=lambda a:np.ptp(np.vstack([a['hip_bone_l'],a['hip_bone_r']]),axis=0).round(3);print('pelvis w/h/d: scaled male',wid(old),'real female',wid({k:v[0] for k,v in new.items()}))
name={p['id']:p for p in P}
for k,(v,i) in new.items():q=dict(name[k]);q.update(v=v,i=i,a=np.full((len(v),2),SEG['pelvis']),w=np.ones(len(v)));Q.append(q)
B.FHEAD={s:f(hc[s][None])[0] for s in 'lr'}
m1=marks({k:v[0] for k,v in new.items()},B.FHEAD);print('pelvis landmark moves mm',(np.linalg.norm(m1-mo,axis=1)*1000).round())
bones=[q for q in Q if q['l']=='bones' and q['id'] not in new]
fix=np.vstack([q['v'][::25] for q in bones if q['g'] in(SEG['chest'],SEG['shankl'],SEG['shankr'])]+[J0['kneel'][None],J0['kneer'][None]])
rb=RBFInterpolator(np.vstack([mo,fix]),np.vstack([m1-mo,np.zeros_like(fix)]),kernel='linear',smoothing=1e-3,neighbors=80)
dS=top(new['sacrum'][0])-top(old['sacrum']);yS,yT=top(old['sacrum'])[1],B.t12[1]*SIZE
for q in Q:
    if q['l']=='skin' or q['id'] in new:continue
    if re.match('femur|patella',q['id']):    # stiff bones: swing from the knee to the new socket
        s=q['id'][-1];y=np.clip((q['v'][:,1]-J0['knee'+s][1])/(head[s][1]-J0['knee'+s][1]),0,1.1);q['v']=q['v']+(B.FHEAD[s]-head[s])*y[:,None];continue
    if re.match('vertebra_l',q['id']):q['v']=q['v']+dS*np.clip((yT-q['v'][:,1].mean())/(yT-yS),0,1);continue
    if q['l']=='bones':continue
    m=~isarm[q['a'][:,0]]&(q['v'][:,1]<yT+.02)&(q['v'][:,1]>J0['kneel'][1]-.02)
    if m.any():d=np.zeros_like(q['v']);d[m]=rb(q['v'][m]);q['v']=q['v']+d
for k,n,sd,fl in(('urinary_bladder','Urinary bladder','','Urinary_Bladder'),('uterus','Uterus','','Uterus'),('ovary_l','Ovary','left','Ovary_L'),('ovary_r','Ovary','right','Ovary_R'),('fallopian_tube_l','Uterine (fallopian) tube','left','Fallopian_Tube_L'),('fallopian_tube_r','Uterine (fallopian) tube','right','Fallopian_Tube_R')):
    g_=glb(H_+fl+'.glb');print(k,[(a,len(b[0])) for a,b in g_.items()]);v,i=weld(list(g_.values()));v=f(v);print('   centre',v.mean(0).round(3),'size mm',(np.ptp(v,axis=0)*1000).round())
    Q.append(dict(l='organs',id=k,name=n,side=sd,anc=[],v=v,i=i,a=np.full((len(v),2),SEG['pelvis']),w=np.ones(len(v)),organ=1))
B.index(Q);Jf=B.joints()[0]
# body outline: MakeHuman's female body, moved so that its joints match, then our skin is pulled onto it
sk=next(q for q in Q if q['l']=='skin');sv,sf=O.g('female','skin');sv=sv.copy()
cat={c['key']:c for c in json.load(open('/home/claude/ref/oa/package/catalog.json'))};af=lambda k:np.array(cat[k]['anchorFemale'])
ys=[0,af('ankle_l')[1],af('knee_l')[1],af('hip_l')[1],af('shoulder_l')[1],1.62];yt=[0,Jf['anklel'][1],Jf['kneel'][1],Jf['hipl'][1],Jf['shoulderl'][1],1.62]
xs=[af('ankle_l')[0],af('ankle_l')[0],af('knee_l')[0],af('hip_l')[0],af('shoulder_l')[0],1];xt=[Jf['anklel'][0],Jf['anklel'][0],Jf['kneel'][0],Jf['hipl'][0],Jf['shoulderl'][0],1]
print('outline joints y',np.round(ys,3),np.round(yt,3),'x',np.round(xs,3),np.round(xt,3))
armv=np.abs(sv[:,0])>np.interp(sv[:,1],[.6,.8,.95,1.1,1.2,1.3],[.175,.185,.165,.15,.15,.5]);keep=~armv[sf].any(1)
yo=sv[:,1].copy();shift=np.interp(yo,ys[:5],np.array(xt[:5])-np.array(xs[:5]));leg=1-ss((yo-.72)/.1)
sv[:,0]=np.where(leg>.5,sv[:,0]+np.sign(sv[:,0])*np.minimum(1,np.abs(sv[:,0])/.05)*shift*1.0,sv[:,0]*np.interp(yo,[.72,ys[3],1.0,ys[4]],[1,1,1,SW/af('shoulder_l')[0]]))
sv[:,1]=np.interp(yo,ys,yt)
bn=lambda pre,j:np.vstack([q['v'] for q in Q if q['id']==pre]).mean(0)
z0=np.interp(yo,[ys[1],ys[2],ys[3],ys[4]],[Jf['anklel'][2]-af('ankle_l')[2],Jf['kneel'][2]-af('knee_l')[2],Jf['hipl'][2]-af('hip_l')[2],Jf['shoulderl'][2]-af('shoulder_l')[2]]);sv[:,2]+=z0
use=sf[keep];tri=sv[use];surf=np.vstack([sv[np.unique(use)],tri.mean(1),(tri[:,0]+tri[:,1])/2,(tri[:,1]+tri[:,2])/2]);ks=cKDTree(surf)
x=sk['v'].copy();n=len(x);bw=np.zeros((n,NS));r=np.arange(n);bw[r,sk['a'][:,0]]+=sk['w'];bw[r,sk['a'][:,1]]+=1-sk['w']
hold=[k for k in range(NS) if isarm[k] or k in(SEG['head'],SEG['jaw'],SEG['footl'],SEG['footr'])];free=(1-bw[:,hold].sum(1))*(1-ss((x[:,1]-Jf['shoulderl'][1]+.02)/.06));free=np.clip(free,0,1)[:,None]*np.where((np.abs(x[:,0])<.05)&(x[:,1]>.64)&(x[:,1]<.80),.0,1)[:,None]
E=np.vstack([sk['i'][:,[0,1]],sk['i'][:,[1,2]],sk['i'][:,[2,0]]]);E=np.unique(np.vstack([E,E[:,::-1]]),axis=0);deg=np.bincount(E[:,0],minlength=n)[:,None]
def lap(u,c):L=np.zeros_like(u);np.add.at(L,E[:,0],u[E[:,1]]);return u+(L/np.maximum(deg,1)-u)*c
print('outline gap mm',np.quantile(ks.query(x[free[:,0]>.9])[0]*1000,[.5,.95]).round(1))
for it in range(10):
    d,i=ks.query(x);D=(surf[i]-x)*free
    for _ in range(max(0,6-it)):D=lap(D,.7)*free          # move neighbours together so the surface stays smooth
    x=x+D*(.8 if it<9 else .6)
    if it<8:x=x+(lap(x,.4)-x)*free
gm=(np.abs(x[:,0])<.055)&(x[:,1]>.63)&(x[:,1]<.81)
for _ in range(300):x[gm]=lap(x,.6)[gm]
sk['v']=x
import subprocess
for k,q in enumerate(Q):
    if q['id'] in new or q.get('organ'):
        tgt={'uterus':3000,'fallopian_tubes':3000,'coccyx':700,'sacrum':5000}.get(q['id'],7000 if q['id'] in new else 424)
        tgt=min(tgt,len(q['i']));q['v'].astype('<f4').tofile('s.v');q['i'].astype('<u4').tofile('s.i');subprocess.run(['node','simp.mjs',str(tgt)],check=True)
        i=np.fromfile('s.o','<u4').reshape(-1,3);u,iv=np.unique(i,return_inverse=True);q['v']=q['v'][u];q['i']=iv.reshape(-1,3);q['a']=q['a'][u];q['w']=q['w'][u]
sc=B.sc/SIZE
cen={k:base(np.array([c],float),*B.trunk(np.array([c[1]],float)))[0].round(4).tolist() for k,c in CEN.items()};cen['pelvis'][1]=round(float(Jf['hipl'][1]+.045),4)
Jf['hipw']=np.array(.605*2*SW*1.08)
print('shoulder/trunk male, female',[(2*j['shoulderl'][0]/(j['shoulderl'][1]-j['hipl'][1])).round(3) for j in(J,Jf)],'hip joint/shoulder',[(j['hipl'][0]/j['shoulderl'][0]).round(3) for j in(J,Jf)])
B.pack(Q,'female',Jf,sc,B.R,B.t,cen)
