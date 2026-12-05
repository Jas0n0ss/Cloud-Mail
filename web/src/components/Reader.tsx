import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronLeft,
  CircleDot,
  Contrast,
  Download,
  FileText,
  Fish,
  Forward,
  FolderInput,
  RefreshCw,
  Globe,
  Ban,
  BookOpen,
  CircleStop,
  Flag,
  Info,
  Languages,
  MailOpen,
  Repeat,
  Sun,
  Volume2,
  Image as ImageIcon,
  Inbox,
  ListTodo,
  Mail,
  Maximize2,
  MoreHorizontal,
  OctagonAlert,
  Paperclip,
  Reply,
  ReplyAll,
  Send,
  ShieldAlert,
  ImageOff,
  ShieldBan,
  ShieldCheck,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, downloadFile } from '../lib/api';
import { displayName, fileKind, formatAddress, formatFullTime, formatSize, formatTime } from '../lib/format';
import { navigate } from '../lib/router';
import { useApp } from '../lib/store';
import { useTheme } from '../lib/theme';
import type { Address, Attachment, ComposeInit, Folder, Message, Thread } from '../lib/types';
import { CATEGORY } from '../pages/Mail';
import FilePreview, { type PreviewFile } from './FilePreview';
import HtmlEmail from './HtmlEmail';
import { Avatar, Menu, MenuItem, MenuSep, Segmented, Spinner, SubMenu, useToast } from './ui';

type AttachmentWithKey = Attachment & { r2_key?: string };

export const TONES = [
  { value: 'concise', label: '简洁' },
  { value: 'professional', label: '专业' },
  { value: 'friendly', label: '友好' },
  { value: 'formal', label: '正式' },
];

export default function Reader({ threadId, folder }: { threadId: string; folder: Folder }) {
  const { bump, openComposer, mailboxes, user } = useApp();
  const { resolved } = useTheme();
  const toast = useToast();
  const [thread, setThread] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [adapt, setAdapt] = useState(() => localStorage.getItem('cm.darkAdapt') !== 'off');
  const [aiBusy, setAiBusy] = useState(false);
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  // 垃圾邮件默认禁用链接与图片，确认安全后可手动开启
  const [unsafeShown, setUnsafeShown] = useState(false);
  // 非可信发件人的外部图片默认不加载（防追踪），同 Outlook
  const [imagesShown, setImagesShown] = useState(false);
  const [aiSpamHint, setAiSpamHint] = useState(false);
  const [translation, setTranslation] = useState<{ loading: boolean; text?: string; label?: string } | null>(null);
  const [immersive, setImmersive] = useState<Message | null>(null);
  useEffect(() => {
    setUnsafeShown(false);
    setImagesShown(false);
    setAiSpamHint(false);
    setTranslation(null);
  }, [threadId]);

  async function translate(m: Message) {
    const text = (m.body_text || '').trim();
    if (!text) return toast('这封邮件没有可翻译的文字');
    const zh = (text.match(/[\u4e00-\u9fff]/g) || []).length > text.length * 0.2;
    setTranslation({ loading: true });
    try {
      const r = await api.post<{ text: string }>('/ai/rewrite', { text: text.slice(0, 20000), action: zh ? 'translate_en' : 'translate_zh', mode: 'plain' });
      setTranslation({ loading: false, text: r.text, label: zh ? '中文 → 英文' : '翻译为中文' });
    } catch (e) {
      setTranslation(null);
      toast((e as Error).message, 'error');
    }
  }

  const load = useCallback(async () => {
    try {
      const r = await api.get<{ thread: Thread; messages: Message[] }>(`/threads/${threadId}`);
      setThread(r.thread);
      setMessages(r.messages);
      // 默认展开：最后一封 + 未读邮件
      setExpanded(new Set(r.messages.filter((m, i) => i === r.messages.length - 1 || !m.is_read).map((m) => m.id)));
      bump();
    } catch (e) {
      setError((e as Error).message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId]);

  useEffect(() => {
    load();
  }, [load]);

  const ownAddresses = useMemo(() => new Set([...mailboxes.map((m) => m.address), user?.email || '']), [mailboxes, user]);
  const hasRemoteImages = useMemo(
    () => messages.some((m) => m.body_html && /\b(?:src|background)\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*["']?\s*(?:https?:)?\/\//i.test(m.body_html)),
    [messages],
  );
  const imagesBlocked = !!thread && !thread.ai_is_spam && thread.images_allowed === false && !imagesShown && hasRemoteImages;
  const remoteSender = messages.find((m) => m.direction === 'inbound' && !ownAddresses.has(m.from.address))?.from.address;

  async function trustImages() {
    if (!remoteSender) return;
    try {
      await api.post('/settings/sender-rules', { kind: 'safe', pattern: remoteSender });
      setImagesShown(true);
      toast(`已将 ${remoteSender} 加入安全发件人`, 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  async function patch(body: Record<string, unknown>, msg?: string, leave = false) {
    try {
      await api.patch(`/threads/${threadId}`, body);
      if (msg) toast(msg, 'success');
      bump();
      if (leave) navigate(`mail/${folder}`);
      else setThread((t) => (t ? ({ ...t, ...body } as Thread) : t));
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  /** 垃圾邮件相关的一键操作 */
  async function junk(action: 'spam' | 'phishing' | 'notspam', opts: { block?: boolean; trust?: boolean } = {}) {
    try {
      const r = await api.post<{ senders: string[] }>('/threads/batch', { ids: [threadId], action, block_sender: opts.block, trust_sender: opts.trust });
      const who = r.senders.length ? r.senders.join('、') : '';
      const msg =
        action === 'notspam'
          ? `已移回收件箱${opts.trust && who ? `，并信任 ${who}` : ''}`
          : action === 'phishing'
            ? `已报告为钓鱼邮件${who ? `，并拦截 ${who}` : ''}`
            : `已移到垃圾邮件${opts.block && who ? `，并拦截 ${who}` : ''}`;
      toast(msg, 'success');
      bump();
      navigate(`mail/${folder}`);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  /** 阻止指定发件人或整个域名：加入拦截名单，并把已有来信移到垃圾邮件 */
  async function blockPattern(pattern: string) {
    try {
      const r = await api.post<{ pattern: string; moved: number }>('/settings/sender-rules', { kind: 'block', pattern, apply: true });
      toast(`已阻止 ${r.pattern.startsWith('@') ? r.pattern.slice(1) + ' 整个域名' : r.pattern}${r.moved ? `，${r.moved} 个会话已移到垃圾邮件` : ''}`, 'success');
      bump();
      if (r.moved) navigate(`mail/${folder}`);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  async function senderRule(kind: 'block' | 'trust') {
    try {
      const r = await api.patch<{ senders: string[] }>(`/threads/${threadId}`, kind === 'block' ? { block_sender: true } : { trust_sender: true });
      if (!r.senders.length) return toast('这个会话里没有外部发件人');
      toast(kind === 'block' ? `已拦截 ${r.senders.join('、')}，其邮件会进入垃圾邮件` : `已将 ${r.senders.join('、')} 加入安全发件人`, 'success');
      bump();
      if (kind === 'block') navigate(`mail/${folder}`);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  async function summarize() {
    setAiBusy(true);
    try {
      const r = await api.post<{ summary: string; todos: string[]; category: string; priority: string; is_spam: boolean }>('/ai/summarize', { threadId });
      setThread((t) => (t ? { ...t, ai_summary: r.summary, ai_todos: r.todos, ai_category: r.category, ai_priority: r.priority } : t));
      setAiSpamHint(r.is_spam);
      bump();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setAiBusy(false);
    }
  }

  function pickFrom(m?: Message): string | undefined {
    const candidates = [...(m?.to || []), ...(m?.cc || [])].map((a) => a.address);
    return candidates.find((a) => mailboxes.some((b) => b.address === a)) || thread?.mailbox_address;
  }

  function buildReply(m: Message, kind: 'reply' | 'all' | 'forward', body = '', mode?: 'markdown' | 'plain'): ComposeInit {
    const subjBase = m.subject.replace(/^\s*((re|fw|fwd|回复|转发)\s*[:：]\s*)+/i, '');
    const quoteSrc = (m.body_text || '').trim();
    if (kind === 'forward') {
      const fwd = [
        '---------- 转发的邮件 ----------',
        `发件人：${formatAddress(m.from)}`,
        `日期：${formatFullTime(m.date)}`,
        `主题：${m.subject}`,
        `收件人：${m.to.map(formatAddress).join(', ')}`,
        '',
        quoteSrc,
      ].join('\n');
      return {
        from: pickFrom(m),
        subject: `Fwd: ${subjBase}`,
        body: `${body}\n\n${fwd}`,
        mode,
        attachments: (m.attachments as AttachmentWithKey[])
          .filter((a) => !a.is_inline && a.r2_key)
          .map((a) => ({ key: a.r2_key!, filename: a.filename, mime: a.mime_type, size: a.size })),
      };
    }
    const target: Address[] = m.direction === 'outbound' ? m.to : [m.reply_to ? { name: '', address: m.reply_to } : m.from];
    let cc: Address[] = [];
    if (kind === 'all') {
      const seen = new Set([...target.map((a) => a.address), ...ownAddresses]);
      cc = [...m.to, ...m.cc].filter((a) => !seen.has(a.address) && (seen.add(a.address), true));
    }
    return {
      from: pickFrom(m),
      to: target,
      cc,
      subject: `Re: ${subjBase}`,
      // 回复时不自动附带「在 … 写道：> …」引用，正文只保留自己写的内容
      body,
      mode,
      replyToMessageId: m.id,
      threadId,
    };
  }

  if (error) return <div className="flex flex-1 items-center justify-center text-danger">{error}</div>;
  if (!thread)
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner size={20} />
      </div>
    );

  const last = messages[messages.length - 1];
  const lastInbound = [...messages].reverse().find((m) => m.direction === 'inbound') || last;
  const dark = resolved === 'dark';

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {/* 工具栏（参照 Outlook）：图标 + 文字一排；面板变窄时（容器查询）自动只显示图标 */}
      <div className="glass hairline-b @container sticky top-0 z-10">
        <div className="flex items-center gap-0.5 px-2 py-1.5">
          <button className="icon-btn flex-none lg:hidden" onClick={() => navigate(`mail/${folder}`)} aria-label="返回列表">
            <ChevronLeft size={18} />
          </button>
          {thread.is_trashed ? (
            <>
              <ToolBtn icon={<Undo2 size={17} />} label="恢复" onClick={() => patch({ is_trashed: false }, '已恢复', true)} />
              <ToolBtn
                icon={<Trash2 size={17} />}
                label="彻底删除"
                danger
                onClick={async () => {
                  if (!confirm('彻底删除该会话及其附件？此操作不可恢复')) return;
                  await api.del(`/threads/${threadId}`).catch((e) => toast(e.message, 'error'));
                  bump();
                  navigate(`mail/${folder}`);
                }}
              />
            </>
          ) : (
            <>
              <ToolBtn icon={<Trash2 size={17} />} label="删除" onClick={() => patch({ is_trashed: true }, '已移到垃圾箱', true)} />
              {thread.is_archived ? (
                <ToolBtn icon={<ArchiveRestore size={17} />} label="移回收件箱" onClick={() => patch({ is_archived: false }, '已移回收件箱', true)} />
              ) : (
                <ToolBtn icon={<Archive size={17} />} label="存档" onClick={() => patch({ is_archived: true }, '已存档', true)} />
              )}
              {thread.has_inbound > 0 &&
                (thread.ai_is_spam ? (
                  <ToolBtn icon={<Inbox size={17} className="text-accent" />} label="不是垃圾邮件" onClick={() => junk('notspam')} />
                ) : (
                  <Menu width={220} trigger={() => <ToolBtn icon={<ShieldAlert size={17} />} label="报告" caret onClick={() => {}} />}>
                    {(close) => (
                      <>
                        <MenuItem icon={<Ban size={14} />} onClick={() => (close(), junk('spam'))}>
                          报告垃圾邮件
                        </MenuItem>
                        <MenuItem icon={<Fish size={14} />} onClick={() => (close(), junk('phishing'))}>
                          报告网络钓鱼
                        </MenuItem>
                      </>
                    )}
                  </Menu>
                ))}
              <Menu width={200} trigger={() => <ToolBtn icon={<FolderInput size={17} />} label="移动" onClick={() => {}} />}>
                {(close) => (
                  <>
                    {(thread.is_archived || thread.ai_is_spam) && (
                      <MenuItem icon={<Inbox size={14} />} onClick={() => (close(), thread.ai_is_spam ? junk('notspam') : patch({ is_archived: false }, '已移到收件箱', true))}>
                        收件箱
                      </MenuItem>
                    )}
                    {!thread.is_archived && (
                      <MenuItem icon={<Archive size={14} />} onClick={() => (close(), patch({ is_archived: true }, '已移到归档', true))}>
                        归档
                      </MenuItem>
                    )}
                    {!thread.ai_is_spam && thread.has_inbound > 0 && (
                      <MenuItem icon={<OctagonAlert size={14} />} onClick={() => (close(), junk('spam'))}>
                        垃圾邮件
                      </MenuItem>
                    )}
                    <MenuItem icon={<Trash2 size={14} />} onClick={() => (close(), patch({ is_trashed: true }, '已移到垃圾箱', true))}>
                      垃圾箱
                    </MenuItem>
                  </>
                )}
              </Menu>
            </>
          )}
          <ToolBtn
            icon={<Flag size={17} className={thread.is_starred ? 'fill-current text-danger' : ''} />}
            label={thread.is_starred ? '取消标记' : '标记'}
            active={thread.is_starred}
            onClick={() => patch({ is_starred: !thread.is_starred }, thread.is_starred ? '已取消标记' : '已标记')}
          />
          <ToolBtn wide icon={<RefreshCw size={17} />} label="同步" onClick={() => (load(), toast('已同步', 'success'))} />
          {thread.has_inbound > 0 && lastInbound.direction === 'inbound' && !thread.is_trashed && (
            <Menu width={270} trigger={() => <ToolBtn icon={<ShieldBan size={17} />} label="阻止" onClick={() => {}} />}>
              {(close) => {
                const addr = lastInbound.from.address;
                const domain = addr.split('@')[1];
                return (
                  <>
                    <MenuItem icon={<ShieldBan size={14} />} onClick={() => (close(), blockPattern(addr))}>
                      阻止发件人 {addr}
                    </MenuItem>
                    {domain && (
                      <MenuItem icon={<Globe size={14} />} onClick={() => (close(), blockPattern(`@${domain}`))}>
                        阻止整个域名 {domain}
                      </MenuItem>
                    )}
                    <MenuSep />
                    <MenuItem icon={<ShieldCheck size={14} />} onClick={() => (close(), senderRule('trust'))}>
                      信任发件人（永不进垃圾邮件）
                    </MenuItem>
                  </>
                );
              }}
            </Menu>
          )}
          <ToolBtn
            icon={aiBusy ? <Spinner size={16} /> : <Sparkles size={17} className="text-[#af52de]" />}
            label="AI 摘要"
            onClick={() => !aiBusy && summarize()}
          />
          <ToolBtn wide icon={<Languages size={17} />} label={translation ? '隐藏翻译' : '翻译'} active={!!translation} onClick={() => (translation ? setTranslation(null) : translate(lastInbound))} />
          <ToolBtn wide icon={<BookOpen size={17} />} label="沉浸式阅读" onClick={() => setImmersive(lastInbound)} />
          <div className="min-w-1 flex-1" />
          <Menu
            align="right"
            width={230}
            trigger={() => (
              <button className="icon-btn flex-none" aria-label="更多操作" title="更多操作">
                <MoreHorizontal size={18} />
              </button>
            )}
          >
            {(close) => (
              <>
                <div className="@[480px]:hidden">
                  <MenuItem icon={<Languages size={14} />} onClick={() => (close(), translation ? setTranslation(null) : translate(lastInbound))}>
                    {translation ? '隐藏翻译' : '翻译'}
                  </MenuItem>
                  <MenuItem icon={<BookOpen size={14} />} onClick={() => (close(), setImmersive(lastInbound))}>
                    沉浸式阅读
                  </MenuItem>
                  <MenuItem icon={<RefreshCw size={14} />} onClick={() => (close(), load(), toast('已同步', 'success'))}>
                    同步
                  </MenuItem>
                  <MenuSep />
                </div>
                {dark && messages.some((m) => m.body_html) && (
                  <MenuItem
                    icon={<Contrast size={14} />}
                    onClick={() => {
                      close();
                      localStorage.setItem('cm.darkAdapt', adapt ? 'off' : 'on');
                      setAdapt(!adapt);
                    }}
                  >
                    {adapt ? '显示邮件原始配色' : '深色适配阅读'}
                  </MenuItem>
                )}
                {last?.has_raw && (
                  <MenuItem
                    icon={<Download size={14} />}
                    onClick={() => (close(), downloadFile(`/messages/${lastInbound.has_raw ? lastInbound.id : last.id}/raw`, `${thread.subject.slice(0, 60)}.eml`))}
                  >
                    下载邮件（.eml）
                  </MenuItem>
                )}
                {lastInbound.raw_key && (
                  <MenuItem
                    icon={<Paperclip size={14} />}
                    onClick={() => {
                      close();
                      openComposer({
                        from: pickFrom(lastInbound),
                        subject: `Fwd: ${lastInbound.subject.replace(/^\s*((re|fw|fwd|回复|转发)\s*[:：]\s*)+/i, '')}`,
                        attachments: [{ key: lastInbound.raw_key!, filename: `${(lastInbound.subject || 'message').slice(0, 60).replace(/[\\/:*?"<>|]/g, '_')}.eml`, mime: 'message/rfc822', size: lastInbound.raw_size || 0 }],
                      });
                    }}
                  >
                    以附件形式转发
                  </MenuItem>
                )}
                <MenuItem
                  icon={<Tag size={14} />}
                  onClick={() => {
                    close();
                    const v = prompt('编辑标签（用逗号分隔）', thread.labels.join(', '));
                    if (v !== null) patch({ labels: v.split(/[,，]/).map((s) => s.trim()).filter(Boolean) }, '标签已更新');
                  }}
                >
                  编辑标签
                </MenuItem>
              </>
            )}
          </Menu>
        </div>
      </div>
      {immersive && createPortal(<ImmersiveReader m={immersive} subject={thread.subject} onClose={() => setImmersive(null)} />, document.body)}

      <div className="scroll min-h-0 flex-1">
        <div className="mx-auto max-w-[860px] px-4 pb-10 pt-5 md:px-8">
          <h1 className="t-title mb-2 break-words">{thread.subject}</h1>
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            <span className="t-footnote text-fg-3">{thread.mailbox_address}</span>
            {thread.ai_priority === 'high' && <span className="badge !bg-danger/12 !text-danger">重要</span>}
            {thread.ai_category && thread.ai_category !== 'other' && <span className="badge">{CATEGORY[thread.ai_category] || thread.ai_category}</span>}
            {thread.ai_is_spam && <span className="badge !bg-amber/15 !text-amber">垃圾邮件</span>}
            {thread.labels.map((l) => (
              <button key={l} className="chip hover:text-accent" title={`查看标签「${l}」的邮件`} onClick={() => navigate(`mail/label:${l}`)}>
                {l}
              </button>
            ))}
          </div>

          {/* 垃圾邮件提示：原因 + 一键移回收件箱；链接与图片默认禁用 */}
          {thread.ai_is_spam && !thread.is_trashed && (
            <div className="anim-fade mb-4 rounded-2xl border border-amber/30 bg-amber/10 p-3.5">
              <div className="flex items-start gap-2.5">
                <ShieldAlert size={18} className="mt-0.5 flex-none text-amber" />
                <div className="min-w-0 flex-1">
                  <div className="t-headline">这封邮件在垃圾邮件中</div>
                  <div className="t-footnote mt-0.5 text-fg-2">
                    {thread.spam_reason ? `原因：${thread.spam_reason}。` : ''}
                    {unsafeShown ? '你已显示链接和图片，请谨慎点击。' : '为了你的安全，邮件中的链接和图片已被禁用。'}
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    <button className="btn btn-primary !h-7" onClick={() => junk('notspam')}>
                      <Inbox size={13} /> 不是垃圾邮件
                    </button>
                    <button className="btn btn-secondary !h-7" onClick={() => junk('notspam', { trust: true })}>
                      <ShieldCheck size={13} /> 不是垃圾邮件并信任发件人
                    </button>
                    {!unsafeShown && (
                      <button className="btn btn-ghost !h-7" onClick={() => setUnsafeShown(true)}>
                        显示链接和图片
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
          {imagesBlocked && (
            <div className="anim-fade t-footnote mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-surface-2 px-3 py-2 text-fg-2">
              <ImageOff size={14} className="flex-none text-fg-3" />
              <span className="flex-1">为保护隐私，已阻止下载这封邮件中的外部图片。</span>
              <button className="btn btn-ghost !h-6 !px-2" onClick={() => setImagesShown(true)}>
                显示图片
              </button>
              {remoteSender && (
                <button className="btn btn-ghost !h-6 !px-2" onClick={trustImages}>
                  始终显示来自此发件人的图片
                </button>
              )}
            </div>
          )}
          {aiSpamHint && !thread.ai_is_spam && (
            <div className="anim-fade t-footnote mb-4 flex items-center gap-2 rounded-xl bg-amber/10 px-3 py-2 text-fg-2">
              <OctagonAlert size={14} className="flex-none text-amber" />
              <span className="flex-1">AI 认为这可能是垃圾邮件。</span>
              <button className="btn btn-ghost !h-6 !px-2" onClick={() => junk('spam')}>
                移到垃圾邮件
              </button>
              <button className="btn btn-ghost !h-6 !px-2" onClick={() => setAiSpamHint(false)}>
                忽略
              </button>
            </div>
          )}

          {translation && (
            <div className="anim-fade mb-4 rounded-2xl border border-accent/25 bg-accent-soft p-4">
              <div className="t-footnote mb-1.5 flex items-center gap-1.5 font-semibold text-accent">
                <Languages size={13} /> AI 翻译{translation.label ? ` · ${translation.label}` : ''}
                <button className="ml-auto text-fg-3 hover:text-fg" onClick={() => setTranslation(null)} aria-label="关闭翻译">
                  ×
                </button>
              </div>
              {translation.loading ? <div className="t-footnote text-fg-2">正在翻译…</div> : <div className="t-body whitespace-pre-wrap break-words">{translation.text}</div>}
            </div>
          )}

          {/* AI 摘要与行动项 */}
          {(thread.ai_summary || aiBusy) && (
            <div className="card anim-fade mb-5 rounded-2xl p-4" style={{ background: 'linear-gradient(135deg, color-mix(in srgb, #af52de 8%, var(--surface-solid)), var(--surface-solid) 60%)' }}>
              <div className="t-footnote mb-1.5 flex items-center gap-1.5 font-semibold text-[#af52de]">
                <Sparkles size={13} /> AI 摘要
              </div>
              {aiBusy && !thread.ai_summary ? (
                <div className="t-footnote text-fg-2">正在分析会话…</div>
              ) : (
                <>
                  <p className="t-body text-fg">{thread.ai_summary}</p>
                  {thread.ai_todos.length > 0 && (
                    <div className="mt-3">
                      <div className="t-footnote mb-1 flex items-center gap-1.5 font-semibold text-fg-2">
                        <ListTodo size={13} /> 行动项
                      </div>
                      <ul className="space-y-1">
                        {thread.ai_todos.map((t, i) => (
                          <li key={i} className="t-body flex gap-2">
                            <CircleDot size={12} className="mt-1 flex-none text-accent" /> {t}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="space-y-3">
            {messages.map((m) => (
              <MessageCard
                key={m.id}
                m={m}
                expanded={expanded.has(m.id)}
                onToggle={() =>
                  setExpanded((s) => {
                    const n = new Set(s);
                    if (n.has(m.id)) n.delete(m.id);
                    else n.add(m.id);
                    return n;
                  })
                }
                dark={dark}
                adapt={adapt}
                safe={thread.ai_is_spam && !unsafeShown}
                blockImages={imagesBlocked}
                subject={thread.subject}
                own={ownAddresses}
                starred={thread.is_starred}
                inSpam={thread.ai_is_spam}
                actions={{
                  forwardAsAttachment: () =>
                    m.raw_key &&
                    openComposer({
                      from: pickFrom(m),
                      subject: `Fwd: ${m.subject.replace(/^\s*((re|fw|fwd|回复|转发)\s*[:：]\s*)+/i, '')}`,
                      attachments: [{ key: m.raw_key, filename: `${(m.subject || 'message').slice(0, 60).replace(/[\\/:*?"<>|]/g, '_')}.eml`, mime: 'message/rfc822', size: m.raw_size || 0 }],
                    }),
                  editAndResend: () =>
                    openComposer({
                      from: m.from.address,
                      to: m.to,
                      cc: m.cc,
                      subject: m.subject,
                      body: m.body_source || m.body_text || '',
                      mode: m.body_mode === 'markdown' ? 'markdown' : 'plain',
                    }),
                  trash: () => patch({ is_trashed: true }, '已移到垃圾箱', true),
                  toggleStar: () => patch({ is_starred: !thread.is_starred }, thread.is_starred ? '已取消标记' : '已标记'),
                  junk: (a) => junk(a),
                  block: (pattern) => blockPattern(pattern),
                  changed: () => bump(),
                }}
                onReply={(k) => openComposer(buildReply(m, k))}
                onPreview={(a) => setPreview({ name: a.filename, mime: a.mime_type, size: a.size, path: `/attachments/${a.id}?inline=1`, attachmentId: a.id })}
              />
            ))}
          </div>

          {lastInbound && !thread.is_trashed && <QuickReply threadId={threadId} onSent={load} onExpand={(body, mode) => openComposer(buildReply(lastInbound, 'reply', body, mode))} buildReply={(body, mode) => buildReply(lastInbound, 'reply', body, mode)} />}
        </div>
      </div>
      <FilePreview file={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

/** 顶部工具栏按钮（Outlook 风格）：图标 17px + 文字；主要按钮在工具栏 ≥680px 时显示文字，次要按钮 ≥1000px */
function ToolBtn({
  icon,
  label,
  onClick,
  active,
  danger,
  caret,
  minor,
  wide,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  caret?: boolean;
  /** 次要按钮：工具栏更宽（≥1000px）时才显示文字 */
  minor?: boolean;
  /** 手机等窄工具栏（<480px）时隐藏，改从「更多操作」进入 */
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      className={`${wide ? 'hidden @[480px]:inline-flex' : 'inline-flex'} h-8 min-w-8 flex-none items-center justify-center gap-1 rounded-lg px-1.5 text-[13px] font-medium transition-colors hover:bg-hover @[770px]:px-[7px] ${
        active ? 'bg-accent-soft text-accent' : danger ? 'text-danger' : 'text-fg'
      }`}
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      <span className={`flex ${active || danger ? '' : 'text-fg-2'}`}>{icon}</span>
      <span className={`hidden whitespace-nowrap ${minor ? '@[770px]:inline' : '@[770px]:inline'}`}>{label}</span>
      {caret && <ChevronDown size={13} className="hidden text-fg-3 @[770px]:inline" />}
    </button>
  );
}


interface MessageActions {
  forwardAsAttachment: () => void;
  editAndResend: () => void;
  trash: () => void;
  toggleStar: () => void;
  junk: (a: 'spam' | 'phishing') => void;
  block: (pattern: string) => void;
  changed: () => void;
}

function MessageCard({
  m,
  expanded,
  onToggle,
  dark,
  adapt,
  safe,
  blockImages,
  subject,
  own,
  starred,
  inSpam,
  actions,
  onReply,
  onPreview,
}: {
  blockImages: boolean;
  m: Message;
  expanded: boolean;
  onToggle: () => void;
  dark: boolean;
  adapt: boolean;
  /** 安全模式：禁用链接与外部图片（垃圾邮件） */
  safe: boolean;
  subject: string;
  own: Set<string>;
  starred: boolean;
  inSpam: boolean;
  actions: MessageActions;
  onReply: (k: 'reply' | 'all' | 'forward') => void;
  onPreview: (a: Attachment) => void;
}) {
  const toast = useToast();
  const [showQuotes, setShowQuotes] = useState(false);
  const [hasQuotes, setHasQuotes] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [read, setRead] = useState(m.is_read);
  const [localAdapt, setLocalAdapt] = useState<boolean | null>(null);
  const [translation, setTranslation] = useState<{ loading: boolean; text?: string; label?: string } | null>(null);
  const [immersive, setImmersive] = useState(false);
  const cidMap = useCidMap(expanded && !!m.body_html, m.attachments);
  const files = m.attachments.filter((a) => !a.is_inline || !a.content_id);
  const effAdapt = localAdapt ?? adapt;
  const external = m.direction === 'inbound' && !own.has(m.from.address.toLowerCase());
  const domain = m.from.address.split('@')[1] || '';

  async function toggleRead() {
    try {
      await api.patch(`/messages/${m.id}`, { read: !read });
      setRead(!read);
      toast(read ? '已标记为未读' : '已标记为已读', 'success');
      actions.changed();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  async function translate() {
    const text = (m.body_text || '').trim();
    if (!text) return toast('这封邮件没有可翻译的文字');
    const zh = (text.match(/[一-鿿]/g) || []).length > text.length * 0.2;
    setTranslation({ loading: true });
    try {
      const r = await api.post<{ text: string }>('/ai/rewrite', { text: text.slice(0, 20000), action: zh ? 'translate_en' : 'translate_zh', mode: 'plain' });
      setTranslation({ loading: false, text: r.text, label: zh ? '中文 → 英文' : '翻译为中文' });
    } catch (e) {
      setTranslation(null);
      toast((e as Error).message, 'error');
    }
  }

  if (!expanded) {
    return (
      <button className="card flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left hover:bg-hover" onClick={onToggle}>
        <Avatar addr={m.from} size={28} />
        <span className={`t-headline w-36 flex-none truncate ${read ? '' : 'text-accent'}`}>{displayName(m.from)}</span>
        <span className="t-footnote min-w-0 flex-1 truncate text-fg-2">{(m.body_text || '').replace(/\s+/g, ' ').slice(0, 160)}</span>
        {m.attachments.length > 0 && <Paperclip size={12} className="text-fg-3" />}
        <span className="t-caption flex-none text-fg-3">{formatTime(m.date)}</span>
      </button>
    );
  }

  return (
    <article className="card anim-fade relative rounded-2xl focus-within:z-20">
      <header className="flex items-start gap-3 px-4 pb-2 pt-3.5">
        <Avatar addr={m.from} size={36} />
        <div className="min-w-0 flex-1 cursor-default" onClick={onToggle}>
          <div className="flex items-baseline gap-2">
            {/* 空间不够时先截断地址，名字保持可读 */}
            <span className="t-headline max-w-[70%] flex-none truncate">{displayName(m.from)}</span>
            <span className="t-footnote min-w-0 truncate text-fg-3">&lt;{m.from.address}&gt;</span>
            {m.direction === 'inbound' && <AuthBadge auth={m.auth} />}
          </div>
          {m.direction === 'inbound' && <SpoofWarning from={m.from} />}
          <button className="t-footnote flex items-center gap-1 text-fg-2" onClick={(e) => (e.stopPropagation(), setShowDetails((v) => !v))}>
            发给 {m.to.map(displayName).join('、') || '（无）'}
            {m.cc.length > 0 && `，抄送 ${m.cc.map(displayName).join('、')}`}
            <ChevronDown size={12} className={showDetails ? 'rotate-180' : ''} />
          </button>
          {showDetails && (
            <div className="t-footnote mt-1.5 space-y-0.5 rounded-lg bg-surface-2 p-2.5 text-fg-2">
              <div>发件人：{formatAddress(m.from)}</div>
              <div>收件人：{m.to.map(formatAddress).join(', ')}</div>
              {m.cc.length > 0 && <div>抄送：{m.cc.map(formatAddress).join(', ')}</div>}
              {m.bcc.length > 0 && <div>密送：{m.bcc.map(formatAddress).join(', ')}</div>}
              {m.reply_to && <div>回复至：{m.reply_to}</div>}
              <div>时间：{formatFullTime(m.date)}</div>
              {m.message_id_header && <div className="break-all">Message-ID：{m.message_id_header}</div>}
              {m.direction === 'inbound' && m.auth && (
                <div>
                  发件人验证：SPF {m.auth.spf || '无'} · DKIM {m.auth.dkim || '无'} · DMARC {m.auth.dmarc || '无'}
                </div>
              )}
              {m.direction === 'outbound' && <div>正文模式：{m.body_mode === 'markdown' ? 'Markdown（渲染为 HTML 发送）' : '原样发送（纯文本）'}</div>}
            </div>
          )}
        </div>
        <div className="flex flex-none items-center gap-0.5">
          <span className="t-caption mr-1 hidden text-fg-3 sm:inline" title={formatFullTime(m.date)}>
            {formatTime(m.date)}
          </span>
          <Menu
            align="right"
            width={244}
            trigger={() => (
              <button className="icon-btn" title="更多操作" aria-label="这封邮件的更多操作">
                <MoreHorizontal size={16} />
              </button>
            )}
          >
            {(close) => {
              const run = (fn: () => void) => () => (close(), fn());
              return (
                <>
                  <SubMenu icon={<Reply size={14} />} label="其他回复操作">
                    <MenuItem icon={<ReplyAll size={14} />} onClick={run(() => onReply('all'))}>
                      全部答复
                    </MenuItem>
                    <MenuItem icon={<Forward size={14} />} onClick={run(() => onReply('forward'))}>
                      转发
                    </MenuItem>
                    {m.raw_key && (
                      <MenuItem icon={<Paperclip size={14} />} onClick={run(actions.forwardAsAttachment)}>
                        以附件形式转发
                      </MenuItem>
                    )}
                    {m.direction === 'outbound' && (
                      <MenuItem icon={<Repeat size={14} />} onClick={run(actions.editAndResend)}>
                        重新编辑并发送
                      </MenuItem>
                    )}
                  </SubMenu>
                  <MenuItem icon={<Trash2 size={14} />} onClick={run(actions.trash)}>
                    删除
                  </MenuItem>
                  <MenuItem icon={<Flag size={14} className={starred ? 'fill-current text-danger' : 'text-danger'} />} onClick={run(actions.toggleStar)}>
                    {starred ? '取消标记' : '标记'}
                  </MenuItem>
                  {external && (
                    <>
                      <MenuSep />
                      {!inSpam && (
                        <>
                          <MenuItem icon={<Ban size={14} />} onClick={run(() => actions.junk('spam'))}>
                            报告垃圾邮件
                          </MenuItem>
                          <MenuItem icon={<ShieldAlert size={14} />} onClick={run(() => actions.junk('phishing'))}>
                            报告网络钓鱼
                          </MenuItem>
                        </>
                      )}
                      <SubMenu icon={<ShieldBan size={14} />} label="阻止">
                        <MenuItem onClick={run(() => actions.block(m.from.address))}>
                          <span title={m.from.address}>阻止发件人 {m.from.address}</span>
                        </MenuItem>
                        {domain && (
                          <MenuItem onClick={run(() => actions.block(`@${domain}`))}>
                            <span title={domain}>阻止域名 {domain}</span>
                          </MenuItem>
                        )}
                      </SubMenu>
                    </>
                  )}
                  <MenuSep />
                  <MenuItem icon={<Languages size={14} />} onClick={run(translate)}>
                    翻译
                  </MenuItem>
                  <MenuItem icon={<BookOpen size={14} />} onClick={run(() => setImmersive(true))}>
                    在沉浸式阅读器中显示
                  </MenuItem>
                  <SubMenu icon={<Info size={14} />} label="查看">
                    <MenuItem onClick={run(() => setShowDetails(true))}>邮件详情</MenuItem>
                    {hasQuotes && <MenuItem onClick={run(() => setShowQuotes((v) => !v))}>{showQuotes ? '隐藏引用内容' : '显示引用内容'}</MenuItem>}
                  </SubMenu>
                  <SubMenu icon={<Download size={14} />} label="下载">
                    {m.has_raw && (
                      <MenuItem onClick={run(() => downloadFile(`/messages/${m.id}/raw`, `${(m.subject || 'message').slice(0, 60)}.eml`))}>下载邮件（.eml）</MenuItem>
                    )}
                    {files.length > 0 && (
                      <MenuItem
                        onClick={run(async () => {
                          for (const a of files) await downloadFile(`/attachments/${a.id}`, a.filename);
                        })}
                      >
                        下载全部附件（{files.length}）
                      </MenuItem>
                    )}
                  </SubMenu>
                </>
              );
            }}
          </Menu>
        </div>
      </header>

      {m.status === 'failed' && <div className="t-footnote mx-4 mb-2 rounded-lg bg-danger/10 px-3 py-2 text-danger">发送失败：{m.error}</div>}
      <div className="px-4 pb-4">
        {translation && (
          <div className="anim-fade mb-3 rounded-xl border border-accent/25 bg-accent-soft p-3">
            <div className="t-footnote mb-1 flex items-center gap-1.5 font-semibold text-accent">
              <Languages size={13} /> AI 翻译{translation.label ? ` · ${translation.label}` : ''}
              <button className="ml-auto text-fg-3 hover:text-fg" onClick={() => setTranslation(null)} aria-label="关闭翻译">
                ×
              </button>
            </div>
            {translation.loading ? <div className="t-footnote text-fg-2">正在翻译…</div> : <div className="t-body whitespace-pre-wrap break-words">{translation.text}</div>}
          </div>
        )}
        {m.body_html ? (
          <HtmlEmail html={m.body_html} dark={dark} adapt={effAdapt} safe={safe} blockImages={blockImages} showQuotes={showQuotes} cidMap={cidMap} onHasQuotes={setHasQuotes} />
        ) : (
          <PlainBody text={m.body_text || ''} safe={safe} showQuotes={showQuotes} onHasQuotes={setHasQuotes} />
        )}
        {hasQuotes && (
          <button className="btn btn-ghost mt-1 !h-6 !px-2 !text-[12px]" onClick={() => setShowQuotes((v) => !v)} aria-label="显示或隐藏引用内容">
            <MoreHorizontal size={14} /> {showQuotes ? '隐藏引用内容' : '显示引用内容'}
          </button>
        )}
        {files.length > 0 && (
          <div className="hairline-t mt-3 flex flex-wrap gap-2 pt-3">
            {files.map((a) => (
              <AttachmentChip key={a.id} a={a} onClick={() => onPreview(a)} />
            ))}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn btn-secondary !h-8" onClick={() => onReply('reply')}>
            <Reply size={15} className="text-accent" /> 答复
          </button>
          <button className="btn btn-secondary !h-8" onClick={() => onReply('all')}>
            <ReplyAll size={15} className="text-[#af52de]" /> 全部答复
          </button>
          <button className="btn btn-secondary !h-8" onClick={() => onReply('forward')}>
            <Forward size={15} className="text-accent" /> 转发
          </button>
        </div>
      </div>
      {immersive && createPortal(<ImmersiveReader m={m} subject={subject} onClose={() => setImmersive(false)} />, document.body)}
    </article>
  );
}

/** 沉浸式阅读器：大字号、可调字号与行距、朗读 */
function ImmersiveReader({ m, subject, onClose }: { m: Message; subject: string; onClose: () => void }) {
  const [size, setSize] = useState(() => Number(localStorage.getItem('cm.immersiveSize')) || 20);
  const [speaking, setSpeaking] = useState(false);
  const text = (m.body_text || '').trim();
  useEffect(() => {
    localStorage.setItem('cm.immersiveSize', String(size));
  }, [size]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      window.speechSynthesis?.cancel();
    };
  }, [onClose]);
  function speak() {
    const synth = window.speechSynthesis;
    if (!synth) return;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(`${subject}。${text}`);
    u.lang = /[一-鿿]/.test(text) ? 'zh-CN' : 'en-US';
    u.onend = () => setSpeaking(false);
    synth.speak(u);
    setSpeaking(true);
  }
  return (
    <div className="anim-fade fixed inset-0 z-50 flex flex-col bg-bg">
      <div className="glass hairline-b flex items-center gap-2 px-4 py-2">
        <BookOpen size={16} className="text-accent" />
        <span className="t-headline flex-1 truncate">沉浸式阅读器</span>
        <button className="btn btn-ghost !h-8" onClick={() => setSize((v) => Math.max(14, v - 2))} aria-label="缩小字号">
          A-
        </button>
        <button className="btn btn-ghost !h-8" onClick={() => setSize((v) => Math.min(36, v + 2))} aria-label="放大字号">
          A+
        </button>
        {'speechSynthesis' in window && (
          <button className="btn btn-secondary !h-8" onClick={speak}>
            {speaking ? <CircleStop size={14} /> : <Volume2 size={14} />} {speaking ? '停止朗读' : '朗读'}
          </button>
        )}
        <button className="btn btn-primary !h-8" onClick={onClose}>
          退出
        </button>
      </div>
      <div className="scroll flex-1">
        <article className="mx-auto max-w-[760px] px-6 py-10" style={{ fontSize: size, lineHeight: 1.85 }}>
          <h1 className="mb-2 font-semibold" style={{ fontSize: size * 1.4, lineHeight: 1.3 }}>
            {subject}
          </h1>
          <div className="mb-8 text-fg-2" style={{ fontSize: size * 0.7 }}>
            {formatAddress(m.from)} · {formatFullTime(m.date)}
          </div>
          <div className="whitespace-pre-wrap break-words" style={{ fontFamily: "'Songti SC', 'Noto Serif SC', Georgia, serif" }}>
            {text || '（这封邮件没有文字内容）'}
          </div>
        </article>
      </div>
    </div>
  );
}


function AttachmentChip({ a, onClick }: { a: Attachment; onClick: () => void }) {
  const kind = fileKind(a.filename, a.mime_type);
  return (
    <button className="flex max-w-[260px] items-center gap-2.5 rounded-xl border border-line bg-surface-2 px-3 py-2 text-left hover:border-accent" onClick={onClick} title="点击预览">
      <div className="flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-accent-soft text-accent">
        {kind === 'image' ? <ImageIcon size={16} /> : kind === 'other' ? <Paperclip size={16} /> : <FileText size={16} />}
      </div>
      <div className="min-w-0">
        <div className="truncate text-[12.5px] font-medium">{a.filename}</div>
        <div className="t-caption text-fg-3">{formatSize(a.size)}</div>
      </div>
    </button>
  );
}

/** 纯文本正文：保留原始换行，自动识别链接，折叠 ">" 引用 */
function PlainBody({ text, safe, showQuotes, onHasQuotes }: { text: string; safe: boolean; showQuotes: boolean; onHasQuotes: (v: boolean) => void }) {
  const blocks = useMemo(() => {
    const out: { quote: boolean; text: string }[] = [];
    for (const line of text.split('\n')) {
      const quote = /^\s*>/.test(line) || /^在 .+写道：$|^On .+wrote:$/.test(line.trim());
      const lastB = out[out.length - 1];
      if (lastB && lastB.quote === quote) lastB.text += `\n${line}`;
      else out.push({ quote, text: line });
    }
    return out;
  }, [text]);
  const has = blocks.some((b) => b.quote);
  useEffect(() => onHasQuotes(has), [has, onHasQuotes]);
  return (
    <div className="t-body whitespace-pre-wrap break-words leading-[1.65] text-fg">
      {blocks.map((b, i) =>
        b.quote ? (
          showQuotes && (
            <div key={i} className="my-1 border-l-2 border-line-strong pl-3 text-fg-2">
              <Linkify text={b.text} safe={safe} />
            </div>
          )
        ) : (
          <Linkify key={i} text={b.text} safe={safe} />
        ),
      )}
    </div>
  );
}

function Linkify({ text, safe }: { text: string; safe?: boolean }) {
  if (safe) return <>{text}</>;
  const parts = text.split(/(https?:\/\/[^\s<>"']+)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="text-accent underline-offset-2 hover:underline">
            {p}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

/** 发件人验证标识：SPF / DKIM / DMARC */
function AuthBadge({ auth }: { auth: Message['auth'] }) {
  if (!auth || (!auth.spf && !auth.dkim && !auth.dmarc)) return null;
  const detail = `SPF ${auth.spf || '无'} · DKIM ${auth.dkim || '无'} · DMARC ${auth.dmarc || '无'}`;
  const failed = auth.dmarc === 'fail' || (auth.spf === 'fail' && auth.dkim !== 'pass');
  if (failed)
    return (
      <span className="badge flex-none !bg-danger/12 !text-danger" title={detail}>
        <ShieldAlert size={11} /> 未通过发件人验证
      </span>
    );
  if (auth.dmarc === 'pass' || auth.dkim === 'pass' || auth.spf === 'pass')
    return (
      <span className="flex flex-none items-center text-success" title={`已验证发件人：${detail}`}>
        <ShieldCheck size={13} />
      </span>
    );
  return null;
}

/** 仿冒提醒：显示名称里包含与实际发件地址不同的邮箱 */
function SpoofWarning({ from }: { from: Address }) {
  const inName = from.name?.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)?.[0];
  if (!inName || inName.toLowerCase() === from.address.toLowerCase()) return null;
  return (
    <div className="t-footnote mt-1 flex items-center gap-1 text-amber">
      <ShieldAlert size={12} /> 显示名称中的 {inName} 与实际发件地址不一致，小心仿冒
    </div>
  );
}

function useCidMap(enabled: boolean, attachments: Attachment[]): Record<string, string> {
  const [map, setMap] = useState<Record<string, string>>({});
  const inline = attachments.filter((a) => a.content_id);
  const key = inline.map((a) => a.id).join(',');
  useEffect(() => {
    if (!enabled || !inline.length) return;
    let alive = true;
    const urls: string[] = [];
    Promise.all(
      inline.map(async (a) => {
        const blob = await api.blob(`/attachments/${a.id}?inline=1`);
        const url = URL.createObjectURL(blob);
        urls.push(url);
        return [a.content_id!, url] as const;
      }),
    )
      .then((pairs) => alive && setMap(Object.fromEntries(pairs)))
      .catch(() => {});
    return () => {
      alive = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  return map;
}

/** 快捷回复：支持 Markdown / 原样 双模式与 AI 语气草稿 */
function QuickReply({
  threadId,
  onSent,
  onExpand,
  buildReply,
}: {
  threadId: string;
  onSent: () => void;
  onExpand: (body: string, mode: 'markdown' | 'plain') => void;
  buildReply: (body: string, mode: 'markdown' | 'plain') => ComposeInit;
}) {
  const toast = useToast();
  const { bump } = useApp();
  const [body, setBody] = useState('');
  const [mode, setMode] = useState<'markdown' | 'plain'>(() => (localStorage.getItem('cm.composeMode') as 'markdown' | 'plain') || 'markdown');
  const [tone, setTone] = useState('professional');
  const [busy, setBusy] = useState<'' | 'ai' | 'send'>('');

  async function aiDraft() {
    setBusy('ai');
    try {
      const r = await api.post<{ text: string }>('/ai/reply', { threadId, tone, mode, instructions: body.trim() || undefined });
      setBody(r.text);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy('');
    }
  }

  async function send() {
    if (!body.trim()) return;
    setBusy('send');
    try {
      const init = buildReply(body, mode);
      // 快捷回复不附带引用原文：发送内容即输入内容
      await api.post('/compose/send', { ...init, body, mode, to: init.to, cc: [], attachments: [] });
      toast('已发送', 'success');
      setBody('');
      bump();
      onSent();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="card mt-5 rounded-2xl p-3">
      <textarea
        className={`input min-h-[96px] resize-y !bg-transparent !border-0 !shadow-none ${mode === 'markdown' ? 'font-mono !text-[13px]' : ''}`}
        placeholder={mode === 'markdown' ? '快速回复（支持 Markdown）… 也可以写下要点，让 AI 帮你起草' : '快速回复（原样发送）… 也可以写下要点，让 AI 帮你起草'}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && send()}
        aria-label="快速回复"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Segmented
          value={mode}
          onChange={(v) => (setMode(v), localStorage.setItem('cm.composeMode', v))}
          options={[
            { value: 'markdown', label: 'Markdown' },
            { value: 'plain', label: '原样发送' },
          ]}
        />
        <div className="flex items-center gap-1 rounded-[9px] border border-line bg-surface-2 p-0.5">
          <select className="h-[26px] bg-transparent px-1.5 text-[12px] text-fg-2 outline-none" value={tone} onChange={(e) => setTone(e.target.value)} aria-label="AI 回复语气">
            {TONES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          <button className="btn !h-[26px] !px-2 !text-[12px] text-[#af52de] hover:bg-hover" onClick={aiDraft} disabled={!!busy}>
            {busy === 'ai' ? <Spinner size={13} /> : <Wand2 size={13} />} AI 起草
          </button>
        </div>
        <div className="flex-1" />
        <button className="icon-btn" title="在写信台中打开（含引用、附件、抄送）" aria-label="展开到写信台" onClick={() => onExpand(body, mode)}>
          <Maximize2 size={15} />
        </button>
        <button className="btn btn-primary" onClick={send} disabled={!body.trim() || !!busy}>
          {busy === 'send' ? <Spinner size={14} className="!text-white" /> : <Send size={14} />} 发送
        </button>
      </div>
    </div>
  );
}
