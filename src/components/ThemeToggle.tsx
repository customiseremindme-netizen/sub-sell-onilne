"use client";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const flip = () => {
    const el = document.documentElement;
    const next = el.dataset.theme === "dark" ? "light" : "dark";
    el.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(el).getPropertyValue("--page").trim());
    document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <button type="button" onClick={flip} aria-label="Switch between light and dark" className={`grid size-11 place-items-center rounded-xl hover:bg-tint ${className}`}>
      <Sun size={20} className="theme-sun" /><Moon size={20} className="theme-moon" />
    </button>
  );
}
