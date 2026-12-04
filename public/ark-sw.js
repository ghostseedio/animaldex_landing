/*
 * The installable Ark's service worker (GROWTH item 5). A shell, nothing more:
 *
 * - It caches ONE file, the offline page (/ark-offline.html), so the installed app opens to a message instead of the
 *   browser's error when there is no network.
 * - It answers nothing else: every request, the Ark's live data (/api/*), its scene and assets, goes to the network
 *   exactly as without it (no respondWith), so nothing live is ever served stale from here.
 * - Scope /ark (registered by the Ark page only). A new version replaces the old at once; old caches are deleted.
 */
const CACHE = "ark-shell-v1";
const OFFLINE = "/ark-offline.html";

self.addEventListener("install", (event) => {
    event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE, {cache: "reload"}))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((key) => key.startsWith("ark-shell-") && key !== CACHE).map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const request = event.request;
    // Only a page load that the network cannot answer gets the offline page; everything else is the network's.
    if (request.mode !== "navigate" || request.method !== "GET") return;
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE).then((page) => page || Response.error())));
});
