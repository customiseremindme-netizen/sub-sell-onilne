import { searchIndex } from "@/lib/catalog";

export const dynamic = "force-dynamic";

/** Every plan on sale in a few words, loaded once when someone opens the search box. */
export async function GET() {
  return Response.json(await searchIndex(), { headers: { "cache-control": "public, max-age=120, stale-while-revalidate=600" } });
}
