import { Contact as ContactIcon, Pencil, Plus, Search, Send, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Avatar, Empty, Field, Modal, Spinner, useToast } from '../components/ui';
import { api } from '../lib/api';
import { formatTime } from '../lib/format';
import { useApp } from '../lib/store';

interface Contact {
  id: string;
  name: string;
  email: string;
  company: string;
  notes: string;
  tags: string[];
  interaction_count: number;
  last_interaction_at: number | null;
}

const EMPTY = { name: '', email: '', company: '', notes: '', tags: '' };

export default function Contacts() {
  const { openComposer } = useApp();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [list, setList] = useState<Contact[] | null>(null);
  const [editing, setEditing] = useState<(typeof EMPTY & { id?: string }) | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .get<{ contacts: Contact[] }>(`/contacts?q=${encodeURIComponent(q.trim())}&limit=500`)
        .then((r) => setList(r.contacts))
        .catch((e) => toast(e.message, 'error'));
    }, 200);
    return () => clearTimeout(t);
  }, [q, tick, toast]);

  async function save() {
    if (!editing) return;
    const body = { ...editing, tags: editing.tags.split(/[,，]/).map((s) => s.trim()).filter(Boolean) };
    try {
      if (editing.id) await api.patch(`/contacts/${editing.id}`, body);
      else await api.post('/contacts', body);
      toast('联系人已保存', 'success');
      setEditing(null);
      setTick((t) => t + 1);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="glass hairline-b flex items-center gap-3 px-6 py-3.5 pl-12 md:pl-6">
        <div className="flex-1">
          <h2 className="t-title">通讯录</h2>
          <div className="t-caption text-fg-3">收发邮件时自动记录联系人与交互频率</div>
        </div>
        <label className="relative hidden w-64 sm:block">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-3" />
          <input className="input !h-8 !pl-8" placeholder="搜索姓名、邮箱、公司、标签" value={q} onChange={(e) => setQ(e.target.value)} aria-label="搜索联系人" />
        </label>
        <button className="btn btn-primary" onClick={() => setEditing({ ...EMPTY })}>
          <Plus size={15} /> 新建
        </button>
      </header>
      <div className="scroll min-h-0 flex-1 p-4 md:p-6">
        {!list ? (
          <div className="flex justify-center p-10">
            <Spinner />
          </div>
        ) : !list.length ? (
          <Empty icon={<ContactIcon size={40} strokeWidth={1.2} />} title="暂无联系人" hint="收发邮件后会自动出现在这里，也可以手动新建" />
        ) : (
          <div className="card overflow-hidden rounded-2xl">
            {list.map((c, i) => (
              <div key={c.id} className={`group flex items-center gap-3 px-4 py-2.5 hover:bg-hover ${i ? 'hairline-t' : ''}`}>
                <Avatar addr={{ name: c.name, address: c.email }} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="t-headline truncate">{c.name || c.email.split('@')[0]}</span>
                    {c.company && <span className="t-footnote truncate text-fg-2">{c.company}</span>}
                    {c.tags.map((t) => (
                      <span key={t} className="chip !h-[18px] !text-[11px]">
                        {t}
                      </span>
                    ))}
                  </div>
                  <div className="t-footnote truncate text-fg-2">
                    {c.email}
                    {c.notes && <span className="text-fg-3"> · {c.notes}</span>}
                  </div>
                </div>
                <div className="t-caption hidden w-32 text-right text-fg-3 md:block">
                  往来 {c.interaction_count} 次{c.last_interaction_at ? ` · ${formatTime(c.last_interaction_at)}` : ''}
                </div>
                <div className="flex opacity-60 group-hover:opacity-100">
                  <button className="icon-btn" title="写信" aria-label={`给 ${c.email} 写信`} onClick={() => openComposer({ to: [{ name: c.name, address: c.email }] })}>
                    <Send size={14} />
                  </button>
                  <button className="icon-btn" title="编辑" aria-label="编辑" onClick={() => setEditing({ id: c.id, name: c.name, email: c.email, company: c.company, notes: c.notes, tags: c.tags.join(', ') })}>
                    <Pencil size={14} />
                  </button>
                  <button
                    className="icon-btn"
                    title="删除"
                    aria-label="删除"
                    onClick={async () => {
                      if (!confirm(`删除联系人 ${c.email}？`)) return;
                      await api.del(`/contacts/${c.id}`);
                      setTick((t) => t + 1);
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? '编辑联系人' : '新建联系人'}
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setEditing(null)}>
              取消
            </button>
            <button className="btn btn-primary" onClick={save}>
              保存
            </button>
          </>
        }
      >
        {editing && (
          <>
            <Field label="姓名">
              <input className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </Field>
            <Field label="邮箱">
              <input className="input" type="email" value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} />
            </Field>
            <Field label="公司">
              <input className="input" value={editing.company} onChange={(e) => setEditing({ ...editing, company: e.target.value })} />
            </Field>
            <Field label="标签" hint="多个标签用逗号分隔">
              <input className="input" value={editing.tags} onChange={(e) => setEditing({ ...editing, tags: e.target.value })} />
            </Field>
            <Field label="备注">
              <textarea className="input" rows={3} value={editing.notes} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} />
            </Field>
          </>
        )}
      </Modal>
    </div>
  );
}
