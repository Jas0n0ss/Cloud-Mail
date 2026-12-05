import { Archive, ArchiveRestore, ChevronDown, ChevronLeft, CircleDot, Contrast, Download, Fish, FolderInput, RefreshCw, Globe, Ban, BookOpen, Flag, Languages, Inbox, ListTodo, MoreHorizontal, OctagonAlert, Paperclip, ShieldAlert, ImageOff, ShieldBan, ShieldCheck, Sparkles, Tag, Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, downloadFile } from '../lib/api';
import { formatAddress, formatFullTime } from '../lib/format';
import { navigate } from '../lib/router';
import { useApp } from '../lib/store';
import { useTheme } from '../lib/theme';
import type { Address, Attachment, ComposeInit, Folder, Message, Thread } from '../lib/types';
import { CATEGORY } from '../pages/Mail';
import FilePreview, { type PreviewFile } from './FilePreview';
import { Menu, MenuItem, MenuSep, Spinner, useToast } from './ui';
import { MessageCard, ImmersiveReader } from './MessageCard';
import { QuickReply } from './QuickReply';

type AttachmentWithKey = Attachment & { r2_key?: string };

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
