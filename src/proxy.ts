import { NextResponse, type NextRequest } from "next/server";

const RZP = "https://checkout.razorpay.com https://api.razorpay.com";

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Razorpay's payment window adds its own <style> element, so inline styles have to be allowed.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://cdn.razorpay.com",
    "font-src 'self'",
    `connect-src 'self' ${RZP} https://lumberjack.razorpay.com`,
    `frame-src ${RZP}`,
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self' https://api.razorpay.com`,
    "frame-ancestors 'none'",
    ...((process.env.APP_URL || "").startsWith("https://") ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("content-security-policy", csp);
  // Hostinger's free preview addresses are for trying the shop out, so search engines are asked to stay away.
  if (/\.hostingersite\.com$/.test(process.env.APP_URL || "")) res.headers.set("x-robots-tag", "noindex, nofollow");
  // Remember the first referral link a visitor used. Read at sign-up.
  const ref = request.nextUrl.searchParams.get("ref");
  if (ref && /^[A-Z0-9]{4,16}$/i.test(ref) && !request.cookies.has("ref")) {
    res.cookies.set("ref", ref.toUpperCase(), { maxAge: 30 * 86400, sameSite: "lax", httpOnly: true, path: "/" });
  }
  return res;
}

export const config = {
  matcher: [{ source: "/((?!api|_next/static|_next/image|media|icons/|share/|icon.svg|apple-icon|sw.js|admin.webmanifest|robots.txt|sitemap.xml).*)", missing: [{ type: "header", key: "next-router-prefetch" }] }],
};
