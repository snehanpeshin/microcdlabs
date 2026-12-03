const CACHE = "microcd-modeler-v2.2.0-beta.1-channel-design-review";
const CORE = [
  "/modeler/", "/modeler/index.html", "/modeler/workspace.css", "/modeler/modeler.js",
  "/assets/tool-account.js", "/assets/tool-definitions.js", "/assets/scientific-ui.css", "/assets/scientific-ui.js",
  "/modeler/solid-workspace.js", "/modeler/solid-worker.js", "/modeler/solid-geometry.js", "/modeler/sketch-profile.js", "/modeler/sketch-dimensions.js", "/modeler/well-pattern.js", "/modeler/layout-assistant.js", "/modeler/well-geometry.js",
  "/modeler/solid-view.js", "/modeler/vendor/manifold-3.5.5/manifold.js", "/modeler/vendor/manifold-3.5.5/manifold.wasm",
  "/assets/fonts/inter-latin-wght.woff2", "/assets/product-design.css", "/modeler/icon-192.png", "/modeler/icon-512.png"
];
self.addEventListener("install", (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener("activate", (event) => event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("microcd-modeler-") && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).then((response) => { const copy=response.clone();caches.open(CACHE).then((cache)=>cache.put(event.request,copy));return response; }).catch(() => caches.match(event.request).then(async(response)=>response || await caches.match(new URL(event.request.url).pathname) || (event.request.mode==="navigate"?await caches.match("/modeler/"):Response.error()))));
});
