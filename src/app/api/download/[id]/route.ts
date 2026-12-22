import { eq, sql } from "drizzle-orm";
import { db, productFiles } from "@/db";
import { audit, getUser } from "@/lib/auth";
import { APP_URL } from "@/lib/env";
import { canDownload } from "@/lib/orders";
import { rateLimit } from "@/lib/ratelimit";
import { openFile } from "@/lib/storage";

/** Files live outside the web root. Every download re-checks that the customer still owns the product. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return Response.redirect(`${APP_URL}/login?next=/account/library`, 303);
  const id = Number((await params).id);
  const [f] = Number.isInteger(id) ? await db.select().from(productFiles).where(eq(productFiles.id, id)).limit(1) : [];
  if (!f || !(await canDownload(user.id, f.productId))) return new Response("Not found", { status: 404 });
  if (!(await rateLimit(`download:${user.id}`, 60, 3600))) return new Response("Too many downloads. Please try again later.", { status: 429 });
  const { stream, size } = await openFile(f.storedName);
  await db.update(productFiles).set({ downloads: sql`${productFiles.downloads} + 1` }).where(eq(productFiles.id, f.id));
  await audit(user, "file.download", f.name);
  return new Response(stream, {
    headers: {
      "content-type": "application/octet-stream", "content-length": String(size), "cache-control": "private, no-store",
      "content-disposition": `attachment; filename="${f.name.replace(/[^\w.\- ]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    },
  });
}
