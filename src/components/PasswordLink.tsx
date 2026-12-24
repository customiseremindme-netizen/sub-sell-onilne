"use client";
import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { updateCustomer } from "@/actions/admin";
import { ActionForm, Submit } from "./ActionForm";
import { Copy } from "./Copy";

/** Helps a customer who cannot get an email, for example because they mistyped the address when they bought. */
export function PasswordLink({ id, name, phone, store }: { id: number; name: string; phone: string | null; store: string }) {
  const [url, set] = useState("");
  return (
    <div className="grid gap-3">
      <ActionForm action={updateCustomer} hideMessage={Boolean(url)} confirm={`Make a password link for ${name}? Anyone with the link can open the account, so first check that you are talking to the right person.`} onOk={(s) => set(String(s.data?.url ?? ""))}>
        <input type="hidden" name="id" value={id} /><input type="hidden" name="do" value="link" /><Submit className="btn btn-line" busy="Making it…">{url ? "Make a new link" : "Make a password link"}</Submit>
      </ActionForm>
      {url && <div className="pop grid gap-3 rounded-xl bg-tint p-4"><p>Send this only to {name}. It works once, for 24 hours.</p><code className="break-all">{url}</code><p className="flex flex-wrap gap-2"><Copy text={url} label="Copy link" />{phone && <a href={`https://wa.me/${phone}?text=${encodeURIComponent(`Hi ${name}, this is ${store}. Use this link to choose a new password. It works once, for 24 hours: ${url}`)}`} target="_blank" rel="noopener" className="btn btn-line btn-sm"><MessageCircle size={17} />Send on WhatsApp</a>}</p></div>}
    </div>
  );
}
