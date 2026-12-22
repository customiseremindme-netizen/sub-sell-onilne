export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.INTERNAL_CRON === "false") return;
  const g = globalThis as unknown as { cron?: NodeJS.Timeout };
  if (g.cron) return;
  const { runJobs } = await import("./lib/jobs");
  const tick = () => runJobs().catch((e) => console.error("jobs", e));
  setTimeout(tick, 20_000).unref();
  g.cron = setInterval(tick, 5 * 60_000);
  g.cron.unref();
}
