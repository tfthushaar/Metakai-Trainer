import { AlertTriangle, CircleAlert, CircleCheck, Info, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

import { initials } from '../lib/format';
import type { Severity } from '../lib/flags';
import type { Branding } from '../lib/types';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({ variant = 'primary', size, block, icon: Icon, loading, children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm'; block?: boolean; icon?: LucideIcon; loading?: boolean }) {
  return (
    <button className={`btn ${variant} ${size ?? ''} ${block ? 'block' : ''} ${className}`} disabled={loading || rest.disabled} {...rest}>
      {loading ? <span className="spinner" style={{ width: 16, height: 16, borderTopColor: 'currentColor' }} /> : Icon ? <Icon size={size === 'sm' ? 16 : 18} /> : null}
      {children}
    </button>
  );
}

export function IconButton({ label, icon: Icon, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: LucideIcon }) {
  return (
    <button className="icon-btn" aria-label={label} title={label} {...rest}>
      <Icon size={18} />
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="hint">{hint}</small>}
    </label>
  );
}

export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input className="input" {...p} />;
export const TextArea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className="input" {...p} />;
export const Select = ({ children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select className="input" {...p}>
    {children}
  </select>
);

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" disabled={disabled} onClick={() => onChange(!checked)} />;
}

export function SwitchRow({ title, detail, checked, onChange, disabled }: { title: string; detail?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="row" style={{ padding: '10px 0' }}>
      <div className="grow">
        <div className="strong">{title}</div>
        {detail && <div className="small muted">{detail}</div>}
      </div>
      <Switch checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </div>
  );
}

export function Chips<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" className="chip" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ value, tabs, onChange }: { value: T; tabs: { id: T; label: string; count?: number }[]; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}>
          {t.label}
          {t.count ? <span className="count-pill" style={{ marginLeft: 6 }}>{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Card({ title, action, children, flush, className = '' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={`card ${flush ? 'flush' : ''} ${className}`}>
      {(title || action) && (
        <div className="card-head" style={flush ? { padding: 'var(--pad) var(--pad) 0' } : undefined}>
          {typeof title === 'string' ? <h2>{title}</h2> : title}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, delta }: { label: string; value: ReactNode; delta?: ReactNode }) {
  return (
    <div className="card stat">
      <span className="label">{label}</span>
      <span className="value tabular">{value}</span>
      {delta != null && <span className="delta">{delta}</span>}
    </div>
  );
}

/** States are told apart by their icon and words, in black and white. */
const SEVERITY: Record<Severity | 'good' | 'info', { color: string; icon: LucideIcon }> = {
  critical: { color: 'var(--text)', icon: CircleAlert },
  serious: { color: 'var(--text)', icon: AlertTriangle },
  warning: { color: 'var(--text-2)', icon: AlertTriangle },
  good: { color: 'var(--text-2)', icon: CircleCheck },
  info: { color: 'var(--text-3)', icon: Info },
};

/** A state shown with its colour, an icon and words, never colour alone. */
export function StatusBadge({ severity, children }: { severity: Severity | 'good' | 'info'; children: ReactNode }) {
  const s = SEVERITY[severity];
  return (
    <span className="badge">
      <s.icon size={13} color={s.color} aria-hidden />
      {children}
    </span>
  );
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden>
      {initials(name)}
    </span>
  );
}

/** A gym's own logo, when it has uploaded one. Without one the gym is shown by its name alone. */
export function GymLogo({ name, branding, size = 40 }: { name: string; branding?: Branding; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (!branding?.logo_url || broken) return null;
  return (
    <span className="logo" style={{ width: size, height: size, borderRadius: size * 0.22 }}>
      <img src={branding.logo_url} alt={`${name} logo`} onError={() => setBroken(true)} style={{ objectFit: 'contain' }} />
    </span>
  );
}

export const Spinner = () => <span className="spinner" role="status" aria-label="Loading" />;

/** The loading picture: a barbell having its plates loaded, then lifted. */
export function Barbell() {
  return (
    <svg className="barbell" viewBox="0 0 120 48" role="img" aria-label="Loading">
      <g className="lift" fill="currentColor">
        <rect x="6" y="23" width="108" height="2" rx="1" />
        <rect x="41" y="19" width="2" height="10" rx="1" />
        <rect x="77" y="19" width="2" height="10" rx="1" />
        <rect className="plate p1" x="34" y="10" width="5" height="28" rx="1.5" />
        <rect className="plate p1" x="81" y="10" width="5" height="28" rx="1.5" />
        <rect className="plate p2" x="27.5" y="13" width="5" height="22" rx="1.5" />
        <rect className="plate p2" x="87.5" y="13" width="5" height="22" rx="1.5" />
        <rect className="plate p3" x="21.5" y="16" width="4" height="16" rx="1.5" />
        <rect className="plate p3" x="94.5" y="16" width="4" height="16" rx="1.5" />
      </g>
    </svg>
  );
}

export const Loading = () => (
  <div className="center" role="status">
    <Barbell />
  </div>
);

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p className="small">{children}</p>}
      {action}
    </div>
  );
}

export function PageHead({ eyebrow, title, actions }: { eyebrow?: string; title: string; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div className="grow">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
      </div>
      {actions && <div className="row wrap">{actions}</div>}
    </header>
  );
}

/** A dialog; on phones it rises from the bottom like a sheet. */
export function Modal({ open, title, onClose, children, wide }: { open: boolean; title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={`modal ${wide ? 'wide' : ''}`} onClose={onClose} onCancel={onClose} aria-label={title}>
      {open && (
        <>
          <div className="modal-head">
            <h2>{title}</h2>
            <IconButton label="Close" icon={X} onClick={onClose} />
          </div>
          <div className="modal-body">{children}</div>
        </>
      )}
    </dialog>
  );
}

/* ---------- toasts ---------- */
let toastText: string | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
const toastListeners = new Set<() => void>();
export function toast(text: string) {
  toastText = text;
  toastListeners.forEach((l) => l());
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastText = null;
    toastListeners.forEach((l) => l());
  }, 3600);
}
export function ToastHost() {
  const text = useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toastText,
  );
  return text ? (
    <div className="toast" role="status" aria-live="polite">
      {text}
    </div>
  ) : null;
}

/* ---------- confirm ---------- */
interface Ask {
  title: string;
  body: string;
  confirm: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}
let ask: Ask | null = null;
const askListeners = new Set<() => void>();
const setAsk = (a: Ask | null) => {
  ask = a;
  askListeners.forEach((l) => l());
};
/** Asks before something that can't be undone. */
export const confirmAction = (title: string, body: string, confirm: string, danger = true) => new Promise<boolean>((resolve) => setAsk({ title, body, confirm, danger, resolve }));
export function ConfirmHost() {
  const a = useSyncExternalStore(
    (l) => {
      askListeners.add(l);
      return () => askListeners.delete(l);
    },
    () => ask,
  );
  const close = (ok: boolean) => {
    a?.resolve(ok);
    setAsk(null);
  };
  return (
    <Modal open={a != null} title={a?.title ?? ''} onClose={() => close(false)}>
      <p className="muted" style={{ marginTop: 0 }}>
        {a?.body}
      </p>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Button variant="secondary" onClick={() => close(false)}>
          Cancel
        </Button>
        <Button variant={a?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
          {a?.confirm}
        </Button>
      </div>
    </Modal>
  );
}

/** Runs an action, shows a toast with its result or error, and tracks whether it is running. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, task: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    try {
      await task();
      if (done) toast(done);
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Something went wrong.');
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}
