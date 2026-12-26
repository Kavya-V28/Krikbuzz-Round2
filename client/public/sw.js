const version = "krik-ball-4";
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version),
        page = await fetch("/", { cache: "reload" });
      const html = await page.clone().text();
      await cache.addAll([
        "/cricket-ball.svg",
        "/ball-192.png",
        "/ball-512.png",
        "/manifest.webmanifest",
        ...Array.from(
          html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g),
          (x) => x[1],
        ),
      ]);
      await cache.put("/", page);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.startsWith("krik-") && n !== version)
          .map((n) => caches.delete(n)),
      );
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    e.request.method !== "GET" ||
    u.origin !== location.origin ||
    u.pathname.startsWith("/api")
  )
    return;
  if (e.request.mode === "navigate")
    e.respondWith(fetch(e.request).catch(() => caches.match("/")));
  else
    e.respondWith(
      caches
        .match(e.request, { ignoreVary: true })
        .then((hit) => hit || fetch(e.request)),
    );
});
self.addEventListener("push", (e) => {
  const d = e.data.json();
  e.waitUntil(
    self.registration.showNotification(d.title || "Wicket!", {
      body: d.body,
      icon: "/ball-192.png",
      tag: d.seq ? "wicket-" + d.seq : "krik-test",
    }),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow("/match/live"));
});
