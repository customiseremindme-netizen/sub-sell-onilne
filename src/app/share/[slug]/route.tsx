import { readFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import type { ReactNode } from "react";
import sharp from "sharp";
import { colours, fitName, shapeOf } from "@/components/Art";
import { TICK, TICKET } from "@/components/Logo";
import { getProduct, listProducts } from "@/lib/catalog";
import { rupees } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { PICTURE, pictureText } from "@/lib/share";
import { readImage } from "@/lib/storage";

/*
 * The picture that WhatsApp, Instagram and others show when someone shares a link: the product's card with its price.
 * "_shop" is the picture for every other page. Product addresses never start with an underscore.
 */

const PAGE = "#130b1e", GOLD = "#ffb71b", INK = "#24143a";
const fonts = Promise.all([readFile(new URL("./bold.ttf", import.meta.url)), readFile(new URL("./text.ttf", import.meta.url))]);
fonts.catch(() => null); // reported by the request that needs them

const Logo = ({ size }: { size: number }) => <svg width={size} height={size} viewBox="0 0 64 64"><path fill={GOLD} d={TICKET} /><path fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" d={TICK} /></svg>;
const Store = ({ name }: { name: string }) => <div style={{ display: "flex", alignItems: "center", gap: 16, background: PAGE, color: "#f8f3fe", borderRadius: 40, padding: "14px 30px 14px 20px", fontFamily: "Bold", fontSize: 40 }}><Logo size={46} />{name}</div>;

function Product(t: ReturnType<typeof pictureText> & { photo?: string }) {
  const [bg, fg] = colours(t.accent), W = 1128, { lines, size } = fitName(t.name, 17, 26);
  const notch = (side: "left" | "right") => <div style={{ position: "absolute", top: 246, [side]: -34, width: 68, height: 68, borderRadius: 34, background: PAGE }} />;
  return (
    <div style={{ display: "flex", ...PICTURE, background: PAGE, padding: 36 }}>
      <div style={{ position: "relative", display: "flex", flexDirection: "column", justifyContent: "space-between", width: W, height: 558, padding: "44px 78px 46px", borderRadius: 54, overflow: "hidden", background: bg, color: fg }}>
        {t.photo ? <img src={t.photo} alt="" width={W} height={558} style={{ position: "absolute", left: 0, top: 0, objectFit: "cover" }} /> : <svg width="540" height="540" viewBox="0 0 100 100" style={{ position: "absolute", right: -56, bottom: -92, opacity: .22, color: fg }}>{shapeOf(t.type, t.cat)}</svg>}
        {t.photo ? <div style={{ display: "flex" }} /> : <div style={{ display: "flex", flexDirection: "column", fontFamily: "Bold", fontSize: (size * W) / 100, lineHeight: 1, letterSpacing: "-.02em" }}>{lines.map((l, i) => <div key={i} style={{ display: "flex", whiteSpace: "nowrap" }}>{l}</div>)}</div>}
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", ...(t.photo ? { background: bg, borderRadius: 34, padding: "14px 32px 20px", marginLeft: -26, marginBottom: -14 } : {}) }}>
            <div style={{ display: "flex", alignItems: "flex-end", fontFamily: "Bold", fontSize: 118, lineHeight: 1, letterSpacing: "-.02em" }}>{t.from && <span style={{ fontFamily: "Text", fontSize: 44, letterSpacing: 0, marginRight: 16, marginBottom: 12 }}>from</span>}{t.price}{t.was && <span style={{ fontFamily: "Text", fontSize: 50, letterSpacing: 0, marginLeft: 26, marginBottom: 12, textDecoration: "line-through", opacity: .75 }}>{t.was}</span>}</div>
            {t.term && <div style={{ display: "flex", fontFamily: "Text", fontSize: 42, marginTop: 4 }}>{`for ${t.term}`}</div>}
          </div>
          <Store name={t.store} />
        </div>
        {notch("left")}{notch("right")}
      </div>
    </div>
  );
}

function Shop({ store, title, cards }: { store: string; title: string; cards: { name: string; accent: string; price: string }[] }) {
  const { lines, size } = fitName(title, 15, 46);
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", ...PICTURE, background: PAGE, color: "#f8f3fe", padding: "0 64px" }}>
      <div style={{ display: "flex", flexDirection: "column", width: 600 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontFamily: "Bold", fontSize: 50 }}><Logo size={62} />{store}</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 40, fontFamily: "Bold", fontSize: size * 6.4, lineHeight: 1.02, letterSpacing: "-.02em" }}>{lines.map((l, i) => <div key={i} style={{ display: "flex", whiteSpace: "nowrap" }}>{l}</div>)}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", width: 430 }}>{cards.map((c, i) => {
        const [bg, fg] = colours(c.accent);
        const room = 336 - c.price.length * 24; // what the price leaves for the name
        return <div key={i} style={{ display: "flex", justifyContent: "space-between", height: i === cards.length - 1 ? 190 : 150, marginTop: i ? -34 : 0, padding: "24px 30px", borderRadius: 32, border: `5px solid ${PAGE}`, background: bg, color: fg, fontFamily: "Bold", whiteSpace: "nowrap" }}><div style={{ display: "block", width: room, fontSize: Math.max(26, Math.min(40, room / c.name.length / 0.64)), overflow: "hidden", textOverflow: "ellipsis" }}>{c.name}</div><div style={{ display: "flex", fontSize: 36 }}>{c.price}</div></div>;
      })}</div>
    </div>
  );
}

const made: Map<string, Uint8Array<ArrayBuffer>> = ((globalThis as unknown as { sharePictures?: Map<string, Uint8Array<ArrayBuffer>> }).sharePictures ??= new Map());
/** Drawing takes a moment of processor time, so each picture is drawn once and kept. */
async function draw(key: string, node: () => Promise<ReactNode> | ReactNode) {
  const have = made.get(key);
  if (have) return have;
  const [bold, text] = await fonts;
  const png = await new ImageResponse(<>{await node()}</>, { ...PICTURE, fonts: [{ name: "Bold", data: bold, weight: 700, style: "normal" }, { name: "Text", data: text, weight: 500, style: "normal" }] }).arrayBuffer();
  const small = new Uint8Array(await sharp(Buffer.from(png)).png({ palette: true, quality: 90, compressionLevel: 9 }).toBuffer());
  if (made.size >= 80) made.delete(made.keys().next().value!);
  made.set(key, small);
  return small;
}

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params, s = await getSettings();
  let png: Uint8Array<ArrayBuffer>;
  if (slug === "_shop") {
    const cards = (await listProducts({ limit: 40 })).filter((p) => p.type !== "membership" && !p.image).filter((p, i, a) => a.findIndex((x) => x.accent === p.accent) === i).slice(0, 4).map((p) => { const t = pictureText(p, s); return { name: t.name.split(",")[0]!, accent: t.accent, price: t.price }; });
    const shown = { store: pictureText({ name: "x", type: "key", accent: "plum", image: null, cat: null, variants: [{ name: "", pricePaise: 0, comparePaise: null, durationDays: null }] }, s).store, title: s.heroTitle, cards };
    png = await draw(JSON.stringify(shown), () => <Shop {...shown} />);
  } else {
    const p = await getProduct(slug);
    if (!p?.variants.length) return new Response("Not found", { status: 404 });
    const t = pictureText(p, s);
    png = await draw(JSON.stringify(t), async () => <Product {...t} photo={t.image ? await readImage(t.image).then((b) => sharp(b).resize(1128, 558, { fit: "cover" }).jpeg({ quality: 84 }).toBuffer()).then((b) => `data:image/jpeg;base64,${b.toString("base64")}`).catch(() => undefined) : undefined} />);
  }
  const lasting = new URL(request.url).searchParams.has("v");
  return new Response(png, { headers: { "content-type": "image/png", "cache-control": lasting ? "public, max-age=31536000, immutable" : "public, max-age=86400" } });
}
