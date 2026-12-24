import { MessageCircle } from "lucide-react";
import Link from "@/components/Link";

/** Shown instead of a form nobody can finish while the shop has no way to take payments. `chat` is a WhatsApp link, or empty. */
export const NotOpen = ({ chat }: { chat: string }) => (
  <div className="grid gap-3">
    <div className="rounded-xl bg-warn-bg px-4 py-3 text-warn"><strong className="block">We are not taking payments yet</strong>Your cart is saved in this browser for 30 days. {chat ? "Send it to us on WhatsApp and we will tell you how to order." : "Write to us and we will tell you when we open."}</div>
    {chat ? <a href={chat} target="_blank" rel="noopener" className="btn btn-gold !min-h-13 text-lg"><MessageCircle size={20} />Send my cart on WhatsApp</a> : <Link href="/support?topic=other&when=open" className="btn btn-gold !min-h-13 text-lg">Write to us</Link>}
  </div>
);
