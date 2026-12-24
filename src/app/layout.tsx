import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { APP_URL } from "@/lib/env";
import { getSettings } from "@/lib/settings";
import { PICTURE } from "@/lib/share";
import "./globals.css";

const lightTheme = async () => (await cookies()).get("theme")?.value === "light";
/** The browser's own bar takes the colour of the page. The values are --page in globals.css. */
export const generateViewport = async (): Promise<Viewport> => ({ width: "device-width", initialScale: 1, themeColor: (await lightTheme()) ? "#f6f3fa" : "#130b1e" });

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return { metadataBase: new URL(APP_URL), title: { default: `${s.storeName}: ${s.tagline}`, template: `%s | ${s.storeName}` }, description: s.tagline, openGraph: { siteName: s.storeName, type: "website", locale: "en_IN", images: [{ url: "/share/_shop", ...PICTURE }] }, twitter: { card: "summary_large_image" } };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" data-theme={(await lightTheme()) ? "light" : "dark"} suppressHydrationWarning>
      <body className="font-sans">{children}</body>
    </html>
  );
}
