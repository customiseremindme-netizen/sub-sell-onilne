import type { ReactNode } from "react";

export function AuthCard({ title, intro, children, foot }: { title: string; intro?: ReactNode; children: ReactNode; foot?: ReactNode }) {
  return (
    <>
      <div className="p-6 pb-5 sm:p-8 sm:pb-6"><h1 className="text-[1.9rem]">{title}</h1>{intro && <p className="mt-2 text-muted">{intro}</p>}<div className="mt-5">{children}</div></div>
      {foot && <><div className="border-t border-line" /><p className="px-6 py-5 text-center sm:px-8">{foot}</p></>}
    </>
  );
}
