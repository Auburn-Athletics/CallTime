// Service worker for the CallTime app: push notifications, and the offline call sheet
// (Jake, 2026-10-21): when a page can't load because there's no connection, the copy of the
// person's next two weeks saved on the phone (public/offline.html) shows instead.
const OFFLINE = "calltime-offline-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE)
      .then((c) => c.addAll(["/offline.html"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("calltime-offline") && k !== OFFLINE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Only full page loads are touched, and only when the network fails; everything else goes straight through.
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET") return;
  event.respondWith(fetch(event.request).catch(() => caches.match("/offline.html").then((r) => r || Response.error())));
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "CallTime", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "CallTime", {
      body: data.body || "",
      // A PNG: Android and iPhone don't show SVG notification icons.
      icon: "/apple-icon",
      badge: "/apple-icon",
      // Shift reminders: the newer one for the same shift replaces the older on the lock screen
      // (and the Apple Watch, which shows what the iPhone shows), and still buzzes.
      ...(data.tag ? { tag: data.tag, renotify: true } : {}),
      timestamp: Date.now(),
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if (c.url === url && "focus" in c) return c.focus();
      return self.clients.openWindow(url);
    }),
  );
});
