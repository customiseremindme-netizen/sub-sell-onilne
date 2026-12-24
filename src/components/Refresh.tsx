"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Asks for news now and then while the page is on screen, and straight away when someone comes back to it. What they typed stays. */
export function Refresh({ every, minutes = 90 }: { every: number; minutes?: number }) {
  const router = useRouter();
  useEffect(() => {
    const until = Date.now() + minutes * 60_000;
    let last = Date.now();
    const look = () => { if (document.hidden || Date.now() > until || Date.now() - last < 4000) return; last = Date.now(); router.refresh(); };
    const t = setInterval(look, every * 1000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", look); };
  }, [router, every, minutes]);
  return null;
}
