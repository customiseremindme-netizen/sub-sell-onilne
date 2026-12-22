import type { ReactNode } from "react";

/** Small Markdown subset (headings, lists, bold, links) rendered to React elements, never to raw HTML. */
function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g).map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
    const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(p);
    if (m && /^(https?:\/\/|mailto:|tel:|\/(?!\/))/.test(m[2]!)) return <a key={i} href={m[2]} className="link" rel="noopener">{m[1]}</a>;
    return m ? m[1] : p;
  });
}
export function Markdown({ text }: { text: string }) {
  const out: ReactNode[] = [];
  for (const [i, b] of text.replace(/\r/g, "").split(/\n{2,}/).entries()) {
    const block = b.trim();
    if (!block) continue;
    const lines = block.split("\n");
    if (block.startsWith("### ")) out.push(<h3 key={i}>{inline(block.slice(4))}</h3>);
    else if (block.startsWith("## ")) out.push(<h2 key={i}>{inline(block.slice(3))}</h2>);
    else if (lines.every((l) => /^[-*] /.test(l))) out.push(<ul key={i}>{lines.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul>);
    else if (lines.every((l) => /^\d+\. /.test(l))) out.push(<ol key={i}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\d+\. /, ""))}</li>)}</ol>);
    else out.push(<p key={i}>{lines.flatMap((l, j) => (j ? [<br key={"b" + j} />, ...inline(l)] : inline(l)))}</p>);
  }
  return <div className="prose-page">{out}</div>;
}
