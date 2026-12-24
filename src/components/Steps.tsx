import { Check } from "lucide-react";
import type { Step } from "@/lib/steps";

const SAY = { done: "Done: ", now: "Now: ", next: "Next: " };
/** Where an order is. A column on phones, a row where there is room. */
export const Steps = ({ steps }: { steps: Step[] }) => (
  <ol className="grid sm:auto-cols-fr sm:grid-flow-col">{steps.map((s, i) => (
    <li key={s.title} aria-current={s.state === "now" ? "step" : undefined} className="relative flex gap-3.5 pb-5 last:pb-0 sm:flex-col sm:gap-2.5 sm:pb-0 sm:pr-5">
      {i < steps.length - 1 && <span aria-hidden className={`absolute bottom-0 left-[.8rem] top-7 w-0.5 sm:bottom-auto sm:left-7 sm:right-0 sm:top-[.8rem] sm:h-0.5 sm:w-auto ${s.state === "done" ? "bg-good" : "bg-line"}`} />}
      <span aria-hidden className={`relative grid size-[1.7rem] shrink-0 place-items-center rounded-full ${s.state === "done" ? "bg-good text-surface" : s.state === "now" ? "bg-gold text-gold-ink" : "border-2 border-line bg-surface"}`}>{s.state === "done" ? <Check size={16} strokeWidth={3} /> : s.state === "now" && <span className="size-2.5 animate-pulse rounded-full bg-current motion-reduce:animate-none" />}</span>
      <span className="leading-snug"><span className="sr-only">{SAY[s.state]}</span><strong className={s.state === "next" ? "font-semibold text-muted" : ""}>{s.title}</strong>{s.text && <span className="block text-muted">{s.text}</span>}</span>
    </li>
  ))}</ol>
);
