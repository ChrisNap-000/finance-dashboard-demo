// Shows push notifications (Settings, then Notifications). It caches nothing
// and doesn't touch the app's other requests.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data?.json() ?? {};
  } catch {
    // Show the fallback: iPhones stop delivering if a push shows nothing
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "Finance", {
      body: message.body || "Open the app to see what's new.",
      icon: "/app-icons/dollar-bars-192.png",
      // A newer alert of the same kind replaces the old one
      tag: message.tag,
      data: { url: message.url },
    })
  );
});

// Lets the app open this page after signing in (src/lib/notification-target.ts)
async function rememberTarget(url) {
  try {
    const cache = await caches.open("notification-target");
    const target = { path: new URL(url).pathname, at: Date.now() };
    await cache.put("/notification-target", new Response(JSON.stringify(target)));
  } catch {
    // Storage blocked: the page still opens when no sign-in is needed
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only ever open a page of this app
  const target = new URL(event.notification.data?.url || "/dashboard", self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil(
    (async () => {
      // First, because the app may lock and go to the login page as soon as it opens
      await rememberTarget(url);
      const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (open) {
        try {
          await open.focus();
          await open.navigate(url);
          return;
        } catch {
          // The browser wouldn't reuse that window
        }
      }
      await self.clients.openWindow(url);
    })()
  );
});
