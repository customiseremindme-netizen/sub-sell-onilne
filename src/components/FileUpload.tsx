"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

/** Sends the file with a progress bar. XMLHttpRequest is used because fetch cannot report upload progress. */
export function FileUpload({ productId }: { productId: number }) {
  const [pct, setPct] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const send = (file: File) => {
    const x = new XMLHttpRequest();
    x.open("POST", `/api/admin/files?product=${productId}&name=${encodeURIComponent(file.name)}`);
    x.setRequestHeader("Content-Type", "application/octet-stream");
    x.upload.onprogress = (e) => e.lengthComputable && setPct(Math.round((e.loaded / e.total) * 100));
    x.onloadend = () => {
      setPct(null);
      let error = "The upload did not finish. Please try again.";
      try { error = JSON.parse(x.responseText).error ?? ""; } catch { /* not JSON: keep the message */ }
      setMsg(x.status === 200 ? { ok: true, text: `${file.name} uploaded.` } : { ok: false, text: error });
      if (ref.current) ref.current.value = "";
      router.refresh();
    };
    setMsg(null); setPct(0); x.send(file);
  };
  return (
    <div>
      <label className="block cursor-pointer rounded-xl border-2 border-dashed border-line p-5 text-center hover:border-brand" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && pct === null) send(f); }}>
        <strong className="link">Choose a file</strong> or drop it here<span className="block text-muted">Any type, up to 1 GB. Zip folders first.</span>
        <input ref={ref} type="file" className="sr-only" disabled={pct !== null} onChange={(e) => e.target.files?.[0] && send(e.target.files[0])} />
      </label>
      {pct !== null && <div className="mt-3"><progress value={pct} max={100} aria-label="Upload" className="h-2 w-full accent-[var(--brand)]" /><p className="num text-muted">{pct === 100 ? "Saving…" : `${pct}%`}</p></div>}
      <p aria-live="polite" className={msg?.ok ? "mt-2 text-good" : "mt-2 text-bad"}>{msg?.text}</p>
    </div>
  );
}
