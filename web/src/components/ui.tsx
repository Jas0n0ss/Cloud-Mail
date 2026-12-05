import { Check, Loader2, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { avatarColor, initials } from '../lib/format';
import type { Address } from '../lib/types';

// ---------------- Toast ----------------
type ToastKind = 'info' | 'success' | 'error';
interface ToastItem {
  id: number;
  text: string;
  kind: ToastKind;
  action?: { label: string; run: () => void; /** 显示时长（毫秒） */ ms?: number };
}
const ToastCtx = createContext<(text: string, kind?: ToastKind, action?: ToastItem['action']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, kind: ToastKind = 'info', action?: ToastItem['action']) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s.slice(-3), { id, text, kind, action }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), action?.ms ?? (kind === 'error' ? 6000 : 3500));
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[100] flex -translate-x-1/2 flex-col items-center gap-2" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="elevated anim-pop pointer-events-auto flex items-center gap-3 rounded-full px-4 py-2 text-[13px]">
            <span className={t.kind === 'error' ? 'text-danger' : t.kind === 'success' ? 'text-success' : 'text-fg'}>{t.kind === 'success' && <Check size={14} className="mr-1 inline" />}{t.text}</span>
            {t.action && (
              <button className="font-semibold text-accent" onClick={() => { t.action!.run(); setItems((s) => s.filter((x) => x.id !== t.id)); }}>
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------------- Modal ----------------
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  width = 520,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [open, onClose]);
  if (!open) return null;
  // 渲染到 body，避免被带动画 / transform 的父元素裁剪
  return createPortal(
    <div className="anim-fade fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 dark:bg-black/50" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="elevated anim-pop flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-2xl" style={{ maxWidth: width }} role="dialog" aria-modal="true">
        {title !== undefined && (
          <div className="hairline-b flex items-center justify-between px-5 py-3.5">
            <div className="t-headline">{title}</div>
            <button className="icon-btn" onClick={onClose} aria-label="关闭">
              <X size={16} />
            </button>
          </div>
        )}
        <div className="scroll flex-1 px-5 py-4">{children}</div>
        {footer && <div className="hairline-t flex justify-end gap-2 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ---------------- Menu ----------------
export function Menu({ trigger, children, align = 'left', width = 220 }: { trigger: (open: boolean) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; width?: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  // 手机等窄屏上菜单可能伸出屏幕：打开后测量，超出多少就往回挪多少
  useLayoutEffect(() => {
    const el = pop.current;
    if (!open || !el) return;
    el.style.translate = '';
    const r = el.getBoundingClientRect();
    const shift = r.right > innerWidth - 8 ? innerWidth - 8 - r.right : r.left < 8 ? 8 - r.left : 0;
    if (shift) el.style.translate = `${shift}px 0`;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', on);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', on);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <div onClick={() => setOpen((o) => !o)}>{trigger(open)}</div>
      {open && (
        <div ref={pop} className={`elevated anim-pop scroll absolute z-40 mt-1.5 max-h-[75vh] overflow-y-auto rounded-xl p-1.5 ${align === 'right' ? 'right-0' : 'left-0'}`} style={{ width, maxWidth: 'calc(100vw - 16px)' }}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ icon, children, onClick, danger, hint }: { icon?: ReactNode; children: ReactNode; onClick: () => void; danger?: boolean; hint?: ReactNode }) {
  return (
    <button
      className={`flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] hover:bg-accent hover:text-white ${danger ? 'text-danger' : 'text-fg'}`}
      onClick={onClick}
    >
      {icon && <span className="flex w-4 justify-center opacity-80">{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
      {hint && <span className="t-caption opacity-60">{hint}</span>}
    </button>
  );
}

/** 可展开的子菜单（点击展开，桌面与触屏一致） */
export function SubMenu({ icon, label, children }: { icon?: ReactNode; label: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        className="flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-fg hover:bg-hover"
        onClick={(e) => (e.stopPropagation(), setOpen((v) => !v))}
        aria-expanded={open}
      >
        <span className="flex w-4 justify-center opacity-80">{icon}</span>
        <span className="flex-1 truncate">{label}</span>
        <span className={`opacity-50 transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
      </button>
      {open && <div className="ml-4 border-l border-line pl-1.5">{children}</div>}
    </div>
  );
}

export function MenuSep() {
  return <div className="hairline-b mx-2 my-1" />;
}

// ---------------- 其他 ----------------
export function Avatar({ addr, size = 32 }: { addr: Address | string; size?: number }) {
  const seed = typeof addr === 'string' ? addr : addr.address;
  return (
    <div
      className="flex flex-none select-none items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(180deg, ${avatarColor(seed)}cc, ${avatarColor(seed)})` }}
      aria-hidden
    >
      {initials(addr)}
    </div>
  );
}

export function Spinner({ size = 16, className = '' }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={`animate-spin text-fg-2 ${className}`} />;
}

export function Empty({ icon, title, hint, children, className = 'h-full' }: { icon?: ReactNode; title: string; hint?: string; children?: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-2 p-8 text-center ${className}`}>
      {icon && <div className="mb-1 text-fg-3">{icon}</div>}
      <div className="t-headline text-fg-2">{title}</div>
      {hint && <div className="t-footnote max-w-xs text-fg-3">{hint}</div>}
      {children}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />;
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} title={o.title} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="mb-3.5 block">
      <div className="t-footnote mb-1.5 font-medium text-fg-2">{label}</div>
      {children}
      {hint && <div className="t-caption mt-1 text-fg-3">{hint}</div>}
    </label>
  );
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    fn()
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1), setData };
}
