import type { MetadataRoute } from "next";
import { APP_URL } from "@/lib/env";
export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/account", "/api", "/cart", "/checkout", "/pay", "/login", "/register", "/reset-password", "/verify-email"] }, sitemap: `${APP_URL}/sitemap.xml` };
}
