import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { Address } from '../lib/types';
import { Avatar } from './ui';

interface Contact {
  id: string;
  name: string;
  email: string;
  company: string;
}

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function parse(raw: string): Address[] {
  return raw
    .split(/[,;，；\n]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const m = p.match(/^(.*)<([^>]+)>$/);
      return m ? { name: m[1].trim().replace(/^"|"$/g, ''), address: m[2].trim().toLowerCase() } : { name: '', address: p.toLowerCase() };
    });
}

/** 收件人标签输入：回车 / 逗号 / 失焦生成标签，支持通讯录联想 */
export default function TagInput({ label, value, onChange, autoFocus }: { label: string; value: Address[]; onChange: (v: Address[]) => void; autoFocus?: boolean }) {
  const [text, setText] = useState('');
  const [suggest, setSuggest] = useState<Contact[]>([]);
  const [hi, setHi] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = text.trim();
    if (!q) return setSuggest([]);
    const t = setTimeout(() => {
      api
        .get<{ contacts: Contact[] }>(`/contacts?q=${encodeURIComponent(q)}&limit=6`)
        .then((r) => {
          setSuggest(r.contacts.filter((c) => !value.some((v) => v.address === c.email)));
          setHi(0);
        })
        .catch(() => {});
    }, 150);
    return () => clearTimeout(t);
  }, [text, value]);

  function commit(raw = text) {
    const add = parse(raw).filter((a) => !value.some((v) => v.address === a.address));
    if (add.length) onChange([...value, ...add]);
    setText('');
    setSuggest([]);
  }

  function pick(c: Contact) {
    onChange([...value, { name: c.name, address: c.email }]);
    setText('');
    setSuggest([]);
    inputRef.current?.focus();
  }

  return (
    <div className="hairline-b relative flex min-h-[40px] items-center gap-2 px-4" onClick={() => inputRef.current?.focus()}>
      <span className="t-footnote w-12 flex-none text-fg-3">{label}</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1 py-1.5">
        {value.map((a) => (
          <span
            key={a.address}
            className={`inline-flex h-6 items-center gap-1 rounded-full pl-2.5 pr-1 text-[12.5px] ${EMAIL_RE.test(a.address) ? 'bg-accent-soft text-accent' : 'bg-danger/12 text-danger'}`}
            title={a.address}
          >
            {a.name || a.address}
            <button
              className="flex h-4 w-4 items-center justify-center rounded-full hover:bg-black/10"
              onClick={(e) => (e.stopPropagation(), onChange(value.filter((v) => v.address !== a.address)))}
              aria-label={`移除 ${a.address}`}
            >
              <X size={11} />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          className="h-7 min-w-[140px] flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-fg-3"
          value={text}
          aria-label={label}
          onChange={(e) => {
            const v = e.target.value;
            if (/[,;，；]$/.test(v)) commit(v.slice(0, -1));
            else setText(v);
          }}
          onKeyDown={(e) => {
            if (suggest.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault();
              setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + suggest.length) % suggest.length);
            } else if (e.key === 'Enter' || e.key === 'Tab') {
              if (suggest.length && text) {
                e.preventDefault();
                pick(suggest[hi]);
              } else if (text.trim()) {
                e.preventDefault();
                commit();
              }
            } else if (e.key === 'Backspace' && !text && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => setTimeout(() => text.trim() && commit(), 150)}
          onPaste={(e) => {
            const t = e.clipboardData.getData('text');
            if (/[,;\n]/.test(t)) {
              e.preventDefault();
              commit(t.replace(/\n/g, ','));
            }
          }}
        />
      </div>
      {suggest.length > 0 && (
        <div className="elevated anim-pop absolute left-14 top-full z-30 mt-1 w-80 rounded-xl p-1.5">
          {suggest.map((c, i) => (
            <button
              key={c.id}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left ${i === hi ? 'bg-accent text-white' : 'hover:bg-hover'}`}
              onMouseDown={(e) => (e.preventDefault(), pick(c))}
            >
              <Avatar addr={{ name: c.name, address: c.email }} size={24} />
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium">{c.name || c.email}</div>
                <div className={`t-caption truncate ${i === hi ? 'text-white/80' : 'text-fg-2'}`}>
                  {c.email}
                  {c.company && ` · ${c.company}`}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
