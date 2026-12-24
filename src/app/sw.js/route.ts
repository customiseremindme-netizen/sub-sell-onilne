export const dynamic = "force-static";

/** The part of the admin area that keeps running when its page is closed: it shows alerts and opens the right page. It stores nothing. */
const CODE = `
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || "News from your shop", {
    body: d.body || "Open the admin area to see it.", icon: "/icons/192.png", badge: "/icons/badge.png", tag: d.title, renotify: Boolean(d.title), data: { url: d.url },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const to = new URL((e.notification.data && e.notification.data.url) || "/admin", self.location.origin);
  if (to.origin !== self.location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (open) => {
    const tab = open.find((c) => new URL(c.url).pathname.startsWith("/admin"));
    if (tab) { try { await tab.focus(); await tab.navigate(to.href); return; } catch {} }
    await self.clients.openWindow(to.href);
  }));
});
`;
export const GET = () => new Response(CODE.trim(), { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" } });
