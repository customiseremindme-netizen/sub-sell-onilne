import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Product images are at most 3 MB (see lib/storage.ts); digital files are uploaded through
  // /api/admin/files, which streams and is not subject to this limit.
  // Hostinger's build servers block the local connection Turbopack normally uses for PostCSS, so it runs in threads.
  experimental: { serverActions: { bodySizeLimit: "4mb" }, turbopackPluginRuntimeStrategy: "workerThreads" },
  async headers() {
    // The Content-Security-Policy is set per request in src/proxy.ts because it carries a nonce.
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
            : []),
        ],
      },
    ];
  },
};

export default config;
