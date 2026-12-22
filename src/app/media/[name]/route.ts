import { readImage } from "@/lib/storage";

export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  try {
    const img = await readImage((await params).name);
    return new Response(new Uint8Array(img), { headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable" } });
  } catch { return new Response("Not found", { status: 404 }); }
}
