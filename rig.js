// Turns tracked points into one matrix per body segment.
// Space used here: video pixels, x right, y up (0 at the top edge, negative going down), z towards the camera.
// Every matrix is 4x4 row-major and may be projective (the head uses the face tracker's real camera perspective).
export const NSEG = 46;
const PELVIS = 0, CHEST = 1, HEAD = 2, JAW = 3;
const side = i => 4 + i * 21;                       // i: 0 = the person's left, 1 = right
const UARM = 0, FARM = 1, PALM = 2, FINGER = 3, THIGH = 18, SHANK = 19, FOOT = 20;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1e-9; return [a[0] / l, a[1] / l, a[2] / l]; };
const mid = (a, b) => mul(add(a, b), .5);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const orth = (v, n) => { let r = sub(v, mul(n, dot(v, n))); if (len(r) < 1e-6) r = Math.abs(n[0]) < .9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]); return unit(r); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function mat4mul(a, b) {
  const o = new Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + a[r * 4 + 3] * b[12 + c];
  return o;
}
export function apply(m, p) {
  const w = m[12] * p[0] + m[13] * p[1] + m[14] * p[2] + m[15];
  return [(m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3]) / w, (m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7]) / w, (m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]) / w];
}
// columns of A (a0,a1,a2) scaled by s, times the transpose of orthonormal rest columns (b0,b1,b2)
function linear(A, s, B) {
  const L = new Array(9).fill(0);
  for (let k = 0; k < 3; k++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) L[r * 3 + c] += A[k][r] * s[k] * B[k][c];
  return L;
}
const lapply = (L, p) => [L[0] * p[0] + L[1] * p[1] + L[2] * p[2], L[3] * p[0] + L[4] * p[1] + L[5] * p[2], L[6] * p[0] + L[7] * p[1] + L[8] * p[2]];
function affine(L, restO, curO) {
  const t = sub(curO, lapply(L, restO));
  return [L[0], L[1], L[2], t[0], L[3], L[4], L[5], t[1], L[6], L[7], L[8], t[2], 0, 0, 0, 1];
}
function inv3cols(a, b, c) {                          // inverse of the matrix with columns a,b,c (row-major result)
  const r0 = cross(b, c), r1 = cross(c, a), r2 = cross(a, b), d = dot(a, r0) || 1e-12;
  return [r0[0] / d, r0[1] / d, r0[2] / d, r1[0] / d, r1[1] / d, r1[2] / d, r2[0] / d, r2[1] / d, r2[2] / d];
}
// frame along a limb: y = along, x = the "front" reference, z completes it
function limbFrame(a, b, front, up) {
  const d = sub(b, a), y = unit(d), k = dot(y, front);
  const x = orth(add(front, mul(up, 1.5 * k)), y);     // the front of a limb turns upwards as the limb swings forwards
  return { y, x, z: cross(x, y), len: len(d) };
}

export class Rig {
  constructor(A) {
    const J = A.joints, F = A.face;
    this.J = J; this.F = F;
    this.M = Array.from({ length: NSEG }, () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    this.R = Array.from({ length: NSEG }, () => [1, 0, 0, 0, 1, 0, 0, 0, 1]);   // for the surface normals
    this.vis = new Float32Array(NSEG); this.want = new Float32Array(NSEG);
    this.align = [];                                   // anatomy metres -> face tracker centimetres
    for (let r = 0; r < 3; r++) this.align.push(F.scale * F.R[r][0], F.scale * F.R[r][1], F.scale * F.R[r][2], F.t[r]);
    this.align.push(0, 0, 0, 1);
    // resting pose, expressed with the same formulas as the live pose
    const r = this.rest = { side: [] };
    r.S = mid(J.shoulderl, J.shoulderr); r.sw = len(sub(J.shoulderl, J.shoulderr));
    // the body tracker puts its hip points wider and a little higher than the centre of the hip joint
    const hw = J.hipw ? J.hipw / 2 : .098; r.H = mid(J.hipl, J.hipr); r.H = [0, r.H[1] + .03, r.S[2]]; r.hw = hw * 2;
    r.th = r.S[1] - r.H[1];
    ["l", "r"].forEach((s, i) => {
      const fr = [0, 0, 1], up = [0, 1, 0], o = {};
      o.ua = limbFrame(J["shoulder" + s], J["elbow" + s], fr, up);
      o.fa = limbFrame(J["elbow" + s], J["wrist" + s], o.ua.x, mul(o.ua.y, -1));
      o.th = limbFrame(J["hip" + s], J["knee" + s], fr, up);
      o.sh = limbFrame(J["knee" + s], J["ankle" + s], o.th.x, mul(o.th.y, -1));
      o.ft = this.footFrame(J["heel" + s], J["toe" + s], J["ankle" + s]);
      const H = J["hand" + s]; o.hand = H; o.e1 = sub(H[5], H[0]); o.e2 = sub(H[17], H[0]);
      o.e3 = mul(unit(cross(o.e1, o.e2)), Math.sqrt(len(o.e1) * len(o.e2)));
      o.inv = inv3cols(o.e1, o.e2, o.e3); o.size = len(o.e1) + len(o.e2);
      o.fing = FCH.map(([a, b]) => this.fingerFrame(H, a, b));
      r.side.push(o);
    });
    r.earMid = mid(F.ear[0], F.ear[1]);
    r.headX = unit(sub(F.ear[1], F.ear[0])); r.headZ = orth(sub(F.nose, r.earMid), r.headX); r.headY = cross(r.headZ, r.headX);
    r.headSize = len(sub(F.ear[1], F.ear[0])) * .5 + len(sub(F.nose, r.earMid)) * .5;
    this.head = null; this.pose = null; this.hands = [null, null]; this.tips = [];
  }
  footFrame(h, t, a) { const d = sub(t, h), y = unit(d); const x = orth(sub(a, mid(h, t)), y); return { y, x, z: cross(x, y), len: len(d) }; }
  fingerFrame(H, a, b) { const d = sub(H[b], H[a]), y = unit(d), x = orth(sub(H[17], H[5]), y); return { y, x, z: cross(x, y), len: len(d) }; }
  set(i, L, restO, curO, rot) { this.M[i] = affine(L, restO, curO); this.R[i] = rot; }

  /* in: { pose:[33]{p,v}|null, face:{matrix,lms,jaw}|null, hands:[left|null,right|null] each [21] points, vw, vh }  fit: {size,width,x,y} */
  update(inp, fit, dt) {
    const { vw, vh } = inp, want = this.want.fill(0), rest = this.rest, J = this.J;
    const P = inp.pose; let s = null, headZ = 0;
    const lv = i => clamp((P[i].v - .35) / .3, 0, 1);
    let trunkX, up, fwd;
    if (P) {
      const sl = P[11].p, sr = P[12].p, S = mid(sl, sr), swv = sub(sl, sr); let H = mid(P[23].p, P[24].p);
      const hipSeen = Math.min(1, (lv(23) + lv(24)) / 2);
      const x0 = unit(swv), sx = len(swv) / rest.sw;
      up = sub(S, H); let sy = len(up) / rest.th; up = unit(up);
      // hips out of the picture are a guess, so trust the shoulder width for the size of the trunk
      const syFit = clamp(sy, sx * .78, sx * 1.3); sy = syFit + (sx - syFit) * (1 - hipSeen);
      H = sub(S, mul(up, sy * rest.th));
      trunkX = orth(x0, up); fwd = cross(trunkX, up);
      s = Math.sqrt(sx * sy) * fit.size;
      const wf = fit.width, dy = mul(up, fit.y * s * .01), O = add(S, dy), OH = add(H, dy);
      const B0 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], C = [trunkX, up, fwd], rot = linear(C, [1, 1, 1], B0);
      this.set(CHEST, linear(C, [sx * wf, sy, s * wf], B0), rest.S, O, rot);
      // pelvis: its own left-right line, same upright
      const hx = sub(P[23].p, P[24].p), px = orth(mix(trunkX, unit(hx), hipSeen), up), pz = cross(px, up), CP = [px, up, pz];
      const psx = clamp(len(hx) / rest.hw, sx * .8, sx * 1.25), pw = sx + (psx - sx) * hipSeen;
      this.set(PELVIS, linear(CP, [pw * wf, sy, s * wf], B0), rest.H, OH, linear(CP, [1, 1, 1], B0));
      const trunkSeen = Math.max(lv(11), lv(12));
      want[CHEST] = trunkSeen; want[PELVIS] = trunkSeen * Math.max(.0, hipSeen > .15 || H[1] < -vh ? 1 : 0);
      if (want[PELVIS] === 0 && trunkSeen > .5) want[PELVIS] = .35;
      for (let i = 0; i < 2; i++) {
        const o = rest.side[i], b = side(i), k = i ? "r" : "l", q = n => P[n + i].p;
        const shoulder = apply(this.M[CHEST], J["shoulder" + k]), elbow = q(13);
        const hand = inp.hands[i], wrist = hand ? hand[0] : q(15);
        const ua = limbFrame(shoulder, elbow, fwd, up), fa = limbFrame(elbow, wrist, ua.x, mul(ua.y, -1));
        this.limb(b + UARM, o.ua, ua, J["shoulder" + k], shoulder, s * wf); this.limb(b + FARM, o.fa, fa, J["elbow" + k], elbow, s * wf);
        want[b + UARM] = Math.min(lv(11 + i), lv(13 + i)); want[b + FARM] = Math.min(lv(13 + i), hand ? 1 : lv(15 + i));
        if (!hand) {
          // hand from the body tracker only: wrist, index and little-finger knuckles, fingers held still
          const e1 = sub(q(19), wrist), e2 = sub(q(17), wrist), n = cross(e1, e2);
          let y = unit(add(unit(add(e1, e2)), mul(fa.y, 1.2))), x = orth(sub(e2, e1), y);
          if (len(n) < 1e-3) x = fa.z;
          const ry = unit(add(o.e1, o.e2)), rx = orth(sub(o.e2, o.e1), ry), R0 = [rx, ry, cross(rx, ry)], R1 = [x, y, cross(x, y)];
          const L = linear(R1, [s, s, s], R0), rot2 = linear(R1, [1, 1, 1], R0);
          for (let f = PALM; f < THIGH; f++) { this.set(b + f, L, o.hand[0], wrist, rot2); want[b + f] = want[b + FARM]; }
        }
        const hip = apply(this.M[PELVIS], J["hip" + k]), knee = q(25), ankle = q(27);
        const th = limbFrame(hip, knee, pz, up), sh = limbFrame(knee, ankle, th.x, mul(th.y, -1)), ft = this.footFrame(q(29), q(31), ankle);
        this.limb(b + THIGH, o.th, th, J["hip" + k], hip, s * wf); this.limb(b + SHANK, o.sh, sh, J["knee" + k], knee, s * wf);
        const R0 = [o.ft.x, o.ft.y, o.ft.z], R1 = [ft.x, ft.y, ft.z], fl = clamp(ft.len / o.ft.len, s * .75, s * 1.3);
        this.set(b + FOOT, linear(R1, [s, fl, s], R0), J["ankle" + k], ankle, linear(R1, [1, 1, 1], R0));
        want[b + THIGH] = lv(25 + i); want[b + SHANK] = Math.min(lv(25 + i), lv(27 + i)); want[b + FOOT] = Math.min(lv(27 + i), lv(31 + i));
      }
      headZ = mid(P[7].p, P[8].p)[2];
      if (!inp.face) {
        const el = P[7].p, er = P[8].p, em = mid(el, er), x = unit(sub(el, er)), z = orth(sub(P[0].p, em), x), y = cross(z, x);
        const own = (len(sub(el, er)) * .5 + len(sub(P[0].p, em)) * .5) / rest.headSize, hs = clamp(own * fit.size, s * .97, s * 1.2);
        const R0 = [rest.headX, rest.headY, rest.headZ], R1 = [x, y, z], L = linear(R1, [hs, hs, hs], R0), rot3 = linear(R1, [1, 1, 1], R0);
        this.set(HEAD, L, rest.earMid, em, rot3); this.set(JAW, L, rest.earMid, em, rot3);
        want[HEAD] = want[JAW] = Math.max(lv(0), lv(7), lv(8));
      }
    }
    if (inp.face) {
      const r = this.faceHead(inp.face, fit, vw, vh, headZ);
      want[HEAD] = want[JAW] = 1;
      if (!P) { this.M[CHEST] = this.M[PELVIS] = r; this.R[CHEST] = this.R[PELVIS] = this.R[HEAD]; }
    } else if (!P) this.faceScale = null;
    for (let i = 0; i < 2; i++) if (inp.hands[i]) this.hand(i, inp.hands[i], fit, want);
    const a = 1 - Math.exp(-dt / .12);
    for (let i = 0; i < NSEG; i++) this.vis[i] += (want[i] - this.vis[i]) * a;
    this.scale = s;
  }
  limb(i, o, c, ro, co, th) {
    const R0 = [o.x, o.y, o.z], R1 = [c.x, c.y, c.z];
    this.set(i, linear(R1, [th, c.len / o.len, th], R0), ro, co, linear(R1, [1, 1, 1], R0));
  }
  hand(i, H, fit, want) {
    const o = this.rest.side[i], b = side(i), J = this.J["hand" + (i ? "r" : "l")];
    const e1 = sub(H[5], H[0]), e2 = sub(H[17], H[0]), e3 = mul(unit(cross(e1, e2)), Math.sqrt(len(e1) * len(e2)));
    const I = o.inv, L = new Array(9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) L[r * 3 + c] = e1[r] * I[c] + e2[r] * I[3 + c] + e3[r] * I[6 + c];
    const hs = (len(e1) + len(e2)) / o.size, y = unit(add(e1, e2)), x = orth(sub(e2, e1), y);
    const ry = unit(add(o.e1, o.e2)), rx = orth(sub(o.e2, o.e1), ry), rot = linear([x, y, cross(x, y)], [1, 1, 1], [rx, ry, cross(rx, ry)]);
    this.set(b + PALM, L, J[0], H[0], rot); want[b + PALM] = 1;
    FCH.forEach(([a, c], k) => {
      const f = this.fingerFrame(H, a, c), r = o.fing[k];
      this.limb(b + FINGER + k, r, f, J[a], H[a], hs); want[b + FINGER + k] = 1;
    });
    if (!want[b + FARM] && !want[b + UARM]) {            // only a hand in view: let the wrist fade out naturally
      for (const q of [FARM, UARM]) { this.M[b + q] = this.M[b + PALM]; this.R[b + q] = rot; }
    }
  }
  faceHead(face, fit, vw, vh, zc) {
    const F = this.F, m = face.matrix, f = 1 / Math.tan(63 * Math.PI / 360), asp = vw / vh;
    // m: row-major face pose in centimetres, camera looking down -z
    let sx = 0, sy = 0, tx = 0, ty = 0; const A = [], B = [];
    for (const id in F.fit) {
      const p = apply(m, F.fit[id]), q = face.lms[id]; if (!q) continue;
      A.push([f / asp * p[0] / -p[2], f * p[1] / -p[2]]); B.push([q.x * 2 - 1, 1 - q.y * 2]);
    }
    const n = A.length; for (let i = 0; i < n; i++) { sx += A[i][0] / n; sy += A[i][1] / n; tx += B[i][0] / n; ty += B[i][1] / n; }
    let num = 0, den = 0;                               // pin the model to the face on screen (aspect corrected)
    for (let i = 0; i < n; i++) { const ax = (A[i][0] - sx) * asp, ay = A[i][1] - sy; num += ax * (B[i][0] - tx) * asp + ay * (B[i][1] - ty); den += ax * ax + ay * ay; }
    const k = clamp(den ? num / den : 1, .5, 2), ox = tx - k * sx, oy = ty - k * sy;
    const S = fit.size, wf = fit.width;
    const fitM = [S * wf, 0, 0, 0, 0, S, 0, fit.y * .5, 0, 0, S, 0, 0, 0, 0, 1];
    const MV = mat4mul(m, fitM), w0 = Math.max(5, -m[11]), pxcm = k * f * vh / 2 / w0, Bz = pxcm * w0 * w0, Cz = -pxcm * w0;
    // x = (ndc+1)/2*vw, y = (ndc-1)/2*vh, both divided by w = -z
    const V = [k * f / asp * vw / 2, 0, -(ox + 1) / 2 * vw, 0,
               0, k * f * vh / 2, -(oy - 1) / 2 * vh, 0,
               0, 0, -(Cz + zc), Bz,
               0, 0, -1, 0];
    const H = mat4mul(mat4mul(V, MV), this.align); this.M[HEAD] = H;
    const j = clamp(face.jaw, 0, 1) * .36, c = Math.cos(j), sn = Math.sin(j), jp = F.jawPivot;
    const JR = [1, 0, 0, 0, 0, c, -sn, jp[1] - c * jp[1] + sn * jp[2], 0, sn, c, jp[2] - sn * jp[1] - c * jp[2], 0, 0, 0, 1];
    this.M[JAW] = mat4mul(mat4mul(mat4mul(V, MV), JR), this.align);
    const N = [], ns = Math.hypot(m[0], m[4], m[8]) || 1;
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) N.push((m[r * 4] * F.R[0][q] + m[r * 4 + 1] * F.R[1][q] + m[r * 4 + 2] * F.R[2][q]) / ns);
    this.R[HEAD] = this.R[JAW] = N;
    return H;
  }
  /* place the resting model by hand: centre of the chosen part at (x,y), px per metre, angles in radians */
  place(centre, x, y, scale, yaw, roll, hide = [], pitch = 0) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const Y = [cy, 0, sy, 0, 1, 0, -sy, 0, cy], X = [1, 0, 0, 0, cp, -sp, 0, sp, cp], Z = [cr, -sr, 0, sr, cr, 0, 0, 0, 1];
    const m3 = (a, b) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]); return o; };
    const R = m3(Z, m3(X, Y)), M = affine(R.map(v => v * scale), centre, [x, y, 0]);
    for (let i = 0; i < NSEG; i++) { this.M[i] = M; this.R[i] = R; const k = (i - 4) % 21; this.vis[i] = hide.includes(i < 4 ? "trunk" : k < THIGH ? "arm" : "leg") ? 0 : 1; }
  }
  /* a structure's anchor point on the picture, in video pixels, and how visible it is */
  point(st) {
    const a = apply(this.M[st[5]], st[4]), w = st[7]; if (w > .99) return [a, this.vis[st[5]]];
    return [mix(apply(this.M[st[6]], st[4]), a, w), this.vis[st[5]] * w + this.vis[st[6]] * (1 - w)];
  }
}
// finger segments as [from, to] tracker points: thumb first
const FCH = [[1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20]];
