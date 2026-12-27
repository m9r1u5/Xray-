import json,re,base64,struct,numpy as np
from scipy.spatial import cKDTree
P=json.load(open('parts.json'));B=open('parts.bin','rb').read()
for p in P:
    p['v']=np.frombuffer(B,'<f4',p['nv']*3,p['off']).reshape(-1,3).astype(float)
    p['i']=np.frombuffer(B,'<u4',p['ni'],p['off']+p['nv']*12).reshape(-1,3).copy()
def index(Q):
    global by;by={(p['l'],p['id']):p for p in Q}
index(P)
bone=lambda n:by[('bones',n)]['v']
ORD=['first','second','third','fourth','fifth']
SEG={'pelvis':0,'chest':1,'head':2,'jaw':3}
for si,s in enumerate('lr'):
    b=4+si*21
    for k,n in enumerate(['uarm','farm','palm']):SEG[n+s]=b+k
    for f in range(5):
        for k in range(3):SEG[f'f{f}{k}{s}']=b+3+f*3+k
    for k,n in enumerate(['thigh','shank','foot']):SEG[n+s]=b+18+k
NS=46
# ---- joints
def near(A,Bv,frac=.1):
    d,_=cKDTree(Bv).query(A);k=max(4,int(len(A)*frac));return A[np.argsort(d)[:k]].mean(0)
def joint(A,Bv,f=.1):return (near(A,Bv,f)+near(Bv,A,f))/2
FHEAD=None
def joints():
    J={}
    for s in 'lr':
        b=lambda n:bone(n+'_'+s)
        hum,sca,uln,rad=b('humerus'),b('scapula'),b('ulna'),b('radius')
        top=hum[hum[:,1]>hum[:,1].max()-.035]; J['shoulder'+s]=near(hum,sca,.15)*.6+top.mean(0)*.4
        J['elbow'+s]=joint(hum,np.vstack([uln,rad]),.12)
        carp=np.vstack([b('scaphoid_bone'),b('lunate_bone')]);J['wrist'+s]=joint(rad,carp,.1)
        fem,tib,tal,cal=b('femur'),b('tibia'),b('talus'),b('calcaneus')
        J['hip'+s]=near(fem,bone('hip_bone_'+s),.12) if not FHEAD else FHEAD[s];J['knee'+s]=joint(fem,tib,.15);J['ankle'+s]=joint(tib,tal,.15)
        J['heel'+s]=cal[np.argsort(cal[:,2])[:20]].mean(0)
        J['toe'+s]=np.mean([b(f'distal_phalanx_of_{o}_finger_of_foot').mean(0) for o in ORD[:2]],0)
        H=[J['wrist'+s]]
        for f,o in enumerate(ORD):
            mc=b(f'{o}_metacarpal_bone');pp=b(f'proximal_phalanx_of_{o}_finger_of_hand');dp=b(f'distal_phalanx_of_{o}_finger_of_hand')
            if f==0:
                c=joint(b('trapezium_bone'),mc,.12);j1=joint(mc,pp,.15);j2=joint(pp,dp,.15);chain=[c,j1,j2]
            else:
                mp=b(f'middle_phalanx_of_{o}_finger_of_hand');j1=joint(mc,pp,.15);j2=joint(pp,mp,.15);j3=joint(mp,dp,.15);chain=[j1,j2,j3]
            d=dp.mean(0)-chain[-1];d/=np.linalg.norm(d);t=((dp-chain[-1])@d).max();chain.append(chain[-1]+d*(t-.002));H+=chain
        J['hand'+s]=np.array(H)
    c7=bone('vertebra_c7').mean(0);c1=bone('atlas_c1').mean(0);J['c7']=c7;J['c1']=c1
    t12=bone('vertebra_t12').mean(0);l5=bone('vertebra_l5').mean(0)
    return J,c7,c1,t12,l5
J,c7,c1,t12,l5=joints()
for k in ['shoulderl','shoulderr','elbowl','wristl','hipl','kneel','anklel','heell','toel','c7','c1']:print(k,J[k].round(3))
print('hand',J['handl'].round(3)[[0,1,4,5,8,17,20]])
# ---- rigid bone segments
def bseg(id):
    m=re.match(r'(.*)_([lr])$',id);n,s=(m[1],m[2]) if m else (id,'')
    if n in('mandible',) or n.startswith('lower_'):return SEG['jaw']
    m2=re.match(r'(proximal|middle|distal)_phalanx_of_(\w+)_finger_of_hand',n)
    if m2:
        f=ORD.index(m2[2]);k={'proximal':0,'middle':1,'distal':2}[m2[1]]
        if f==0:k={'proximal':1,'distal':2}[m2[1]]
        return SEG[f'f{f}{k}{s}']
    if n=='first_metacarpal_bone':return SEG['f00'+s]
    if 'metacarpal' in n or n in('scaphoid_bone','lunate_bone','triquetrum_bone','pisiform_bone','trapezium_bone','trapezoid_bone','capitate_bone','hamate_bone','triquetral_bone') or ('hand' in n):return SEG['palm'+s]
    if n=='humerus':return SEG['uarm'+s]
    if n in('radius','ulna'):return SEG['farm'+s]
    if n in('femur','patella'):return SEG['thigh'+s]
    if n in('tibia','fibula'):return SEG['shank'+s]
    if 'foot' in n or 'metatarsal' in n or n in('calcaneus','talus','navicular_bone','cuboid_bone') or 'cuneiform' in n:return SEG['foot'+s]
    if n in('hip_bone','sacrum','coccyx'):return SEG['pelvis']
    if n in('clavicle','scapula','xiphoid_process') or 'rib' in n or 'stern' in n or n.startswith('vertebra_t'):return SEG['chest']
    if n.startswith('vertebra_c') or n.startswith('vertebra_l') or n in('atlas_c1','axis_c2','hyoid_bone','thyroid_cartilage','cricoid_cartilage'):return -1
    return SEG['head']
ss=lambda t:(lambda u:u*u*(3-2*u))(np.clip(t,0,1))
def trunk(y):
    a=np.zeros((len(y),2),int);w=np.ones(len(y))
    up=y>c7[1]-.02
    a[up]=[SEG['chest'],SEG['head']];w[up]=1-ss((y[up]-(c7[1]-.02))/(c1[1]-c7[1]+.02))
    a[~up]=[SEG['pelvis'],SEG['chest']];w[~up]=1-ss((y[~up]-l5[1])/(t12[1]-l5[1]))
    return a,w
segv={k:[] for k in range(NS)}
unk=[]
for p in P:
    if p['l']!='bones':continue
    g=bseg(p['id']);p['g']=g
    if g==SEG['head'] and p['v'][:,1].mean()<c1[1]:unk.append(p['id'])
    if g>=0:segv[g].append(p['v'])
    else:
        for v in p['v']:segv[SEG['pelvis'] if v[1]<(l5[1]+t12[1])/2 else SEG['chest'] if v[1]<(c7[1]+c1[1])/2 else SEG['head']].append(v[None])
print('check head-assigned low:',unk);print('empty segs',[k for k in SEG if not segv[SEG[k]]])
def dens(vs):
    v=np.vstack(vs);return v
KD={k:cKDTree(dens(v)) for k,v in segv.items()}
# long bones have few vertices along the shaft: add points along the axis
for s in 'lr':
    for n,a,b in(('uarm','shoulder','elbow'),('farm','elbow','wrist'),('thigh','hip','knee'),('shank','knee','ankle')):
        ax=np.linspace(J[a+s],J[b+s],60);KD[SEG[n+s]]=cKDTree(np.vstack([dens(segv[SEG[n+s]]),ax]))
adj={k:{} for k in range(NS)}
def A(a,b,w):adj[SEG[a]][SEG[b]]=w;adj[SEG[b]][SEG[a]]=w
A('pelvis','chest',.05);A('chest','head',.05);A('head','jaw',.02)
for s in 'lr':
    A('chest','uarm'+s,.045);A('uarm'+s,'farm'+s,.035);A('farm'+s,'palm'+s,.02);A('pelvis','thigh'+s,.06);A('thigh'+s,'shank'+s,.045);A('shank'+s,'foot'+s,.025)
    for f in range(5):A('palm'+s,f'f{f}0{s}',.01);A(f'f{f}0{s}',f'f{f}1{s}',.006);A(f'f{f}1{s}',f'f{f}2{s}',.006)
ARM=[k for n,k in SEG.items() if k>=4 and (k-4)%21<18]
def soft(v,arm=None):
    D=np.stack([KD[k].query(v)[0] for k in range(NS)],1)
    # in the resting pose the hands hang next to the thighs: a line down each side keeps the two apart
    ax=np.abs(v[:,0]);b=np.interp(v[:,1],[.6,.72,.8,.9,1.1,1.25],[.26,.215,.2,.2,.172,.15]);low=v[:,1]<1.27
    inn=low&(ax<b);out=low&(ax>=b)&(v[:,1]>.55)
    if arm is not None:inn&=False;out&=False
    D[np.ix_(inn,ARM)]+=9
    oth=[k for k in range(NS) if k not in ARM];D[np.ix_(out,oth)]+=9
    if arm is not None:
        D[np.ix_(~arm,[SEG['uarml'],SEG['uarmr']])]+=.025
        D[np.ix_(~arm,[k for k in ARM if (k-4)%21>0])]+=9
        D[np.ix_(arm,[k for k in oth if k!=SEG['chest']])]+=9
    s1=D.argmin(1);a=np.zeros((len(v),2),int);w=np.ones(len(v))
    ta,tw=trunk(v[:,1])
    for i in range(len(v)):
        k=s1[i];nb=adj[k];cand=min(nb,key=lambda q:D[i,q]);t=(D[i,cand]-D[i,k])/nb[cand]
        intr=k in(0,1,2) and cand in(0,1,2)
        if k in(0,1,2) and (intr or t>=1):
            # only the neck may follow the head, only the belly blends with the pelvis
            a[i]=ta[i];w[i]=tw[i]
        else:a[i]=[k,cand];w[i]=.5+.5*min(1,t)
    return a,w
def weights(p):
    v=p['v'];n=len(v)
    if p['l']=='bones':
        if p['g']>=0:return np.full((n,2),p['g']),np.ones(n)
        return trunk(v[:,1])
    if p['l'] in('brain','eyes'):return np.full((n,2),SEG['head']),np.ones(n)
    if p['l']=='organs':
        if p['id']=='tongue' or 'gland' in p['id'] and p['v'][:,1].mean()>c1[1]-.04:return np.full((n,2),SEG['jaw' if p['id']=='tongue' or 'parotid' not in p['id'] else 'head']),np.ones(n)
        return trunk(v[:,1])
    if p['l']=='skin':return soft(v,np.array([c=='1' for c in p['lab']]))
    if p['l']=='muscles':return soft(v,np.full(n,'muscular_system_of_upper_limb' in p['anc'] or 'muscles_of_upper_limb' in p['anc']))
    return soft(v)
# ---- align to MediaPipe's canonical face, through the skull that Hashem Al-Ghaili already fitted to it
html=open('/home/claude/ref/xray-mirror_src/index.html',encoding='utf8').read()
meta=json.loads(re.search(r'id="meshmeta"[^>]*>(.*?)</script>',html,re.S)[1]);raw=base64.b64decode(re.search(r'id="meshdata"[^>]*>(.*?)</script>',html,re.S)[1].strip())
m=next(x for x in meta['meshes'] if x['name']=='cranium');q=np.frombuffer(raw,'<u2',m['nv']*3,m['offV']).reshape(-1,3)
T=np.array(m['min'])+q/65535*np.array(m['size'])
skn=['frontal_bone','occipital_bone','sphenoid_bone']+[x+'_'+s for s in 'lr' for x in('maxilla','parietal_bone','temporal_bone','zygomatic_bone','nasal_bone')]
S0=np.vstack([bone(n) for n in skn])
sc=(T.max(0)-T.min(0)).mean()/(S0.max(0)-S0.min(0)).mean();R=np.eye(3);t=(T.max(0)+T.min(0))/2-sc*(S0.max(0)+S0.min(0))/2
kt=cKDTree(T)
for it in range(80):
    X=sc*S0@R.T+t;d,ix=kt.query(X);k=d<np.quantile(d,.85);a,b=S0[k],T[ix[k]];ma,mb=a.mean(0),b.mean(0)
    U,Sg,Vt=np.linalg.svd((b-mb).T@(a-ma));R=U@Vt;sc=Sg.sum()/((a-ma)**2).sum();t=mb-sc*R@ma
print('face fit: scale',sc,'mean err cm',d.mean().round(3),'angle deg',np.degrees(np.arccos((np.trace(R)-1)/2)).round(2))
inv=lambda p:((np.array(p)-t)@R)/sc
fit=meta['fit'];jp=meta['jawPivot']
# ---- normals + pack
LAY=['skin','bones','organs','vessels','nerves','muscles','brain','eyes']
def color(p):
    i,l,a=p['id'],p['l'],p['anc'];h=' '.join([i]+a)
    if l=='bones':return '#f2ead8' if 'teeth' in h or 'incisor' in h or 'molar' in h else '#cfe0e6' if 'cartilage' in h else '#eadfc6'
    if l=='vessels':
        art='arterial_system' in h or 'arter' in i or 'aort' in i
        if 'pulmonary_arter' in h or i=='pulmonary_trunk' or 'of_left_lung' in i and 'arter' in i or 'of_right_lung' in i and 'arter' in i:art=False
        elif 'pulmonary_vein' in h:art=True
        return '#e5372f' if art else '#3f6fe0'
    if l=='nerves':return '#ffd84a'
    if l=='muscles':return '#d8d3c4' if re.search('tendon|ligament|linea|tract',i) else '#b8443a'
    if l=='eyes':return {'iris':'#4d7f9e','cornea':'#cfe6f2','lens':'#e9f4ff'}.get(i[:-2],'#f4f4ee')
    if l=='brain':
        for k,c in(('cerebell','#d9a45c'),('brainstem','#c98f6a'),('midbrain','#c98f6a'),('frontal_lobe','#f08fa8'),('parietal_lobe','#f3b56b'),('temporal_lobe','#8fc6a0'),('occipital_lobe','#8fa8e8')):
            if k in h:return c
        return '#d9a0c4'
    if l=='organs':
        for k,c in(('uterus','#d9788a'),('ovary','#f0d9b0'),('fallopian','#e6a0a8'),('prostate','#c98f6a'),('seminal','#d9c08a'),('atrium','#c8323c'),('ventricle','#d8404a'),('lung','#e79aa6'),('bronch','#9fd0dc'),('trachea','#9fd0dc'),('liver','#8f3a2c'),('gallbladder','#5a9a4a'),('stomach','#e2a27e'),('oesoph','#d99a86'),('colon','#c98a62'),('append','#c98a62'),('duoden','#e6ab8c'),('jejun','#e6ab8c'),('kidney','#9c3f38'),('renal','#9c3f38'),('ureter','#e0c070'),('bladder','#e0c070'),('spleen','#7c3a58'),('pancreas','#e8c27a'),('thyroid','#b5524c'),('suprarenal','#e0b050'),('tongue','#d8707a')):
            if k in i and not(k=='lung' and 'bronch' in i):return c
    return '#d9b8a0'
def nice(p):
    n=(p['name'] or p['id']).strip();n=re.sub(r'\s+',' ',n);n=n.replace('finger of foot','toe').replace('of first finger of hand','of thumb').replace(' finger of hand',' finger').replace('(renal cortex)','')
    n={'Renal cortex':'Kidney','Occipital lobe':'Occipital lobe','Bucinator':'Buccinator','Jejunum':'Small intestine (jejunum and ileum)'}.get(n,n)
    return n[0].upper()+n[1:]
def pack(P,out,J,sc,R,t,centres):
    allv=np.vstack([p['v'] for p in P]);mn=allv.min(0);sz=(allv.max(0)-mn).max()*1.0001
    inv=lambda p:((np.array(p)-t)@R)/sc
    vb=[];ib=[];st=[];rng={};base=0;ni=0
    for l in LAY:
        s0=ni
        for p in [p for p in P if p['l']==l]:
            v,ix=p['v'],p['i'];n=np.zeros_like(v);f=np.cross(v[ix[:,1]]-v[ix[:,0]],v[ix[:,2]]-v[ix[:,0]])
            for k in range(3):np.add.at(n,ix[:,k],f)
            n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
            a,w=p['a'],p['w'];rec=np.zeros(len(v),dtype=[('p','<u2',3),('s','<u2'),('g','u1',2),('w','u1'),('_','u1'),('n','i1',3),('_2','u1')])
            rec['p']=np.round((v-mn)/sz*65535);rec['s']=len(st);rec['g']=a;rec['w']=np.round(w*255);rec['n']=np.round(n*127);vb.append(rec.tobytes());ib.append((ix+base).astype('<u4').tobytes())
            c=(v.max(0)+v.min(0))/2;j=((v-v.mean(0))**2).sum(1);an=int(np.argmin(((v-v.mean(0))**2).sum(1)))
            r=np.linalg.norm(v-v.mean(0),axis=1).max()
            grp=next((x for x in p['anc'] if re.search('_lobe$|^cerebellum$|^brainstem$',x)),'') if l=='brain' else ''
            st.append([nice(p),p['side'][:1] if p['side'] in('left','right') else (p['id'][-1] if re.search('_[lr]$',p['id']) else ''),LAY.index(l),color(p),[round(float(x),4) for x in v[an]],int(a[an][0]),int(a[an][1]),round(float(w[an]),3),round(float(r),4),grp])
            base+=len(v);ni+=ix.size
        rng[l]=[s0,ni-s0]
    V=b''.join(vb);I=b''.join(ib);open('../xray-/'+out+'.bin','wb').write(V+I)
    js={'nv':base,'ni':ni,'min':mn.round(6).tolist(),'size':float(sz),'layers':LAY,'ranges':rng,'structures':st,'centres':centres,'joints':{k:np.round(v,5).tolist() for k,v in J.items()},
     'face':{'scale':sc,'R':R.tolist(),'t':t.tolist(),'fit':fit,'jawPivot':jp,'ear':[inv(fit['234']).tolist(),inv(fit['454']).tolist()],'nose':inv(fit['1']).tolist()}}
    json.dump(js,open('../xray-/'+out+'.json','w'),separators=(',',':'),ensure_ascii=False)
    print(base,ni//3,len(V+I)/1e6,len(st),rng);print(js['face']['ear'],js['face']['nose'],mn,sz)
CEN={'head':[0,1.6,.05],'neck':[0,1.49,.03],'chest':[0,1.27,.03],'belly':[0,1.05,.04],'back':[0,1.2,0],'pelvis':[0,.92,.02]}
for p in P:p['a'],p['w']=weights(p)
# keep the body outline neutral at the groin
_s=next(p for p in P if p['l']=='skin');_v=_s['v'].copy();_i=_s['i'];_e=np.vstack([_i[:,[0,1]],_i[:,[1,2]],_i[:,[2,0]]]);_e=np.unique(np.vstack([_e,_e[:,::-1]]),axis=0);_d=np.bincount(_e[:,0],minlength=len(_v))[:,None]
_m=(np.abs(_v[:,0])<.055)&(_v[:,1]>.70)&(_v[:,1]<.86)&(_v[:,2]>.03)
for _ in range(400):
    _l=np.zeros_like(_v);np.add.at(_l,_e[:,0],_v[_e[:,1]]);_v[_m]+=((_l/np.maximum(_d,1)-_v)*.6)[_m]
_s['v']=_v;_s['a'],_s['w']=weights(_s)
if __name__=='__main__':pack(P,'male',J,sc,R,t,CEN)
