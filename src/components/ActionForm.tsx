"use client";
import { createContext, startTransition, useActionState, useContext, useEffect, useId, useRef, type ReactNode } from "react";
import type { FormAction, FormState } from "@/lib/form";

const Ctx = createContext<{ state: FormState; pending: boolean }>({ state: null, pending: false });
export const useForm = () => useContext(Ctx);

/** Form bound to a server action. Keeps what was typed when there is an error, and works without JavaScript. */
export function ActionForm({ action, children, className, resetOnOk, confirm, hideMessage, onOk }: {
  action: FormAction; children: ReactNode; className?: string; resetOnOk?: boolean; confirm?: string; hideMessage?: boolean; onOk?: (s: NonNullable<FormState>) => void;
}) {
  const [state, dispatch, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) { if (resetOnOk) ref.current?.reset(); onOk?.(state); }
    else if (state?.error) ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  return (
    <Ctx.Provider value={{ state, pending }}>
      <form ref={ref} action={dispatch} className={className} noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (pending || (confirm && !window.confirm(confirm))) return;
          const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
          startTransition(() => dispatch(fd));
        }}>
        {children}
        {!hideMessage && <div aria-live="polite">{state?.error ? <p className="pop mt-3 rounded-xl bg-bad-bg px-4 py-3 text-bad">{state.error}</p> : state?.ok && state.message ? <p className="pop mt-3 rounded-xl bg-good-bg px-4 py-3 text-good">{state.message}</p> : null}</div>}
      </form>
    </Ctx.Provider>
  );
}

export function Submit({ children, className = "btn btn-gold", name, value, busy = "Please wait…", disabled }: { children: ReactNode; className?: string; name?: string; value?: string; busy?: ReactNode; disabled?: boolean }) {
  const { pending } = useForm();
  return <button type="submit" name={name} value={value} disabled={pending || disabled} aria-busy={pending} className={className}>{pending ? busy : children}</button>;
}

type FieldProps = { name: string; label: ReactNode; hint?: ReactNode; as?: "input" | "textarea" | "select"; children?: ReactNode; wrap?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "children" | "name"> & { rows?: number };
export function Field({ name, label, hint, as = "input", children, wrap, className = "", ...rest }: FieldProps) {
  const id = useId();
  const error = useForm().state?.fields?.[name];
  const Tag = as as "input";
  return (
    <div className={wrap}>
      <label htmlFor={id} className="label">{label}</label>
      <Tag id={id} name={name} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? id + "d" : undefined} className={`field ${className}`} {...rest}>{as === "select" ? children : undefined}</Tag>
      {(error || hint) && <p id={id + "d"} className={`mt-1 text-[.975rem] ${error ? "font-semibold text-bad" : "text-muted"}`}>{error || hint}</p>}
    </div>
  );
}
export function Check({ name, children, defaultChecked, onChange, checked }: { name: string; children: ReactNode; defaultChecked?: boolean; checked?: boolean; onChange?: (v: boolean) => void }) {
  const error = useForm().state?.fields?.[name];
  return (
    <div>
      <label className="flex items-start gap-3"><input type="checkbox" name={name} defaultChecked={defaultChecked} checked={checked} onChange={onChange ? (e) => onChange(e.target.checked) : undefined} aria-invalid={error ? true : undefined} className="mt-1 size-5 shrink-0 accent-[var(--brand)]" /><span>{children}</span></label>
      {error && <p className="mt-1 font-semibold text-bad">{error}</p>}
    </div>
  );
}
