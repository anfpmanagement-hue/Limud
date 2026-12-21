// Keeps Limud working offline: serve saved files, refresh them in the background.
const CACHE = "limud-v15";
const FILES = ["./", "index.html", "nach-schedule.js", "chumash.js", "shulchan-aruch.js", "mishnayos.js", "sync.js", "chizuk.js", "manifest.json", "icon.svg", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok && (r.type === "basic" || r.type === "cors")) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
// Evening reminders sent by the Zichru Supabase "limud-remind" function.
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Limud", {
    body: d.body || "Today's learning is not checked off yet.",
    tag: d.tag || "limud", renotify: true, requireInteraction: true, vibrate: [200, 100, 200],
    data: { url: d.url || "./#today" }
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const url = (e.notification.data && e.notification.data.url) || "./#today";
    for (const c of list) if ("focus" in c) { c.navigate ? c.navigate(url).catch(() => {}) : 0; return c.focus(); }
    return clients.openWindow((e.notification.data && e.notification.data.url) || "./#today");
  }));
});
