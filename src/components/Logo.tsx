import Link from "@/components/Link";

export function Logo({ name, href = "/" }: { name: string; href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 text-[1.35rem] font-bold" style={{ fontStretch: "115%" }}>
      <svg viewBox="0 0 64 64" className="size-8 shrink-0" aria-hidden><path fill="var(--logo)" d="M12 10h40a8 8 0 0 1 8 8v7a7 7 0 0 0 0 14v7a8 8 0 0 1-8 8H12a8 8 0 0 1-8-8v-7a7 7 0 0 0 0-14v-7a8 8 0 0 1 8-8z" /><path fill="none" stroke="var(--logo-tick)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" d="m21 33 8 8 15-17" /></svg>
      <span className="whitespace-nowrap">{name}</span>
    </Link>
  );
}
