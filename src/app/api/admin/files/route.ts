import { eq } from "drizzle-orm";
import { db, productFiles, products } from "@/db";
import { audit, getUser, sameOrigin } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { deleteStored, saveFile } from "@/lib/storage";

/** Streams the upload straight to disk, so large files never sit in memory. */
export async function POST(req: Request) {
  const user = await getUser();
  if (user?.role !== "admin" || !(await sameOrigin()) || (!user.totpEnabledAt && (await getSettings()).requireAdmin2fa)) return Response.json({ error: "Not allowed" }, { status: 403 });
  const url = new URL(req.url);
  const productId = Number(url.searchParams.get("product"));
  const name = (url.searchParams.get("name") || "").replace(/[\u0000-\u001f\\/]/g, "").trim().slice(0, 190);
  const [p] = productId ? await db.select({ id: products.id, name: products.name }).from(products).where(eq(products.id, productId)).limit(1) : [];
  if (!p || !name || !req.body) return Response.json({ error: "Choose a file." }, { status: 400 });
  let saved: { name: string; size: number } | null = null;
  try {
    saved = await saveFile(req.body);
    await db.insert(productFiles).values({ productId: p.id, name, storedName: saved.name, size: saved.size });
  } catch (e) {
    if (saved) await deleteStored("files", saved.name);
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
  await audit(user, "file.upload", `${p.name}: ${name}`);
  return Response.json({ ok: true });
}
