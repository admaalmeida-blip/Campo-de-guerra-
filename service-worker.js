const CACHE_NAME = "forja-v25-1";
// Mude o nome destes dois só quando um arquivo já publicado neles for alterado.
const MEDIA_CACHE = "forja-midia-v1";
const LIBS_CACHE = "forja-libs-10.12.5";
const APP_FILES = ["./", "./index.html", "./privacidade.html", "./termos.html", "./manifest.json", "./exercicios.json", "./icon-192.png", "./icon-512.png", "./assets/forja-f.webp"];
const LIBS = ["app", "auth", "firestore"].map((n) => `https://www.gstatic.com/firebasejs/10.12.5/firebase-${n}.js`);
const FONTS = "https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@300;400;500;700;800&display=swap";

async function saveLibs() {
  const cache = await caches.open(LIBS_CACHE);
  await Promise.all([...LIBS, FONTS].map(async (url) => {
    if (await cache.match(url)) return;
    const response = await fetch(url, { mode: "cors", credentials: "omit" });
    if (!response.ok) throw new Error(url);
    if (url === FONTS) {
      const files = [...(await response.clone().text()).matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]);
      await Promise.all(files.map((f) => cache.add(f).catch(() => {})));
    }
    await cache.put(url, response);
  }));
}

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all([
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES.map((f) => new Request(f, { cache: "reload" })))),
    saveLibs().catch(() => {})
  ]).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  const keep = [CACHE_NAME, MEDIA_CACHE, LIBS_CACHE];
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith("forja") && !keep.includes(key)).map((key) => caches.delete(key))))
    .then(() => clients.claim()));
});

function fetchWithLimit(request, ms) {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), ms);
  return fetch(request, { signal: control.signal }).finally(() => clearTimeout(timer));
}

async function cacheFirst(request, name) {
  const cache = await caches.open(name);
  const saved = await cache.match(request.url);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) cache.put(request.url, response.clone()).catch(() => {});
  return response;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const key = request.url.split(/[?#]/)[0];
  const saved = (await cache.match(key)) || (request.mode === "navigate" ? await cache.match("./index.html") : undefined);
  try {
    const response = saved ? await fetchWithLimit(request, 5000) : await fetch(request);
    if (response.ok) cache.put(key, response.clone()).catch(() => {});
    return response;
  } catch (error) {
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Com sinal fraco, a confirmação do login não pode segurar a abertura do app.
  if (url.hostname === "identitytoolkit.googleapis.com" && url.pathname.endsWith("accounts:lookup")) {
    event.respondWith(fetchWithLimit(request, 8000));
    return;
  }
  if (request.method !== "GET") return;
  if (url.origin === location.origin) {
    event.respondWith(url.pathname.includes("/assets/") ? cacheFirst(request, MEDIA_CACHE) : networkFirst(request));
  } else if (LIBS.includes(url.href) || url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(cacheFirst(request, LIBS_CACHE));
  }
});
