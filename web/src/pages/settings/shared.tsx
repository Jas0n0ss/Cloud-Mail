import { CheckCircle2, XCircle } from 'lucide-react';
import { type ReactNode } from 'react';

export function Group({ title, desc, children, action }: { title: string; desc?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mb-7">
      <div className="mb-2.5 px-1">
        <div className="flex items-center justify-between gap-3">
          <h3 className="t-headline">{title}</h3>
          {action}
        </div>
        {desc && <p className="t-footnote mt-0.5 text-fg-2">{desc}</p>}
      </div>
      <div className="card rounded-2xl">{children}</div>
    </section>
  );
}

export function Row({ label, hint, children, first }: { label: ReactNode; hint?: ReactNode; children?: ReactNode; first?: boolean }) {
  return (
    // 控件放不下时换到下一行（手机上的分段选择器、多个按钮），不把说明文字挤成窄条
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 ${first ? '' : 'hairline-t'}`}>
      <div className="min-w-[12rem] flex-1">
        <div className="text-[13.5px]">{label}</div>
        {hint && <div className="t-footnote mt-0.5 text-fg-2">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export function Status({ ok }: { ok: boolean }) {
  return ok ? <CheckCircle2 size={15} className="text-success" /> : <XCircle size={15} className="text-fg-3" />;
}
