import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { APP_URL } from "@/lib/env";
import { getSettings } from "@/lib/settings";
import "./globals.css";

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f5f2fa" }, { media: "(prefers-color-scheme: dark)", color: "#150c22" }] };

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return { metadataBase: new URL(APP_URL), title: { default: `${s.storeName}: ${s.tagline}`, template: `%s | ${s.storeName}` }, description: s.tagline, openGraph: { siteName: s.storeName, type: "website", locale: "en_IN" } };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = (await cookies()).get("theme")?.value;
  return (
    <html lang="en-IN" data-theme={theme === "light" || theme === "dark" ? theme : undefined} suppressHydrationWarning>
      <body className="font-sans">{children}</body>
    </html>
  );
}
