import fs from 'fs';import {MeshoptDecoder as D,MeshoptSimplifier as Z} from 'meshoptimizer';
await D.ready;await Z.ready;
const R='/home/claude/ref/sv/package/releases/1.2.0/';
const m=JSON.parse(fs.readFileSync(R+'manifest.json')),en=JSON.parse(fs.readFileSync(R+'names/en.json')).entries;
const by=Object.fromEntries(m.structures.map(s=>[s.id,s]));
const anc=s=>{const r=[];let p=s;while(p){r.push(p.id.replace(/^[^.]*\./,''));p=by[p.parent]}return r};
function classify(s){
  const a=anc(s),id=a[0],has=re=>a.some(x=>re.test(x));
  if(s.system==='skeletal')return has(/ossicles|incus|malleus|stapes|cells_of|sinus_of|nasal_cartilages|corniculate|arytenoid/)?null:'bones';
  if(s.system==='lymphoid')return id==='spleen'?'organs':null;
  if(s.system==='visceral'){
    if(/^prostate$|^seminal_gland_[lr]$/.test(id))return 'organs';
    if(has(/genital|penis|segment_of_liver|mucosa|omentum|taeni|mesocolon|appendix$|peritone|pleura|parathyroid|pineal|hypophysis|pharynx|gingiva|palate|duct|urethra|papillae|pyramids|columns|hilum|capsule|calices|epiglottis/)&&id!=='vermiform_appendix')return null;
    return 'organs';}
  if(s.system==='cardiovascular'){
    if(has(/penis|scrot|testic|valv|cusp|leaflet|chord|papillary|sinus_of_epididymis|crest|septum/))return null;
    if(/^(left|right)_(atrium|ventricle)$/.test(id))return 'organs';
    return 'vessels';}
  if(s.system==='muscular')return has(/fascia|bursa|sheath|perine|levator_ani|coccygeus|pelvic|laryngeal|pharyng|soft_palate|retinacul|septum|tendinous_ring|tarsus|bulbo|ischiocav|aponeurosis_[lr]$|platysma|cremaster/)&&!has(/tensor_fasciae/)?null:'muscles';
  if(s.system==='nervous'){
    if(has(/^eyeball/))return /sclera|cornea|iris|lens/.test(id)?'eyes':null;
    if(has(/meninges|dura|pia|^ear$|visual_struct|grey_matter|white_matter|ventricle|sulci|fibres|penis|scrot/))return null;
    if(has(/^brain$/)){return has(/lobe|insula|cerebell|midbrain|pons|medulla|brainstem/)&&!has(/oculomotor|central_mes|tegment|tectum|nucle|commiss|striat|forebrain/)?'brain':null}
    if(has(/^central_nervous/)&&!has(/^spinal_cord$/))return null;
    if(has(/^spinal_cord$/)&&id!=='spinal_cord'&&!/funicul/.test(id))return null;
    return 'nerves';}
  if(s.system==='regions')return has(/hairs|eyelash|eyebrow|nail|perionyx/)?null:'skin';
  return null;}
const SRC={bones:'standard',brain:'standard',organs:'standard',eyes:'standard',muscles:'economy',vessels:'economy',nerves:'economy',skin:'economy'};
const TARGET={bones:105000,brain:36000,organs:46000,eyes:3000,muscles:80000,vessels:52000,nerves:26000,skin:26000};
const meshOwner={};for(const s of m.structures)for(const i of s.meshes||[]){const l=classify(s);if(l)(meshOwner[i]={s,l})}
const cache={};
function load(chunk,q){const k=chunk.id+q;if(cache[k])return cache[k];
  const b=fs.readFileSync(R+chunk.files[q].path),n=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+n)),bin=b.subarray(20+n+8);
  const view=i=>{const v=j.bufferViews[i],e=v.extensions?.EXT_meshopt_compression;if(!e)return new Uint8Array(bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength));
    const t=new Uint8Array(e.count*e.byteStride);D.decodeGltfBuffer(t,e.count,e.byteStride,bin.subarray(e.byteOffset||0,(e.byteOffset||0)+e.byteLength),e.mode,e.filter);return t};
  const p=j.meshes[0].primitives[0],nd=j.nodes.find(x=>x.mesh===0);
  const A=i=>{const a=j.accessors[i],v=view(a.bufferView),st=j.bufferViews[a.bufferView].byteStride,dv=new DataView(v.buffer);return{a,dv,st:st||0}};
  const P=A(p.attributes.POSITION),I=A(p.attributes._ID),X=A(p.indices),N=P.a.count;
  const pos=new Float32Array(N*3),id=new Uint32Array(N),s=nd.scale||[1,1,1],t=nd.translation||[0,0,0];
  if(nd.rotation||nd.matrix)throw 'rot';
  for(let i=0;i<N;i++){for(let c=0;c<3;c++)pos[i*3+c]=(P.a.componentType===5122?P.dv.getInt16(i*P.st+c*2,true)/32767:P.dv.getFloat32(i*P.st+c*4,true))*s[c]+t[c];id[i]=I.dv.getUint16(i*(I.st||4),true)}
  const idx=new Uint32Array(X.a.count),is=X.a.componentType===5123?2:4;for(let i=0;i<idx.length;i++)idx[i]=is===2?X.dv.getUint16(i*2,true):X.dv.getUint32(i*4,true);
  let mx=0;for(const v of id)mx=Math.max(mx,v);
  return cache[k]={pos,id,idx,local:mx<chunk.meshCount};}
const items={};
for(const c of m.chunks){
  const need=[];for(let i=c.meshStart;i<c.meshStart+c.meshCount;i++)if(meshOwner[i])need.push(i);
  if(!need.length)continue;
  for(const q of new Set(need.map(i=>SRC[meshOwner[i].l]))){
    const g=load(c,q),tri={};
    for(let t=0;t<g.idx.length;t+=3){const mi=g.id[g.idx[t]]+(g.local?c.meshStart:0);(tri[mi]??=[]).push(g.idx[t],g.idx[t+1],g.idx[t+2])}
    for(const i of need){const o=meshOwner[i];if(SRC[o.l]!==q||!tri[i])continue;
      const key=o.l==='skin'?'skin':o.s.id,it=items[key]??={l:o.l,s:o.s,pos:[],idx:[],lab:[],map:new Map()};
      for(const v of tri[i]){const x=g.pos[v*3],y=g.pos[v*3+1],z=g.pos[v*3+2],h=Math.round(x*2e4)+','+Math.round(y*2e4)+','+Math.round(z*2e4);
        let w=it.map.get(h);if(w===undefined){w=it.pos.length/3;it.map.set(h,w);it.pos.push(x,y,z);it.lab.push(/brachi|arm|elbow|wrist|hand|palm|deltoid_region|cubital|carpal|radial_fov|bicipital/.test(o.s.id)?1:0)}it.idx.push(w)}}}
  for(const k in cache)delete cache[k];}
const L={};for(const k in items){const it=items[k];const o=[];for(let t=0;t<it.idx.length;t+=3){const[a,b,c]=it.idx.slice(t,t+3);if(a!==b&&b!==c&&a!==c)o.push(a,b,c)}
  it.idx=new Uint32Array(o);it.pos=new Float32Array(it.pos);(L[it.l]??=[]).push(it)}
const out=[],bufs=[];let off=0;
for(const l in L){const list=L[l],src=list.reduce((a,i)=>a+i.idx.length/3,0);let lo=0,hi=.02,best;
  for(let k=0;k<14;k++){const e=(k?(lo+hi)/2:.00002);let n=0;const r=list.map(i=>{const[x]=Z.simplify(i.idx,i.pos,3,0,e,['ErrorAbsolute']);n+=x.length/3;return x});
    if(n<=TARGET[l]){best={r,n,e};hi=e;if(!k)break}else lo=e}
  console.log(l,list.length,'structures',src,'->',best.n,'err mm',(best.e*1000).toFixed(2));
  list.forEach((it,i)=>{let x=best.r[i];if(x.length<24)x=it.idx.length<600?it.idx:Z.simplify(it.idx,it.pos,3,120,1,['ErrorAbsolute'])[0];
    const mp=new Map(),p=[],lb=[];const ix=new Uint32Array(x.length);x.forEach((v,j)=>{let w=mp.get(v);if(w===undefined){w=mp.size;mp.set(v,w);p.push(it.pos[v*3],it.pos[v*3+1],it.pos[v*3+2]);lb.push(it.lab[v])}ix[j]=w});
    const pb=Buffer.from(new Float32Array(p).buffer),ib=Buffer.from(ix.buffer);
    out.push({id:l==='skin'?'skin':it.s.id.replace(/^[^.]*\./,''),name:en[it.s.id]?.name,side:it.s.side||'',l,anc:anc(it.s).slice(1),nv:p.length/3,ni:ix.length,off,lab:l==='skin'?lb.join(''):undefined});bufs.push(pb,ib);off+=pb.length+ib.length})}
fs.writeFileSync('parts.json',JSON.stringify(out));fs.writeFileSync('parts.bin',Buffer.concat(bufs));
for(const l in L)console.log(l,out.filter(o=>o.l===l).slice(0,400).map(o=>o.id).join(' ').slice(0,l==='organs'||l==='brain'||l==='eyes'?2500:500));
