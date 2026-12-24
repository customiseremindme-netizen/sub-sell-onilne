import { getSettings } from "@/lib/settings";

/** Lets the owner put the admin area on a phone's Home Screen. iPhones need this before they allow alerts. */
export async function GET() {
  const { storeName } = await getSettings();
  return Response.json({
    id: "/admin", name: `${storeName} admin`, short_name: storeName.slice(0, 14), description: `Orders, products and customers of ${storeName}`,
    start_url: "/admin", scope: "/", display: "standalone", background_color: "#130b1e", theme_color: "#130b1e", lang: "en-IN",
    icons: [{ src: "/icons/192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/512.png", sizes: "512x512", type: "image/png" }, { src: "/icons/maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
    shortcuts: [{ name: "Orders", url: "/admin/orders" }, { name: "Support", url: "/admin/tickets" }],
  }, { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" } });
}
