self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const pt = event.notification.tag === "jacked-pt";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const client = windows.find(
        (w) => new URL(w.url).origin === self.location.origin,
      );
      if (client) {
        await client.focus();
        client.postMessage({ type: pt ? "open-pt" : "open-workout" });
      } else {
        await self.clients.openWindow(
          pt
            ? "/?pt=1"
            : `/?workout=${encodeURIComponent(event.notification.data?.workout || "")}`,
        );
      }
    })(),
  );
});
