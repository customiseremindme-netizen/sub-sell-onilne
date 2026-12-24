import sharp from "sharp";
import { TICK, TICKET } from "@/components/Logo";

export const dynamic = "force-static";
export const dynamicParams = false;

/** The logo on a full square. `scale` leaves the margin that phones cut into a circle. */
const app = (scale: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="#4b1d7a" d="M0 0h64v64H0z"/><g transform="translate(32 32) scale(${scale}) translate(-32 -32)"><path fill="#ffb71b" d="${TICKET}"/><path fill="none" stroke="#4b1d7a" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" d="${TICK}"/></g></svg>`;
/** Android colours this one itself, so it is a plain white shape with the tick cut out. */
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><mask id="m"><path fill="#fff" d="M0 0h64v64H0z"/><path fill="none" stroke="#000" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" d="${TICK}"/></mask><path fill="#fff" mask="url(#m)" d="${TICKET}"/></svg>`;
const ICONS: Record<string, [string, number]> = { "192.png": [app(.78), 192], "512.png": [app(.78), 512], "maskable.png": [app(.62), 512], "badge.png": [badge, 96] };

export const generateStaticParams = () => Object.keys(ICONS).map((name) => ({ name }));
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const [svg, size] = ICONS[(await params).name]!;
  const png = await sharp(Buffer.from(svg), { density: (72 * size) / 64 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=604800" } });
}
