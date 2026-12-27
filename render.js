// WebGL2 renderer: the camera picture, a dark body shape, and the glowing (or solid) anatomy on top.
import { NSEG } from "./rig.js";
const VS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
layout(location=0) in vec3 aP; layout(location=1) in uint aS; layout(location=2) in uvec2 aG; layout(location=3) in float aW; layout(location=4) in vec3 aN;
uniform sampler2D uSeg, uStruct; uniform vec3 uMin; uniform float uSize; uniform vec4 uView; uniform float uZ; uniform vec4 uRegion; uniform float uSide;
out vec3 vN; out float vVis; flat out vec4 vCol; flat out uint vS;
void seg(int g, vec3 p, out vec3 q, out vec3 n, out float v){
  vec4 h=vec4(p,1.); vec4 r0=texelFetch(uSeg,ivec2(0,g),0),r1=texelFetch(uSeg,ivec2(1,g),0),r2=texelFetch(uSeg,ivec2(2,g),0),r3=texelFetch(uSeg,ivec2(3,g),0);
  q=vec3(dot(r0,h),dot(r1,h),dot(r2,h))/dot(r3,h);
  vec4 n0=texelFetch(uSeg,ivec2(4,g),0),n1=texelFetch(uSeg,ivec2(5,g),0),n2=texelFetch(uSeg,ivec2(6,g),0);
  n=vec3(dot(n0.xyz,aN),dot(n1.xyz,aN),dot(n2.xyz,aN)); v=n0.w; }
void main(){
  vec3 p=uMin+aP*uSize, q,n; float v; seg(int(aG.x),p,q,n,v);
  if(aW<.995){ vec3 q2,n2; float v2; seg(int(aG.y),p,q2,n2,v2); q=mix(q2,q,aW); n=mix(n2,n,aW); v=mix(v2,v,aW); }
  vN=n; vVis=v*(1.-smoothstep(uRegion.w*.72,uRegion.w,distance(p,uRegion.xyz)))*(uSide==0.?1.:smoothstep(-.012,.004,p.x*uSide));
  vS=aS; vCol=texelFetch(uStruct,ivec2(int(aS),0),0);
  gl_Position=vec4((q.x+uView.x)*uView.z,(q.y+uView.y)*uView.w,clamp(-q.z*uZ,-.98,.98),1.);
}`;
const FS = `#version 300 es
precision highp float; precision highp int;
in vec3 vN; in float vVis; flat in vec4 vCol; flat in uint vS; out vec4 o;
uniform int uMode; uniform vec4 uTint; uniform float uGain, uAlpha, uRim, uBase; uniform vec4 uReveal; uniform float uSoft; uniform int uSel; uniform int uKind;
float reveal(){ if(uKind==0) return 1.;
  if(uKind==1) return 1.-smoothstep(uReveal.z*(1.-uSoft),uReveal.z,distance(gl_FragCoord.xy,uReveal.xy));
  return smoothstep(-uSoft*60.-1.,uSoft*60.+1.,uReveal.x-gl_FragCoord.x); }
void main(){
  float k=reveal()*clamp(vVis,0.,1.); if(k<.004) discard;
  if(uMode==3){ if(k<.4) discard; uint i=vS+1u; o=vec4(float(i&255u)/255.,float(i>>8)/255.,0.,1.); return; }
  if(uMode==2){ o=vec4(uTint.rgb,1.)*(uAlpha*k); return; }
  vec3 n=normalize(vN); float ndv=abs(n.z); bool sel=int(vS)==uSel; float dim=uSel>=0&&!sel?.3:1.;
  vec3 c=mix(vCol.rgb,uTint.rgb,uTint.a);
  if(uMode==0){ float rim=pow(1.-ndv,uRim); float a=(uBase+.95*rim)*uGain*vCol.a;
    if(sel){ c=vec3(1.,.82,.25); a=(.42+.8*rim)*.9; }
    o=vec4(c*clamp(a,0.,1.)*k*dim,0.); return; }
  if(n.z<0.) n=-n;
  float d=max(dot(n,normalize(vec3(-.35,.55,.76))),0.), rim=pow(1.-ndv,2.5);
  if(sel) c=vec3(1.,.78,.2);
  vec3 col=c*(.3+.78*d)*uGain+vec3(.16)*rim; float a=k*uAlpha; o=vec4(col*a*mix(.55,1.,step(.9,dim)),a);
}`;
const VV = `#version 300 es
out vec2 u; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); u=p; gl_Position=vec4(p,0.,1.); }`;
const FV = `#version 300 es
precision highp float; in vec2 u; out vec4 o; uniform sampler2D uTex; uniform vec4 uMap; uniform float uFilm;
void main(){ vec2 t=u*uMap.xy+.5; vec3 c=texture(uTex,vec2(t.x,1.-t.y)).rgb; float g=dot(c,vec3(.3,.59,.11)); o=vec4(mix(c,vec3(g*.5)*vec3(.82,.95,1.1),uFilm),1.); }`;

export class Renderer {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext("webgl2", { alpha: false, antialias: true, stencil: true, depth: true, powerPreference: "high-performance", preserveDrawingBuffer: false });
    if (!gl) throw new Error("this phone's browser has no WebGL 2");
    this.c = canvas;
    this.p = this.program(VS, FS); this.pv = this.program(VV, FV);
    this.empty = gl.createVertexArray();
    const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; };
    this.segTex = tex(); this.seg = new Float32Array(NSEG * 28); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 7, NSEG, 0, gl.RGBA, gl.FLOAT, null);
    this.stTex = tex();
    this.vidTex = tex(); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([8, 11, 16, 255]));
    this.vw = 1280; this.vh = 720; this.mirror = false; this.resize();
  }
  /* swap in a body (male or female) */
  setBody(A, bin) {
    const gl = this.gl; this.A = A;
    const vao = this.vao = this.vao || gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vb ||= gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bin, 0, A.nv * 16), gl.STATIC_DRAW);
    for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 16, 0); gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_SHORT, 16, 6);
    gl.vertexAttribIPointer(2, 2, gl.UNSIGNED_BYTE, 16, 8); gl.vertexAttribPointer(3, 1, gl.UNSIGNED_BYTE, true, 16, 10); gl.vertexAttribPointer(4, 3, gl.BYTE, true, 16, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.eb ||= gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(bin, A.nv * 16), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const n = A.structures.length, col = new Uint8Array(n * 4);
    A.structures.forEach((s, i) => { const v = parseInt(s[3].slice(1), 16), l = A.layers[s[2]], hd = s[5] === 2 || s[5] === 3;
      // the skull has many surfaces behind each other, so each one glows less
      const glow = l === "bones" ? (/sphenoid|ethmoid|occipital|temporal|palatine|vomer|concha/i.test(s[0]) ? .26 : hd ? .42 : /vertebra|sacrum/i.test(s[0]) ? .7 : 1) : l === "vessels" && /lung|pulmon|segment|lobar/i.test(s[0]) ? .3 : l === "vessels" && hd ? .5 : l === "muscles" && hd ? .6 : 1;
      col.set([v >> 16, v >> 8 & 255, v & 255, Math.round(glow * 255)], i * 4); });
    gl.bindTexture(gl.TEXTURE_2D, this.stTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, col);
  }
  program(v, f) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }
  resize() {
    const w = this.c.clientWidth || innerWidth, h = this.c.clientHeight || innerHeight; let d = Math.min(devicePixelRatio || 1, 2.5);
    d = Math.min(d, Math.sqrt(1.9e6 / (w * h))); this.W = w; this.H = h; this.dpr = d;
    const cw = Math.round(w * d), ch = Math.round(h * d); if (this.c.width !== cw || this.c.height !== ch) { this.c.width = cw; this.c.height = ch; }
  }
  upload(video, w, h) { const gl = this.gl; this.vw = w; this.vh = h; gl.bindTexture(gl.TEXTURE_2D, this.vidTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video); }
  get k() { return Math.max(this.W / this.vw, this.H / this.vh); }
  toScreen(p) { const k = this.k, x = (p[0] - this.vw / 2) * k * (this.mirror ? -1 : 1) + this.W / 2; return [x, (-p[1] - this.vh / 2) * k + this.H / 2]; }
  toVideo(x, y) { const k = this.k; return [(x - this.W / 2) / k * (this.mirror ? -1 : 1) + this.vw / 2, -((y - this.H / 2) / k + this.vh / 2)]; }
  segs(rig) {
    const d = this.seg; for (let i = 0; i < NSEG; i++) { d.set(rig.M[i], i * 28); const R = rig.R[i], o = i * 28 + 16; for (let r = 0; r < 3; r++) { d[o + r * 4] = R[r * 3]; d[o + r * 4 + 1] = R[r * 3 + 1]; d[o + r * 4 + 2] = R[r * 3 + 2]; d[o + r * 4 + 3] = rig.vis[i]; } }
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.segTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 7, NSEG, gl.RGBA, gl.FLOAT, d);
  }
  layer(l) { const r = this.A.ranges[l]; this.gl.drawElements(this.gl.TRIANGLES, r[1], this.gl.UNSIGNED_INT, r[0] * 4); }
  setup(S, region, reveal, scale) {
    const gl = this.gl, u = this.p.u, k = this.k; gl.useProgram(this.p.p); gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.stTex); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.segTex);
    gl.uniform1i(u.uSeg, 0); gl.uniform1i(u.uStruct, 1); gl.uniform3fv(u.uMin, this.A.min); gl.uniform1f(u.uSize, this.A.size);
    gl.uniform4f(u.uView, -this.vw / 2, this.vh / 2, 2 * k / this.W * (this.mirror ? -1 : 1), 2 * k / this.H); gl.uniform1f(u.uZ, 1 / Math.max(this.vw, this.vh, (scale || 0) * 1.2));
    gl.uniform4f(u.uRegion, ...(region ? region.slice(0, 4) : [0, 0, 0, 99])); gl.uniform1f(u.uSide, region ? region[4] : 0); gl.uniform1i(u.uSel, S.sel); gl.uniform1i(u.uKind, reveal.kind); gl.uniform1f(u.uSoft, reveal.soft);
    gl.uniform4f(u.uReveal, reveal.x * this.dpr, (this.H - reveal.y) * this.dpr, reveal.r * this.dpr, 0);
  }
  visible(S) { return ["bones", "organs", "vessels", "nerves", "muscles", "brain"].filter(l => S[l]); }
  draw(S, rig, region, reveal) {
    const gl = this.gl, film = S.look === "film", solid = S.look === "solid";
    gl.viewport(0, 0, this.c.width, this.c.height); gl.clearColor(.03, .04, .06, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
    gl.useProgram(this.pv.p); gl.bindVertexArray(this.empty); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.vidTex);
    const k = this.k; gl.uniform4f(this.pv.u.uMap, this.W / (2 * k * this.vw) * (this.mirror ? -1 : 1), this.H / (2 * k * this.vh), 0, 0); gl.uniform1f(this.pv.u.uFilm, film ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.segs(rig); this.setup(S, region, reveal, rig.scale); const u = this.p.u, L = this.visible(S);
    const tint = (r, g, b, a) => gl.uniform4f(u.uTint, r, g, b, a);
    gl.enable(gl.BLEND);
    // the dark shape that hides the skin, drawn once per pixel
    gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1i(u.uMode, 2); gl.uniform1f(u.uAlpha, S.strength); tint(.015, .028, .05, 1); this.layer("skin"); gl.disable(gl.STENCIL_TEST);
    if (S.outline) { gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1i(u.uMode, 0); gl.uniform1f(u.uGain, .55 * S.bright); film ? tint(.5, .56, .62, 1) : tint(.2, .45, 1, 1); gl.uniform1f(u.uRim, 4.5); gl.uniform1f(u.uBase, .02); this.layer("skin"); }
    if (solid) {
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1i(u.uMode, 1); gl.uniform1f(u.uGain, .55 + .45 * S.bright); tint(0, 0, 0, 0);
      gl.uniform1f(u.uAlpha, .35 + .65 * S.strength); for (const l of L) this.layer(l); if (L.length) this.layer("eyes"); gl.disable(gl.DEPTH_TEST);
    } else {
      gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1i(u.uMode, 0); gl.uniform1f(u.uRim, 2.1); const inner = S.organs || S.vessels || S.nerves || S.muscles;
      const share = 1 / (.45 + .55 * Math.max(1, L.length)), G = { bones: 1.05, organs: .6, vessels: 1.1, nerves: 1.6, muscles: .42, brain: .17 };
      // far away, many edges fall on the same pixel, so each one gets less light
      const far = Math.min(1, Math.max(.4, Math.pow((rig.scale || 2000) * k * this.dpr / 1500, .6)));
      for (const l of L) { gl.uniform1f(u.uBase, { organs: .2, muscles: .1, vessels: .25, nerves: .4 }[l] || .04); gl.uniform1f(u.uGain, G[l] * share * far * S.bright * (l === "bones" ? inner ? .6 : 1.15 : 1)); film ? (l === "bones" ? tint(.93, .97, 1, 1) : tint(.62, .68, .74, .8)) : l === "bones" ? tint(.75, .89, 1, .85) : tint(1, 1, 1, .06); this.layer(l); }
      if (L.length) { gl.uniform1f(u.uGain, .6 * share * far * S.bright); film ? tint(.7, .75, .8, 1) : tint(1, .95, .66, .8); this.layer("eyes"); }
    }
    gl.disable(gl.BLEND);
  }
  /* which structure is under a tap (screen pixels) */
  pick(S, rig, region, reveal, x, y) {
    const gl = this.gl, q = .5, w = Math.max(1, Math.round(this.W * q)), h = Math.max(1, Math.round(this.H * q));
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
    this.setup(S, region, { ...reveal, kind: 0 }, rig.scale); gl.uniform1i(this.p.u.uMode, 3); for (const l of this.visible(S)) this.layer(l); this.layer("eyes");
    const r = 7, n = r * 2 + 1, px = new Uint8Array(n * n * 4), cx = Math.round(x * q), cy = Math.round((this.H - y) * q);
    gl.readPixels(cx - r, cy - r, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST);
    gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb); gl.deleteTexture(t);
    let best = -1, bd = 1e9; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 4, id = px[o] + px[o + 1] * 256; if (id) { const d = (i - r) ** 2 + (j - r) ** 2; if (d < bd) { bd = d; best = id - 1; } } }
    return best;
  }
}
