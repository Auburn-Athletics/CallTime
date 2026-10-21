// Service worker for push notifications from the CallTime app.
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
