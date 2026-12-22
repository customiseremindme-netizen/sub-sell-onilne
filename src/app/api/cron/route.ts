import { safeEqual } from "@/lib/crypto";
import { runJobs } from "@/lib/jobs";

export const dynamic = "force-dynamic";

/** For an external scheduler: curl -H "Authorization: Bearer $CRON_SECRET" https://your-domain/api/cron */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET || "";
  if (secret.length < 24 || !safeEqual(req.headers.get("authorization") || "", `Bearer ${secret}`)) return new Response("Unauthorized", { status: 401 });
  const r = await runJobs();
  return Response.json(r, { status: r.ok ? 200 : 500 });
}
