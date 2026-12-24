import type { Metadata } from "next";
import Link from "@/components/Link";
import { whatsappLink } from "@/components/Shell";
import { Track } from "@/components/Track";
import { emailWorks } from "@/lib/connect";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Find your order", robots: { index: false } };
export default async function FindOrder() {
  const [s, mail] = await Promise.all([getSettings(), emailWorks()]);
  return (
    <div className="wrap max-w-xl pt-9 lg:pt-14">
      <h1 className="text-[clamp(2rem,5vw,3rem)]">Find your order</h1>
      <p className="mb-6 mt-3 text-[1.15rem] text-muted">See how an order is doing without signing in. Have a password? <Link className="link" href="/login?next=/account/orders">Sign in to see all your orders</Link></p>
      <Track chat={whatsappLink(s, "Hi, I have a question about my order")} mail={mail} />
    </div>
  );
}
