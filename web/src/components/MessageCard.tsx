import { ChevronDown, Download, FileText, Forward, Ban, BookOpen, CircleStop, Flag, Info, Languages, Repeat, Volume2, Image as ImageIcon, MoreHorizontal, Paperclip, Reply, ReplyAll, ShieldAlert, ShieldBan, ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, downloadFile } from '../lib/api';
import { displayName, fileKind, formatAddress, formatFullTime, formatSize, formatTime } from '../lib/format';
import type { Address, Attachment, Message } from '../lib/types';
import HtmlEmail from './HtmlEmail';
import { Avatar, Menu, MenuItem, MenuSep, SubMenu, useToast } from './ui';

interface MessageActions {
  forwardAsAttachment: () => void;
  editAndResend: () => void;
  trash: () => void;
  toggleStar: () => void;
  junk: (a: 'spam' | 'phishing') => void;
  block: (pattern: string) => void;
  changed: () => void;
}

export function MessageCard({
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
export function ImmersiveReader({ m, subject, onClose }: { m: Message; subject: string; onClose: () => void }) {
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
