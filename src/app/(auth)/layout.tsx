import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { robots: { index: false }, referrer: "no-referrer" };

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const s = await getSettings();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="wrap flex h-16 items-center justify-between"><Logo name={s.storeName} /><ThemeToggle /></header>
      <main className="grid flex-1 place-items-center px-4 pb-16 pt-4"><div className="pass issue w-full max-w-md shadow-card">{children}</div></main>
    </div>
  );
}
