/* HOP web push — shows system notification tray alerts on phone/desktop. */
self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "HOP", body: event.data.text() };
  }

  const title = payload.title || "HOP";
  const options = {
    body: payload.body || "",
    icon: "/hop-mark-32.png",
    badge: "/hop-mark-16.png",
    tag: payload.tag || "hop-notification",
    renotify: true,
    data: { url: payload.url || "/chat?tab=inbox" },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/chat?tab=inbox";
  const absolute = new URL(target, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientsArr) => {
      for (const client of clientsArr) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          client.focus();
          if ("navigate" in client && typeof client.navigate === "function") {
            return client.navigate(absolute);
          }
          client.postMessage({ type: "HOP_NOTIFICATION_CLICK", url: target });
          return undefined;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(absolute);
      return undefined;
    }),
  );
});
