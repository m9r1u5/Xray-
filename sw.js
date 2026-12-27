/* Keeps the whole app on the phone. For an update: change V here, VERSION in app.js and version.json. */
const V = "1.1.1", CACHE = "xray-" + V, BIG = "xray-big-1";       // raise the BIG number only when a model or anatomy file changes
const SMALL = ["./", "index.html", "style.css", "app.js", "rig.js", "render.js", "manifest.json", "version.json", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
const LARGE = ["male.json", "male.bin", "female.json", "female.bin", "models/face_landmarker.task", "models/hand_landmarker.task", "models/pose_landmarker_full.task", "vendor/vision_bundle.mjs", "vendor/wasm/vision_wasm_internal.js", "vendor/wasm/vision_wasm_internal.wasm"];
self.addEventListener("install", e => e.waitUntil((async () => {
  await (await caches.open(CACHE)).addAll(SMALL.map(u => new Request(u, { cache: "reload" })));
  const b = await caches.open(BIG); for (const u of LARGE) if (!await b.match(u)) await b.add(u);
  if (!self.registration.active) self.skipWaiting();
})()));
self.addEventListener("message", e => { if (e.data === "go") self.skipWaiting(); });
self.addEventListener("activate", e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith("xray-") && k !== CACHE && k !== BIG) await caches.delete(k); const b = await caches.open(BIG), keep = LARGE.map(u => new URL(u, registration.scope).href); for (const r of await b.keys()) if (!keep.includes(r.url)) await b.delete(r); await clients.claim(); })()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url); if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith((async () => (await caches.match(e.request.mode === "navigate" ? "index.html" : e.request, { ignoreSearch: true })) || fetch(e.request))());
});
