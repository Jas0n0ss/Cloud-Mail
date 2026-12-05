import {
  Archive,
  ArchiveRestore,
  CheckSquare,
  Clock,
  FileEdit,
  Inbox,
  ListChecks,
  OctagonAlert,
  ShieldOff,
  MailOpen,
  Mail as MailIcon,
  Paperclip,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Star,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import Reader from '../components/Reader';
import { Avatar, Empty, Spinner, useToast } from '../components/ui';
import { api } from '../lib/api';
import { displayName, formatFullTime, formatTime } from '../lib/format';
import { navigate } from '../lib/router';
import { useApp } from '../lib/store';
import type { DraftSummary, Folder, Thread } from '../lib/types';

const TITLES: Record<string, string> = {
  inbox: '收件箱',
  sent: '已发送',
  starred: '星标邮件',
  drafts: '草稿',
  archive: '归档',
  spam: '垃圾邮件',
  trash: '垃圾箱',
};

const PRIORITY: Record<string, { label: string; cls: string }> = {
  high: { label: '重要', cls: 'bg-danger/12 text-danger' },
  low: { label: '低', cls: 'bg-surface-2 text-fg-3' },
};

export default function MailPage({ folder, threadId }: { folder: Folder; threadId: string | null }) {
  return (
    <div className="flex h-full min-h-0">
      <div className={`relative flex min-h-0 w-full flex-col bg-list lg:w-[380px] lg:flex-none xl:w-[420px] hairline-r ${threadId ? 'hidden lg:flex' : 'flex'}`}>
        {folder === 'drafts' ? <DraftList /> : <ThreadList folder={folder} selectedId={threadId} />}
      </div>
      <div className={`min-w-0 flex-1 ${threadId ? 'flex' : 'hidden lg:flex'}`}>
        {threadId ? (
          <Reader key={threadId} threadId={threadId} folder={folder} />
        ) : (
          <Empty className="flex-1" icon={<MailIcon size={40} strokeWidth={1.2} />} title="未选择邮件" hint="从左侧列表中选择一个会话进行阅读" />
        )}
      </div>
    </div>
  );
}

function ThreadList({ folder, selectedId }: { folder: Folder; selectedId: string | null }) {
  const { mailboxFilter, dataVersion, bump } = useApp();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setPage(1);
    setSelected(new Set());
  }, [folder, mailboxFilter, query, unreadOnly]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const label = folder.startsWith('label:') ? folder.slice(6) : '';
    const params = new URLSearchParams({ folder: label ? 'all' : folder, mailbox: mailboxFilter, page: String(page), pageSize: '50' });
    if (label) params.set('label', label);
    if (query) params.set('q', query);
    if (unreadOnly) params.set('unread', '1');
    api
      .get<{ threads: Thread[]; total: number }>(`/threads?${params}`)
      .then((r) => {
        if (!alive) return;
        setThreads((prev) => (page === 1 ? r.threads : [...prev, ...r.threads.filter((t) => !prev.some((p) => p.id === t.id))]));
        setTotal(r.total);
      })
      .catch((e) => toast(e.message, 'error'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [folder, mailboxFilter, query, unreadOnly, page, dataVersion, toast]);

  const allSelected = threads.length > 0 && threads.every((t) => selected.has(t.id));
  const ids = useMemo(() => [...selected], [selected]);

  async function batch(action: string, label: string, extra: Record<string, unknown> = {}) {
    if (!ids.length) return;
    try {
      await api.post('/threads/batch', { ids, action, ...extra });
      toast(`已${label} ${ids.length} 个会话`, 'success');
      setSelected(new Set());
      setPage(1);
      bump();
      if (selectedId && ids.includes(selectedId) && ['trash', 'delete', 'archive', 'restore', 'spam', 'notspam', 'phishing'].includes(action)) navigate(`mail/${folder}`);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  async function aiSummarize() {
    const target = (ids.length ? ids : threads.filter((t) => !t.ai_summary).map((t) => t.id)).slice(0, 10);
    if (!target.length) return toast('当前列表的会话都已有 AI 摘要');
    setAiBusy(true);
    try {
      const r = await api.post<{ results: Record<string, { error?: string }> }>('/ai/batch-summarize', { threadIds: target });
      const failed = Object.values(r.results).filter((x) => x?.error);
      if (failed.length) toast(failed[0].error!, 'error');
      else toast(`已为 ${target.length} 个会话生成摘要与分类`, 'success');
      bump();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <>
      <header className="glass hairline-b sticky top-0 z-10 px-4 pb-2.5 pt-3 pl-12 md:pl-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div>
            <h2 className="t-title truncate">{TITLES[folder] ?? `标签：${folder.slice(6)}`}</h2>
            <div className="t-caption text-fg-3">{total} 个会话</div>
          </div>
          <div className="flex items-center gap-0.5">
            <button className={`icon-btn ${aiBusy ? 'active' : ''}`} title="AI 智能摘要与分类（最多 10 个）" onClick={aiSummarize} disabled={aiBusy}>
              {aiBusy ? <Spinner size={15} /> : <Sparkles size={16} />}
            </button>
            <button className={`icon-btn ${unreadOnly ? 'active' : ''}`} title="只看未读" onClick={() => setUnreadOnly((v) => !v)}>
              <MailOpen size={16} />
            </button>
            <button className={`icon-btn ${selecting ? 'active' : ''}`} title="批量选择" onClick={() => (setSelecting((v) => !v), setSelected(new Set()))}>
              <ListChecks size={16} />
            </button>
            <button className="icon-btn" title="刷新" onClick={() => (setPage(1), bump())}>
              <RefreshCw size={15} />
            </button>
          </div>
        </div>
        <label className="relative block">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-3" />
          <input className="input !h-8 !pl-8 !pr-8" placeholder="搜索主题、联系人、正文、AI 摘要" value={q} onChange={(e) => setQ(e.target.value)} aria-label="搜索邮件" />
          {q && (
            <button className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-3" onClick={() => setQ('')} aria-label="清除搜索">
              <X size={14} />
            </button>
          )}
        </label>
        {selecting && (
          <div className="anim-fade mt-2.5 flex flex-wrap items-center gap-1">
            <button className="btn btn-ghost !h-7 !px-2" onClick={() => setSelected(allSelected ? new Set() : new Set(threads.map((t) => t.id)))}>
              {allSelected ? <CheckSquare size={14} /> : <Square size={14} />} {selected.size ? `已选 ${selected.size}` : '全选'}
            </button>
            <div className="flex-1" />
            <BatchBtn icon={<MailOpen size={14} />} title="标为已读" onClick={() => batch('read', '标为已读')} />
            <BatchBtn icon={<MailIcon size={14} />} title="标为未读" onClick={() => batch('unread', '标为未读')} />
            <BatchBtn icon={<Star size={14} />} title="加星标" onClick={() => batch('star', '加星标')} />
            {folder === 'trash' ? (
              <>
                <BatchBtn icon={<Undo2 size={14} />} title="恢复" onClick={() => batch('restore', '恢复')} />
                <BatchBtn icon={<Trash2 size={14} />} title="彻底删除" danger onClick={() => confirm('彻底删除后无法恢复，确定继续？') && batch('delete', '彻底删除')} />
              </>
            ) : (
              <>
                {folder === 'spam' ? (
                  <>
                    <BatchBtn icon={<Inbox size={14} />} title="不是垃圾邮件（移回收件箱）" onClick={() => batch('notspam', '移回收件箱')} />
                    <BatchBtn icon={<ShieldOff size={14} />} title="不是垃圾邮件并信任发件人" onClick={() => batch('notspam', '移回收件箱并信任发件人', { trust_sender: true })} />
                  </>
                ) : folder !== 'sent' && (
                  <BatchBtn icon={<OctagonAlert size={14} />} title="标记为垃圾邮件" onClick={() => batch('spam', '标记为垃圾邮件')} />
                )}
                {folder === 'spam' ? null : folder === 'archive' ? (
                  <BatchBtn icon={<ArchiveRestore size={14} />} title="移回收件箱" onClick={() => batch('unarchive', '移回收件箱')} />
                ) : (
                  <BatchBtn icon={<Archive size={14} />} title="归档" onClick={() => batch('archive', '归档')} />
                )}
                <BatchBtn icon={<Trash2 size={14} />} title="删除" onClick={() => batch('trash', '移到垃圾箱')} />
              </>
            )}
          </div>
        )}
      </header>

      {folder === 'spam' && total > 0 && (
        <div className="hairline-b flex items-center gap-2 bg-amber/10 px-4 py-2">
          <OctagonAlert size={14} className="flex-none text-amber" />
          <span className="t-footnote flex-1 text-fg-2">垃圾邮件中的链接和图片已被禁用。误判的邮件可以一键移回收件箱。</span>
          <button
            className="btn btn-ghost !h-7 !px-2 !text-danger"
            onClick={async () => {
              if (!confirm(`把全部 ${total} 个垃圾邮件会话移到垃圾箱？`)) return;
              try {
                const r = await api.post<{ count: number }>(`/threads/empty-spam?mailbox=${encodeURIComponent(mailboxFilter)}`);
                toast(`已移到垃圾箱 ${r.count} 个会话`, 'success');
                setPage(1);
                bump();
                if (selectedId) navigate('mail/spam');
              } catch (e) {
                toast((e as Error).message, 'error');
              }
            }}
          >
            <Trash2 size={13} /> 清空
          </button>
        </div>
      )}

      {folder === 'trash' && total > 0 && (
        <div className="hairline-b t-footnote px-4 py-2 text-fg-2">垃圾箱中的会话 30 天后自动彻底删除。</div>
      )}

      <div className="scroll min-h-0 flex-1">
        {loading && page === 1 && !threads.length ? (
          <div className="flex justify-center p-10">
            <Spinner />
          </div>
        ) : !threads.length ? (
          // 相对整列居中，和右侧「未选择邮件」处在同一高度
          <Empty className="pointer-events-none absolute inset-0" icon={<Inbox size={40} strokeWidth={1.2} />} title={query ? '没有匹配的邮件' : '这里空空如也'} hint={folder === 'inbox' ? '配置 Email Routing 后，新邮件会实时出现在这里' : undefined} />
        ) : (
          <ul role="list">
            {threads.map((t) => (
              <ThreadRow
                key={t.id}
                t={t}
                folder={folder}
                active={t.id === selectedId}
                selecting={selecting}
                checked={selected.has(t.id)}
                onCheck={() =>
                  setSelected((s) => {
                    const n = new Set(s);
                    if (n.has(t.id)) n.delete(t.id);
                    else n.add(t.id);
                    return n;
                  })
                }
                onStar={async () => {
                  setThreads((list) => list.map((x) => (x.id === t.id ? { ...x, is_starred: !x.is_starred } : x)));
                  await api.patch(`/threads/${t.id}`, { is_starred: !t.is_starred }).catch((e) => toast(e.message, 'error'));
                }}
              />
            ))}
            {threads.length < total && (
              <li className="p-3 text-center">
                <button className="btn btn-secondary" onClick={() => setPage((p) => p + 1)} disabled={loading}>
                  {loading ? <Spinner size={14} /> : '加载更多'}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    </>
  );
}

function BatchBtn({ icon, title, onClick, danger }: { icon: React.ReactNode; title: string; onClick: () => void; danger?: boolean }) {
  return (
    <button className={`icon-btn !h-7 !w-7 ${danger ? '!text-danger' : ''}`} title={title} aria-label={title} onClick={onClick}>
      {icon}
    </button>
  );
}

function ThreadRow({
  t,
  folder,
  active,
  selecting,
  checked,
  onCheck,
  onStar,
}: {
  t: Thread;
  folder: Folder;
  active: boolean;
  selecting: boolean;
  checked: boolean;
  onCheck: () => void;
  onStar: () => void;
}) {
  const { user } = useApp();
  const others = t.participants.filter((p) => p.address !== t.mailbox_address && p.address !== user?.email);
  const lead = others[0] || t.participants[0] || { name: '', address: t.mailbox_address };
  const names = (others.length ? others : t.participants)
    .slice(0, 3)
    .map(displayName)
    .join('、');
  const unread = t.unread_count > 0;
  const prio = t.ai_priority ? PRIORITY[t.ai_priority] : null;

  return (
    <li
      className={`group relative mx-2 my-0.5 flex cursor-default gap-3 rounded-xl px-3 py-2.5 ${active ? 'bg-accent text-white' : checked ? 'bg-selected' : 'hover:bg-hover'}`}
      onClick={() => (selecting ? onCheck() : navigate(`mail/${folder}/${t.id}`))}
      aria-current={active}
    >
      <div className="relative pt-0.5">
        {selecting ? (
          <div className={`flex h-8 w-8 items-center justify-center ${active ? 'text-white' : 'text-accent'}`}>{checked ? <CheckSquare size={18} /> : <Square size={18} className="opacity-50" />}</div>
        ) : (
          <Avatar addr={lead} size={32} />
        )}
        {unread && !selecting && <span className={`absolute -left-2 top-3 h-2 w-2 rounded-full ${active ? 'bg-white' : 'bg-accent'}`} aria-label="未读" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={`min-w-0 flex-1 truncate text-[13.5px] ${unread ? 'font-semibold' : 'font-medium'}`}>
            {names || '(无收件人)'}
            {t.message_count > 1 && <span className={`ml-1.5 text-[11px] font-normal ${active ? 'text-white/70' : 'text-fg-3'}`}>{t.message_count}</span>}
          </span>
          <span className={`t-caption flex-none ${active ? 'text-white/80' : unread ? 'font-semibold text-accent' : 'text-fg-3'}`}>{formatTime(t.last_message_at)}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          <span className={`min-w-0 flex-1 truncate text-[13px] ${unread ? 'font-semibold' : ''} ${active ? '' : 'text-fg'}`}>{t.subject}</span>
          {t.has_attachments && <Paperclip size={12} className={active ? 'text-white/80' : 'text-fg-3'} />}
          <button
            className={`flex-none ${t.is_starred ? (active ? 'text-white' : 'text-amber') : `opacity-0 group-hover:opacity-100 ${active ? 'text-white/70' : 'text-fg-3'}`}`}
            onClick={(e) => (e.stopPropagation(), onStar())}
            aria-label={t.is_starred ? '取消星标' : '加星标'}
          >
            <Star size={13} fill={t.is_starred ? 'currentColor' : 'none'} />
          </button>
        </div>
        {t.ai_summary ? (
          <div className={`t-footnote mt-0.5 line-clamp-2 ${active ? 'text-white/85' : 'text-fg-2'}`}>
            <Sparkles size={11} className={`mr-1 inline -translate-y-px ${active ? 'text-white' : 'text-[#af52de]'}`} />
            {t.ai_summary}
          </div>
        ) : (
          <div className={`t-footnote mt-0.5 line-clamp-2 ${active ? 'text-white/80' : 'text-fg-2'}`}>{t.snippet || '（无正文）'}</div>
        )}
        {(prio || t.labels.length > 0 || t.ai_category) && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {prio && <span className={`badge ${active ? '!bg-white/20 !text-white' : prio.cls}`}>{prio.label}</span>}
            {t.ai_category && t.ai_category !== 'other' && <span className={`badge ${active ? '!bg-white/20 !text-white' : ''}`}>{CATEGORY[t.ai_category] || t.ai_category}</span>}
            {t.labels.map((l) => (
              <span key={l} className={`badge ${active ? '!bg-white/20 !text-white' : '!bg-accent-soft !text-accent'}`}>
                {l}
              </span>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

export const CATEGORY: Record<string, string> = {
  work: '工作',
  personal: '个人',
  finance: '财务',
  notification: '通知',
  promotion: '推广',
  social: '社交',
  spam: '垃圾',
};

function DraftList() {
  const { openComposer, dataVersion, bump } = useApp();
  const toast = useToast();
  const [drafts, setDrafts] = useState<DraftSummary[] | null>(null);
  useEffect(() => {
    api
      .get<{ drafts: DraftSummary[] }>('/compose/drafts')
      .then((r) => setDrafts(r.drafts))
      .catch((e) => toast(e.message, 'error'));
  }, [dataVersion, toast]);

  async function open(id: string) {
    const d = drafts?.find((x) => x.id === id);
    if (d?.send_at === -1) return toast('这封邮件正在发送', 'info');
    if (d?.send_at && !confirm('这封邮件已定时发送。打开编辑会取消定时，继续吗？')) return;
    try {
      if (d?.send_at) await api.post(`/compose/schedule/${id}/cancel`);
      const r = await api.get<{ draft: Parameters<typeof openComposer>[0] }>(`/compose/drafts/${id}`);
      openComposer({ ...r.draft, draftId: id });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <>
      <header className="glass hairline-b px-4 pb-3 pt-3 pl-12 md:pl-4">
        <h2 className="t-title">草稿</h2>
        <div className="t-caption text-fg-3">{drafts?.length ?? 0} 封草稿 · 写信时自动保存，定时发送的邮件也在这里</div>
      </header>
      <div className="scroll min-h-0 flex-1">
        {!drafts ? (
          <div className="flex justify-center p-10">
            <Spinner />
          </div>
        ) : !drafts.length ? (
          <Empty className="pointer-events-none absolute inset-0" icon={<FileEdit size={40} strokeWidth={1.2} />} title="没有草稿" />
        ) : (
          <ul>
            {drafts.map((d) => (
              <li key={d.id} className="group mx-2 my-0.5 flex cursor-default gap-3 rounded-xl px-3 py-2.5 hover:bg-hover" onClick={() => open(d.id)}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{d.to.map(displayName).join('、') || '（未填写收件人）'}</span>
                    <span className="t-caption text-fg-3">{formatTime(d.updated_at)}</span>
                  </div>
                  <div className="truncate text-[13px]">{d.subject || '（无主题）'}</div>
                  {d.send_at ? (
                    <div className="t-footnote flex items-center gap-1 text-accent">
                      <Clock size={12} /> {d.send_at === -1 ? '正在发送…' : `定时：${formatFullTime(d.send_at)}`}
                    </div>
                  ) : d.send_error ? (
                    <div className="t-footnote truncate text-danger">定时发送失败：{d.send_error}</div>
                  ) : null}
                  <div className="t-footnote truncate text-fg-2">{d.text_preview || '（空）'}</div>
                </div>
                <button
                  className="icon-btn opacity-0 group-hover:opacity-100"
                  aria-label="删除草稿"
                  onClick={async (e) => {
                    e.stopPropagation();
                    await api.del(`/compose/drafts/${d.id}`);
                    bump();
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
