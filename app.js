import { Rig, apply } from "./rig.js";
import { Renderer } from "./render.js";
const VERSION = "1.1.1", REPO = "m9r1u5/Xray-";
const $ = id => document.getElementById(id), native = !!window.Capacitor?.isNativePlatform?.();
const Q = new URLSearchParams(location.search), TEST = Q.get("test");     // ?test=picture.jpg runs on a still picture instead of the camera

/* ---------- settings ---------- */
const DEF = { sex: "male", bones: true, organs: false, vessels: false, nerves: false, muscles: false, brain: true, outline: true, labels: true,
  look: "glow", view: "whole", lens: .28, strength: .86, bright: 1, size: 1, width: 1, y: 0, agree: false };
const S = { ...DEF, sel: -1 };
try { const o = JSON.parse(localStorage.getItem("xray") || "{}"); for (const k in DEF) if (typeof o[k] === typeof DEF[k]) S[k] = o[k]; } catch {}
const save = () => { try { const o = {}; for (const k in DEF) o[k] = S[k]; localStorage.setItem("xray", JSON.stringify(o)); } catch {} dirty = true; };
let dirty = true, A, R, rig, face, handT, poseT, facing = "environment", stream = null, frozen = false, manual = null, running = false;
const video = $("video"), LAYERS = [["bones", "Bones", "#bfe3ff"], ["organs", "Organs", "#e98a7a"], ["vessels", "Blood vessels", "#e5463c"], ["nerves", "Nerves", "#ffd84a"], ["muscles", "Muscles", "#c9544a"], ["brain", "Brain", "#ff9fc0"]];

/* ---------- controls ---------- */
for (const [k, n, c] of LAYERS) { const b = document.createElement("button"); b.innerHTML = `<i style="background:${c}"></i>${n}`; b.dataset.k = k; b.onclick = () => { S[k] = !S[k]; if (S.sel >= 0 && A.layers[A.structures[S.sel][2]] === k) select(-1); save(); sync(); }; $("layerChips").append(b); }
for (const k of ["labels", "outline"]) $(k).onchange = e => { S[k] = e.target.checked; save(); };
for (const k of ["lens", "strength", "bright", "size", "width", "y"]) $(k).oninput = e => { S[k] = +e.target.value; save(); };
for (const g of document.querySelectorAll(".sex")) for (const b of g.children) b.onclick = () => setSex(b.dataset.v);
for (const k of ["look", "view"]) for (const b of $(k).children) b.onclick = () => { S[k] = b.dataset.v; save(); sync(); };
$("fitReset").onclick = () => { S.size = S.width = 1; S.y = 0; save(); sync(); };
function sync() {
  for (const b of $("layerChips").children) { b.classList.toggle("on", S[b.dataset.k]); b.setAttribute("aria-pressed", S[b.dataset.k]); }
  for (const k of ["labels", "outline"]) $(k).checked = S[k];
  for (const k of ["lens", "strength", "bright", "size", "width", "y"]) $(k).value = S[k];
  for (const k of ["look", "view"]) for (const b of $(k).children) b.classList.toggle("on", b.dataset.v === S[k]);
  for (const b of document.querySelectorAll(".sex button")) { b.classList.toggle("on", b.dataset.v === S.sex); b.setAttribute("aria-pressed", b.dataset.v === S.sex); }
  $("lensRow").hidden = S.view !== "lens";
  $("flipText").textContent = facing === "user" ? "Camera" : "Mirror"; $("freezeText").textContent = frozen ? "Go live" : "Freeze"; $("freeze").classList.toggle("on", frozen);
  if (manual) { for (const b of $("partChips").children) b.classList.toggle("on", b.dataset.k === manual.part); for (const b of $("sideSeg").children) b.classList.toggle("on", b.dataset.v === manual.side); $("sideSeg").hidden = !PARTS[manual.part][2]; $("partName").textContent = PARTS[manual.part][0]; }
  else { for (const b of $("partChips").children) b.classList.remove("on"); $("sideSeg").hidden = true; }
  $("turnBar").hidden = !manual || openSheet; $("autoBtn").hidden = !manual; dirty = true;
}
let openSheet = null;
function sheet(name) { openSheet = name; for (const s of document.querySelectorAll(".sheet")) s.hidden = s.id !== "sheet-" + name; $("bar").hidden = !!name; sync(); }
for (const b of document.querySelectorAll("[data-sheet]")) b.onclick = () => { if (b.dataset.sheet === "close" && !manual) startManual("knee"); sheet(b.dataset.sheet); };
for (const b of document.querySelectorAll(".done")) b.onclick = () => sheet(null);
$("menuBtn").onclick = () => sheet("menu"); $("ver").textContent = VERSION;
let said = ""; function status(t) { if (t !== said) { said = t; $("status").textContent = t; } }

/* ---------- start ---------- */
$("agree").checked = S.agree; const gate = () => { $("goCam").disabled = $("goMir").disabled = !S.agree; }; gate();
$("agree").onchange = e => { S.agree = e.target.checked; save(); gate(); };
$("goCam").onclick = () => start("environment"); $("goMir").onclick = () => start("user");
async function start(f) {
  facing = f; $("goCam").disabled = $("goMir").disabled = true; let part = "camera";
  try {
    $("introMsg").textContent = "Allow the camera when asked."; if (!TEST) await openCamera();
    part = "anatomy"; $("load").hidden = false; $("introMsg").textContent = "Getting the anatomy ready…"; await load();
    $("intro").hidden = true; $("top").hidden = $("bar").hidden = false; sync(); keepAwake(); if (!running) { running = true; requestAnimationFrame(loop); }
  } catch (e) {
    console.error(e); stopCamera(); gate(); $("load").hidden = true;
    $("introMsg").textContent = part === "camera" ? camError(e) : navigator.onLine === false ? "The first start needs internet to fetch the anatomy. After that it works offline." : "Could not start the X-ray: " + (e.message || e);
  }
}
const camError = e => e.name === "NotAllowedError" ? "The camera is blocked. Allow the camera for this app in your phone's settings, then try again."
  : e.name === "NotFoundError" || e.name === "OverconstrainedError" ? "No camera was found on this device." : e.name === "NotReadableError" ? "Another app is using the camera. Close it and try again." : "The camera did not start: " + (e.message || e);
function stopCamera() { if (stream) for (const t of stream.getTracks()) t.stop(); stream = null; }
async function openCamera() {
  stopCamera(); if (!navigator.mediaDevices?.getUserMedia) throw new Error("this browser gives no camera access. Open the app over https in Chrome or Safari.");
  stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
  video.srcObject = stream; await video.play();
}
async function grab(url, onp) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + " is missing"); if (!r.body) { const b = await r.arrayBuffer(); onp(b.byteLength); return b; }
  const rd = r.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onp(value.length); }
  const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o.buffer;
}
let loaded = null, testImg;
/* ---------- male or female body ---------- */
const bodies = {};
function getBody(k, prog = () => {}) { return bodies[k] ||= Promise.all([fetch(k + ".json").then(r => { if (!r.ok) throw new Error(k + ".json is missing"); return r.json(); }), grab(k + ".bin", prog)]).catch(e => { delete bodies[k]; throw e; }); }
async function useBody() { const k = S.sex, [a, b] = await getBody(k); if (k !== S.sex) return; if (S.sel >= 0) select(-1); A = a; R.setBody(a, b); const old = rig; rig = new Rig(a); if (old) { rig.vis.set(old.vis); if (!manual && C) rig.update({ pose: C.pose, face: C.face, hands: C.hands, vw: R.vw, vh: R.vh }, S, 1); } buildLabels(); dirty = true; }
async function setSex(k) {
  if (k === S.sex) return; const was = S.sex; S.sex = k; save(); sync(); if (!R) return;
  try { await useBody(); } catch { S.sex = was; save(); sync(); status("The " + k + " body could not load. Connect to the internet once, then try again."); }
}
function load() { return loaded ||= (async () => {
  let got = 0; const prog = n => { got += n; $("loadBar").style.width = Math.min(100, got / 28.8e6 * 100) + "%"; };
  const [, fm, hm, pm, vis] = await Promise.all([getBody(S.sex, prog), grab("models/face_landmarker.task", prog), grab("models/hand_landmarker.task", prog), grab("models/pose_landmarker_full.task", prog), import("./vendor/vision_bundle.mjs")]);
  R = new Renderer($("gl")); buildParts(); await useBody();
  $("introMsg").textContent = "Starting body tracking…";
  const files = { wasmLoaderPath: new URL("vendor/wasm/vision_wasm_internal.js", location.href).href, wasmBinaryPath: new URL("vendor/wasm/vision_wasm_internal.wasm", location.href).href };
  const mk = async (T, buf, o) => { const go = d => T.createFromOptions(files, { baseOptions: { modelAssetBuffer: new Uint8Array(buf.slice(0)), delegate: d }, runningMode: "VIDEO", ...o }); if (Q.has("cpu")) return go("CPU"); try { return await go("GPU"); } catch { return go("CPU"); } };
  poseT = await mk(vis.PoseLandmarker, pm, { numPoses: 1 });
  face = await mk(vis.FaceLandmarker, fm, { numFaces: 1, outputFacialTransformationMatrixes: true, outputFaceBlendshapes: true });
  handT = await mk(vis.HandLandmarker, hm, { numHands: 2 });
  if (TEST) { testImg = new Image(); testImg.src = TEST; await testImg.decode(); }
})().catch(e => { loaded = null; throw e; }); }
$("flip").onclick = async () => {
  const was = facing; facing = facing === "user" ? "environment" : "user"; frozen = false; reset(); status(facing === "user" ? "Opening the mirror…" : "Opening the camera…"); sync();
  if (TEST) return; $("flip").disabled = true;
  try { await openCamera(); } catch (e) { facing = was; status(camError(e)); try { await openCamera(); } catch {} } $("flip").disabled = false; sync();
};
$("freeze").onclick = () => { frozen = !frozen; if (frozen) status("Frozen. Tap any part to see its name."); sync(); };
document.addEventListener("visibilitychange", async () => { if (document.hidden || !running || TEST) return; keepAwake(); if (!frozen && (!stream || stream.getTracks()[0].readyState !== "live")) try { await openCamera(); } catch (e) { status(camError(e)); } else video.play().catch(() => {}); });
async function keepAwake() { try { await navigator.wakeLock?.request("screen"); } catch {} }
addEventListener("resize", () => { R?.resize(); dirty = true; });

/* ---------- tracking ---------- */
let T = { pose: null, face: null, hands: [null, null] }, C = { pose: null, face: null, hands: [null, null] }, last = -1, tick = 0, cost = 30, seen = { pose: 0, face: 0, hands: [0, 0], any: 0 }, tPrev = 0, tsLast = 0;
function reset() { T = { pose: null, face: null, hands: [null, null] }; C = { pose: null, face: null, hands: [null, null] }; seen = { pose: 0, face: 0, hands: [0, 0], any: performance.now() }; if (S.sel >= 0) select(-1); }
function detect(src, vw, vh, now) {
  const ts = tsLast = Math.max(tsLast + 1, Math.round(now)), t0 = performance.now(), all = cost < 24 || TEST; tick++;
  // on slower phones the three trackers take turns; the drawing stays smooth in between
  if (all || tick % 2 === 0 || !T.pose) {
    const r = poseT.detectForVideo(src, ts), l = r.landmarks?.[0], w = r.worldLandmarks?.[0];
    if (l && w) {
      let a = 0, b = 0; for (const [i, j] of [[11, 12], [23, 24], [11, 23], [12, 24], [11, 24], [12, 23]]) { a += Math.hypot((l[i].x - l[j].x) * vw, (l[i].y - l[j].y) * vh); b += Math.hypot(w[i].x - w[j].x, w[i].y - w[j].y); }
      const k = a / (b || 1); T.pose = l.map((p, i) => ({ p: [p.x * vw, -p.y * vh, -w[i].z * k], v: p.visibility ?? 1 })); seen.pose = now; r.close?.();
    } else if (now - seen.pose > 350) T.pose = null;
  }
  if (all || tick % 2 === 1 || T.face) {
    const r = face.detectForVideo(src, ts), l = r.faceLandmarks?.[0], m = r.facialTransformationMatrixes?.[0];
    if (l && m) { const d = m.data, M = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) M.push(d[j * 4 + i]); let jaw = 0; for (const c of r.faceBlendshapes?.[0]?.categories || []) if (c.categoryName === "jawOpen") jaw = c.score; T.face = { matrix: M, lms: l, jaw }; seen.face = now; }
    else if (now - seen.face > 250) T.face = null;
  }
  if (all || tick % 2 === 1) {
    const r = handT.detectForVideo(src, ts), found = [null, null], hd = r.handedness || r.handednesses || [];
    (r.landmarks || []).forEach((l, n) => {
      // the tracker names hands as if the picture were mirrored; ours never is, so the names swap. The arm decides when it can.
      let side = hd[n]?.[0]?.categoryName === "Left" ? 1 : 0; const P = T.pose, x = l[0].x * vw, y = -l[0].y * vh; let wz = 0;
      if (P) { const sz = Math.hypot(P[11].p[0] - P[12].p[0], P[11].p[1] - P[12].p[1], P[11].p[2] - P[12].p[2]), d = [15, 16].map(i => P[i].v > .3 ? Math.hypot(P[i].p[0] - x, P[i].p[1] - y) : 1e9); if (Math.min(...d) < sz * .5 && Math.abs(d[0] - d[1]) > sz * .25) side = d[0] < d[1] ? 0 : 1; if (d[side] < sz * .6) wz = P[15 + side].p[2]; }
      if (found[side]) side = 1 - side; found[side] = l.map(p => [p.x * vw, -p.y * vh, -p.z * vw + wz]);
    });
    for (let i = 0; i < 2; i++) if (found[i]) { T.hands[i] = found[i]; seen.hands[i] = now; } else if (now - seen.hands[i] > 200) T.hands[i] = null;
  }
  if (T.pose || T.face || T.hands[0] || T.hands[1]) seen.any = now; cost += (performance.now() - t0 - cost) * .1;
}
// move the drawn points towards the newest tracked ones: steady when still, quick when moving
function glide(c, t, ref, dt) { if (!c) return t.slice(); const d = Math.hypot(t[0] - c[0], t[1] - c[1]) / ref, a = 1 - Math.exp(-dt * (9 + 260 * d)); return [c[0] + (t[0] - c[0]) * a, c[1] + (t[1] - c[1]) * a, c[2] + (t[2] - c[2]) * (1 - Math.exp(-dt * 10))]; }
function smooth(dt, vw) {
  if (TEST) dt = 1;
  C.pose = T.pose && T.pose.map((q, i) => ({ p: glide(C.pose?.[i].p, q.p, vw * .5, dt), v: C.pose ? C.pose[i].v + (q.v - C.pose[i].v) * Math.min(1, dt * 8) : q.v }));
  for (let h = 0; h < 2; h++) C.hands[h] = T.hands[h] && T.hands[h].map((p, i) => glide(C.hands[h]?.[i], p, vw * .3, dt));
  if (!T.face) C.face = null; else if (!C.face) C.face = { matrix: T.face.matrix.slice(), lms: T.face.lms.map(p => ({ x: p.x, y: p.y })), jaw: T.face.jaw };
  else {
    const a = 1 - Math.exp(-dt * 22); C.face.matrix = C.face.matrix.map((v, i) => v + (T.face.matrix[i] - v) * a); C.face.jaw += (T.face.jaw - C.face.jaw) * a;
    // keep the blended rotation a true rotation
    const m = C.face.matrix; let x = [m[0], m[4], m[8]], y = [m[1], m[5], m[9]]; const n = v => { const l = Math.hypot(...v); return v.map(q => q / l); }; x = n(x); const d = x[0] * y[0] + x[1] * y[1] + x[2] * y[2]; y = n(y.map((v, i) => v - x[i] * d)); const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; for (let i = 0; i < 3; i++) { m[i * 4] = x[i]; m[i * 4 + 1] = y[i]; m[i * 4 + 2] = z[i]; }
    C.face.lms.forEach((p, i) => { p.x += (T.face.lms[i].x - p.x) * a; p.y += (T.face.lms[i].y - p.y) * a; });
  }
}
function loop(now) {
  requestAnimationFrame(loop); const dt = Math.min(.1, (now - tPrev) / 1000 || .016); tPrev = now;
  const src = TEST ? testImg : video, vw = TEST ? src.naturalWidth : video.videoWidth, vh = TEST ? src.naturalHeight : video.videoHeight;
  if (!vw || (!TEST && video.readyState < 2)) return;
  R.mirror = facing === "user";
  if (!frozen) {
    const fresh = TEST ? tick < 12 || !manual && tick < 24 : video.currentTime !== last; last = video.currentTime;
    if (fresh) { R.upload(src, vw, vh); if (!manual) try { detect(src, vw, vh, now); } catch (e) { console.error(e); status("Tracking stopped: " + e.message); } }
    if (!manual) { smooth(dt, vw); rig.update({ pose: C.pose, face: C.face, hands: C.hands, vw, vh }, S, TEST ? 1 : dt); if (now - seen.any > 2500) status(facing === "user" ? "Looking for you. Move back until your face shows." : "Looking for a person. Include the head and shoulders, or use Close-up for one part."); else status(""); }
    dirty = true;
  }
  if (manual) placeManual(); if (!dirty) return; dirty = false; paint(dt); window.__frames = (window.__frames || 0) + 1;
}
let lensAt = null, touchAt = 0;
function reveal() {
  const m = Math.min(R.W, R.H); if (S.view === "whole") return { kind: 0, x: 0, y: 0, r: 1, soft: .2 };
  const tip = C.hands[1]?.[8] || C.hands[0]?.[8]; if (tip && !manual && !frozen && performance.now() - touchAt > 4000) { const p = R.toScreen(tip); lensAt = lensAt ? [lensAt[0] + (p[0] - lensAt[0]) * .4, lensAt[1] + (p[1] - lensAt[1]) * .4] : p; }
  const [x, y] = lensAt || [R.W / 2, R.H * .42]; return { kind: S.view === "lens" ? 1 : 2, x, y, r: S.lens * m, soft: S.view === "lens" ? .12 : .1 };
}
function paint(dt) { const rv = reveal(); R.draw(S, rig, region(), rv); hud(rv, dt); }

/* ---------- close-up: line one part up by hand ---------- */
let PARTS = {}; const HIDE = { chest: ["arm"], belly: ["arm"], back: ["arm"], pelvis: ["arm"], thigh: ["arm"], knee: ["arm"], shin: ["arm"], foot: ["arm"], elbow: ["trunk", "leg"], hand: ["trunk", "leg"], shoulder: ["leg"] };
function buildParts() {
  const J = new Proxy({}, { get: (_, k) => A.joints[k] }), m = (a, b, t = .5) => a.map((v, i) => v + (b[i] - v) * t);
  PARTS = { head: ["Head", () => A.centres.head, 0, .17], neck: ["Neck", () => A.centres.neck, 0, .13], chest: ["Chest", () => A.centres.chest, 0, .25], belly: ["Belly", () => A.centres.belly, 0, .22], back: ["Back", () => A.centres.back, 0, .32, 180], pelvis: ["Hips", () => A.centres.pelvis, 0, .22],
    shoulder: ["Shoulder", s => J["shoulder" + s], 1, .15], elbow: ["Elbow", s => J["elbow" + s], 1, .14], hand: ["Hand", s => m(J["hand" + s][0], J["hand" + s][9]), 1, .15], thigh: ["Thigh", s => m(J["hip" + s], J["knee" + s]), 1, .26], knee: ["Knee", s => J["knee" + s], 1, .16], shin: ["Lower leg", s => m(J["knee" + s], J["ankle" + s]), 1, .25], foot: ["Foot", s => m(J["heel" + s], J["toe" + s], .45), 1, .16] };
  for (const k in PARTS) { const b = document.createElement("button"); b.textContent = PARTS[k][0]; b.dataset.k = k; b.onclick = () => startManual(k, manual?.side); $("partChips").append(b); }
  for (const b of $("sideSeg").children) b.onclick = () => startManual(manual.part, b.dataset.v);
}
function startManual(part, side = "r") {
  const p = PARTS[part], keep = manual && manual.part === part; if (S.sel >= 0) select(-1);
  manual = { ...(keep ? manual : { x: R.W / 2, y: R.H * .4, sc: Math.min(R.W, R.H) * .4 / p[3], yaw: p[4] || 0, roll: 0 }), part, side };
  $("turn").value = manual.yaw; status("Drag to line it up with the real " + p[0].toLowerCase() + "."); sync();
}
function endManual() { manual = null; reset(); sheet(null); status(""); } $("autoBtn").onclick = $("autoBtn2").onclick = endManual;
$("turn").oninput = e => { if (manual) { manual.yaw = +e.target.value; dirty = true; } };
function placeManual() { const p = PARTS[manual.part], [x, y] = R.toVideo(manual.x, manual.y), mi = R.mirror ? -1 : 1; rig.place(p[1](manual.side), x, y, manual.sc / R.k, manual.yaw * Math.PI / 180, manual.roll * mi, HIDE[manual.part] || []); rig.scale = manual.sc / R.k; }
function region() { if (!manual) return null; const p = PARTS[manual.part]; return [...p[1](manual.side), p[3] * 1.25, p[2] ? manual.side === "l" ? 1 : -1 : 0]; }

/* ---------- touch ---------- */
const pts = new Map(); let g0 = null, moved = false; const cv = $("gl");
cv.addEventListener("pointerdown", e => { if (openSheet) { sheet(null); return; } cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = false; grip(); });
cv.addEventListener("pointermove", e => {
  if (!pts.has(e.pointerId) || !R) return; const p0 = pts.get(e.pointerId); if (!moved && Math.hypot(e.clientX - p0[0], e.clientY - p0[1]) < 7 && pts.size === 1) return; if (!moved) grip(); moved = true; pts.set(e.pointerId, [e.clientX, e.clientY]);
  const a = [...pts.values()];
  if (manual) { const c = mid(a); if (a.length > 1 && g0.d) { const [d, r] = spread(a), k = d / g0.d, rot = r - g0.r; manual.sc = Math.min(2e4, Math.max(150, g0.sc * k)); manual.roll = g0.roll - rot; const q = manual.sc / g0.sc, dx = g0.x - g0.c[0], dy = g0.y - g0.c[1], cs = Math.cos(rot), sn = Math.sin(rot); manual.x = c[0] + (dx * cs - dy * sn) * q; manual.y = c[1] + (dx * sn + dy * cs) * q; } else { manual.x = g0.x + c[0] - g0.c[0]; manual.y = g0.y + c[1] - g0.c[1]; } }
  else if (S.view !== "whole") { lensAt = a[0].slice(); touchAt = performance.now(); } dirty = true;
});
for (const t of ["pointerup", "pointercancel"]) cv.addEventListener(t, e => { const p = pts.get(e.pointerId); if (!p) return; pts.delete(e.pointerId); if (!pts.size && !moved && t === "pointerup" && R && running) tap(p[0], p[1]); grip(); });
const mid = a => [a.reduce((s, p) => s + p[0], 0) / a.length, a.reduce((s, p) => s + p[1], 0) / a.length], spread = a => [Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]), Math.atan2(a[1][1] - a[0][1], a[1][0] - a[0][0])];
function grip() { const a = [...pts.values()]; if (!a.length || !manual) return; const s = a.length > 1 ? spread(a) : [0, 0]; g0 = { c: mid(a), d: s[0], r: s[1], x: manual.x, y: manual.y, sc: manual.sc, roll: manual.roll }; }
function tap(x, y) { select(R.pick(S, rig, region(), reveal(), x, y)); }
const LN = { bones: "Bone", organs: "Organ", vessels: "Blood vessel", nerves: "Nerve", muscles: "Muscle", brain: "Brain", eyes: "Eye" };
function select(i) {
  S.sel = i; dirty = true; $("found").hidden = i < 0; $("status").hidden = i >= 0; if (i < 0) return; const s = A.structures[i]; let l = LN[A.layers[s[2]]]; if (/cartilage/i.test(s[0])) l = "Cartilage"; if (/molar|incisor|canine/i.test(s[0])) l = "Tooth"; if (/ligament/i.test(s[0])) l = "Ligament"; else if (/tendon/i.test(s[0])) l = "Tendon";
  $("foundName").textContent = s[0]; $("foundInfo").textContent = l + (s[1] ? ", person's " + (s[1] === "l" ? "left" : "right") + " side" : "") + (s[9] && LOBE[s[9]] ? ", " + LOBE[s[9]].toLowerCase() : "");
}
$("foundX").onclick = () => select(-1);

/* ---------- labels ---------- */
const LOBE = { frontal_lobe: "Frontal lobe", parietal_lobe: "Parietal lobe", temporal_lobe: "Temporal lobe", occipital_lobe: "Occipital lobe", limbic_lobe: "Limbic lobe", cerebellum: "Cerebellum", brainstem: "Brainstem" }, LCOL = { bones: "#d9f0ff", organs: "#ffc9bd", vessels: "#ffb0a8", nerves: "#ffe99a", muscles: "#ffb9b0", brain: "#ffc8da", eyes: "#fff3c4" };
let LAB = [];
function buildLabels() {
  LAB = [];
  const groups = {};
  A.structures.forEach((s, i) => {
    const l = A.layers[s[2]]; if (l === "skin") return; let pr = 1, name = s[0];
    if (l === "brain") { if (!LOBE[s[9]]) return; const c = groups[s[9] + s[1]] ||= []; c.push(s); return; }
    if (l === "eyes") { if (!/sclera/i.test(name)) return; name = "Eyeball"; pr = 1.6; }
    if (l === "bones") {
      if (/molar|incisor|canine/i.test(name)) { if (!/upper medial incisor/i.test(name)) return; name = "Teeth"; pr = 7; }
      if (/cartilage|cartilages/i.test(name) && !/thyroid/i.test(name)) return; if (/concha|vomer|palatine|lacrimal|ethmoid|sesamoid/i.test(name)) return;
      if (/ rib$/i.test(name)) pr = /first|seventh|twelfth/i.test(name) ? .5 : .1; if (/vertebra /i.test(name)) pr = /C7|T6|L3/i.test(name) ? 1.6 : .35; if (/clavicle|sternum|patella|mandible|scapula|zygomatic|nasal bone/i.test(name)) pr = 1.5;
    }
    if (l === "organs") { if (/segmental|lobar|intermediate|duct|pelvis/i.test(name)) return; pr = /atrium|ventricle/i.test(name) ? 1.7 : /ovary|uterus|uterine|prostate|seminal/i.test(name) ? 2.4 : 1.5; if (/gland/i.test(name)) pr = 1; }
    if (l === "vessels") { if (/branch|tributar|segmental|lobar/i.test(name)) return; pr = /aorta|carotid|femoral|brachial|vena cava|jugular|popliteal|radial|subclavian/i.test(name) ? 1.1 : .45; }
    if (l === "nerves") pr = /sciatic|median|ulnar|radial|femoral|spinal cord|tibial/i.test(name) ? 1.1 : .4; if (l === "muscles") pr = .8;
    LAB.push({ name, l, s, r: s[8] * pr, st: {} });
  });
  for (const k in groups) { const g = groups[k], c = [0, 1, 2].map(i => g.reduce((a, s) => a + s[4][i], 0) / g.length); g.sort((a, b) => dist(a[4], c) - dist(b[4], c)); LAB.push({ name: LOBE[g[0][9]], l: "brain", s: g[0], r: /brainstem|cerebellum/.test(k) ? .05 : .075, st: {} }); }
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hudC = $("hud"), g = hudC.getContext("2d");
function hud(rv, dt) {
  const W = R.W, H = R.H, d = Math.min(devicePixelRatio || 1, 2.5); if (hudC.width !== Math.round(W * d) || hudC.height !== Math.round(H * d)) { hudC.width = Math.round(W * d); hudC.height = Math.round(H * d); }
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
  if (rv.kind === 1) { g.strokeStyle = "#8fd3ffcc"; g.lineWidth = 2; g.beginPath(); g.arc(rv.x, rv.y, rv.r, 0, 7); g.stroke(); }
  if (rv.kind === 2) { g.strokeStyle = "#8fd3ff99"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(rv.x, 0); g.lineTo(rv.x, H); g.stroke(); }
  if (!S.labels) return;
  const top = 74, bot = H - (openSheet ? H * .62 : manual ? 170 : 112), gap = 19, reg = region(), best = new Map(), px = (rig.scale || (C.hands[0] || C.hands[1] || C.face ? pxGuess() : 0)) * R.k;
  let lo = 1e9, hi = -1e9;
  for (const L of LAB) {
    if (L.l === "eyes" ? !(S.bones || S.brain) : !S[L.l]) continue; if (reg && (dist(L.s[4], reg) > reg[3] * .8 || L.s[4][0] * reg[4] < 0)) continue;
    const [p, v] = rig.point(L.s); if (v < .5) { L.st.on = 0; continue; } const [x, y] = R.toScreen(p); if (x < 4 || x > W - 4 || y < top - 20 || y > bot + 14) { L.st.on = 0; continue; }
    if (rv.kind === 1 && Math.hypot(x - rv.x, y - rv.y) > rv.r || rv.kind === 2 && x > rv.x) { L.st.on = 0; continue; }
    lo = Math.min(lo, x); hi = Math.max(hi, x); const sc = L.r * px * (L.st.on ? 1.4 : 1); if (sc < 11) continue; const o = best.get(L.name); if (!o || o.sc < sc) { if (o) o.L.st.on = 0; best.set(L.name, { L, x, y, sc, p }); } else L.st.on = 0;
  }
  const all = [...best.values()].sort((a, b) => b.sc - a.sc), cx = (lo + hi) / 2, cap = Math.min(12, Math.floor((bot - top) / gap)), col = { l: [], r: [] };
  for (const it of all) { const st = it.L.st; let sd = st.side || (it.x < cx ? "l" : "r"); if (sd === "l" && it.x > cx + 24) sd = "r"; else if (sd === "r" && it.x < cx - 24) sd = "l"; if (col[sd].length >= cap) { sd = sd === "l" ? "r" : "l"; if (col[sd].length >= cap || Math.abs(it.x - cx) > 60) { st.on = 0; continue; } } st.side = sd; col[sd].push(it); }
  // no room beside the body on one side: use the other side for everything
  if (hi > W - 90 && lo > W * .4) { col.l = col.l.concat(col.r).sort((p, q) => q.sc - p.sc); col.l.splice(cap).forEach(it => it.L.st.on = 0); col.r = []; }
  else if (lo < 90 && hi < W * .6) { col.r = col.r.concat(col.l).sort((p, q) => q.sc - p.sc); col.r.splice(cap).forEach(it => it.L.st.on = 0); col.l = []; }
  const fs = W < 500 ? 12 : 13.5; g.font = `600 ${fs}px system-ui,-apple-system,Roboto,sans-serif`; g.textBaseline = "middle"; g.lineJoin = "round"; const a = 1 - Math.exp(-dt * 12);
  for (const sd of ["l", "r"]) {
    const c = col[sd]; for (const it of c) { const st = it.L.st; st.y = st.on ? st.y + (it.y - st.y) * a : it.y; } c.sort((p, q) => p.L.st.y - q.L.st.y);
    let prev = top - gap; for (const it of c) { it.ty = Math.max(it.L.st.y, prev + gap); prev = it.ty; } let next = bot + gap; for (let i = c.length - 1; i >= 0; i--) { c[i].ty = Math.min(c[i].ty, next - gap); next = c[i].ty; }
    const wmax = c.reduce((m, it) => Math.max(m, g.measureText(it.L.name).width), 0), edge = sd === "l" ? Math.max(8 + wmax, lo - 26) : Math.min(W - 8 - wmax, hi + 26);
    for (const it of c) {
      const st = it.L.st, co = LCOL[it.L.l]; st.on = 1; st.t = st.t === undefined || TEST ? it.ty : st.t + (it.ty - st.t) * Math.min(1, a * 1.5); const y = st.t;
      g.globalAlpha = .7; g.strokeStyle = co; g.lineWidth = 1; g.beginPath(); g.moveTo(edge + (sd === "l" ? 5 : -5), y); g.lineTo(it.x, it.y); g.stroke(); g.globalAlpha = 1; g.fillStyle = co; g.beginPath(); g.arc(it.x, it.y, 2.4, 0, 7); g.fill();
      g.textAlign = sd === "l" ? "right" : "left"; g.strokeStyle = "#04070de0"; g.lineWidth = 4; g.strokeText(it.L.name, edge, y); g.fillText(it.L.name, edge, y);
    }
  }
}
function pxGuess() { const h = C.hands[0] || C.hands[1]; if (h) return Math.hypot(h[9][0] - h[0][0], h[9][1] - h[0][1], h[9][2] - h[0][2]) / .095; const f = C.face.lms; return Math.hypot((f[454].x - f[234].x) * R.vw, (f[454].y - f[234].y) * R.vh) / .14; }

/* ---------- install and update ---------- */
const msg = t => { $($("intro").hidden ? "menuMsg" : "introMsg").innerHTML = t; }; let prompt = null; const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
$("install").hidden = native || matchMedia("(display-mode: standalone)").matches;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt = e; }); addEventListener("appinstalled", () => { $("install").hidden = true; msg("Installed. Open X-Ray from your home screen."); });
$("install").onclick = async () => { if (prompt) { prompt.prompt(); await prompt.userChoice; prompt = null; } else msg(iOS ? "In Safari, tap the Share button, then <b>Add to Home Screen</b>." : "Open the browser menu and tap <b>Install app</b> or <b>Add to Home screen</b>."); };
const newer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
let updating = false;
const update = async () => {
  if (updating) return; updating = true; try { await runUpdate(); } finally { updating = false; }
};
$("update").onclick = $("updateIntro").onclick = update; $("updateTop").onclick = () => { sheet("menu"); update(); };
const runUpdate = async () => {
  msg("Checking for a new version…");
  try {
    if (native) {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { cache: "no-store" }); if (!r.ok) throw 0; const v = (await r.json()).tag_name.replace(/^v/, "");
      if (!/^[\d.]+$/.test(v) || !newer(v, VERSION)) return msg(`You have the latest version (${VERSION}).`);
const url = `https://github.com/${REPO}/releases/latest/download/X-Ray.apk`;
      msg(`Downloading version ${v} in your browser. When it finishes, open X-Ray.apk and tap Update. If nothing happens, <a href="${url}" target="_blank" rel="noopener">download it here</a>.`);
      setTimeout(() => { location.href = url; }, 400); return;
    }
    const reg = await navigator.serviceWorker?.getRegistration(); if (!reg) { location.reload(); return; } await reg.update(); const w = reg.installing || reg.waiting;
    if (!w) return msg(`You have the latest version (${VERSION}).`); msg("Downloading the new version…");
    await new Promise((ok, no) => { if (w.state === "installed") ok(); w.addEventListener("statechange", () => w.state === "installed" ? ok() : w.state === "redundant" && no()); });
    navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true }); w.postMessage("go");
  } catch { msg("Could not check. Connect to the internet and try again."); }
};
if ("serviceWorker" in navigator && !native && !TEST && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
if (TEST) window.__x = { S, C, T, get rig() { return rig; }, get R() { return R; }, sync, startManual, endManual, tap, get tick() { return tick; }, get manual() { return manual; }, get C2() { return C; }, apply };
sync();
