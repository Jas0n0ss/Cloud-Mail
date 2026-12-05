/**
 * R2 文件 / 邮件附件在线预览器：图片、PDF、Markdown、代码 / 文本，其余类型提供下载
 */
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';
import { Download, FileQuestion, HardDriveUpload, X } from 'lucide-react';
import { Marked } from 'marked';
import { useEffect, useMemo, useState } from 'react';
import { api, downloadFile } from '../lib/api';
import { CODE_EXT, fileKind, formatSize } from '../lib/format';
import { Spinner, useToast } from './ui';

const md = new Marked({ gfm: true, breaks: false });

export interface PreviewFile {
  name: string;
  mime: string;
  size: number;
  /** API 路径，例如 /attachments/att_x 或 /files/download?path=... */
  path: string;
  attachmentId?: string;
}

const MAX_TEXT = 2 * 1024 * 1024;

export function renderMarkdownSafe(src: string): string {
  const html = md.parse(src, { async: false }) as string;
  const clean = DOMPurify.sanitize(html);
  // 代码块语法高亮
  const doc = new DOMParser().parseFromString(clean, 'text/html');
  doc.querySelectorAll('pre code').forEach((el) => {
    const lang = [...el.classList].find((c) => c.startsWith('language-'))?.slice(9);
    try {
      const r = lang && hljs.getLanguage(lang) ? hljs.highlight(el.textContent || '', { language: lang }) : hljs.highlightAuto(el.textContent || '');
      el.innerHTML = r.value;
      el.classList.add('hljs');
    } catch {
      /* ignore */
    }
  });
  doc.querySelectorAll('a').forEach((a) => {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });
  return doc.body.innerHTML;
}

export default function FilePreview({ file, onClose }: { file: PreviewFile | null; onClose: () => void }) {
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kind = file ? fileKind(file.name, file.mime) : 'other';

  useEffect(() => {
    if (!file) return;
    let objectUrl: string | null = null;
    let alive = true;
    setUrl(null);
    setText(null);
    setError(null);
    if (kind === 'other') return;
    if (kind !== 'image' && kind !== 'pdf' && file.size > MAX_TEXT) {
      setError('文件较大，请下载后查看');
      return;
    }
    api
      .blob(file.path)
      .then(async (blob) => {
        if (!alive) return;
        if (kind === 'image' || kind === 'pdf') {
          const typed = new Blob([blob], { type: kind === 'pdf' ? 'application/pdf' : file.mime || blob.type });
          objectUrl = URL.createObjectURL(typed);
          setUrl(objectUrl);
        } else {
          setText(await blob.text());
        }
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file, kind]);

  useEffect(() => {
    if (!file) return;
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [file, onClose]);

  const highlighted = useMemo(() => {
    if (text == null || !file) return '';
    if (kind === 'markdown') return renderMarkdownSafe(text);
    if (kind === 'code' || kind === 'html') {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const lang = kind === 'html' ? 'xml' : CODE_EXT[ext];
      try {
        return lang && hljs.getLanguage(lang) ? hljs.highlight(text, { language: lang }).value : hljs.highlightAuto(text).value;
      } catch {
        return '';
      }
    }
    return '';
  }, [text, kind, file]);

  if (!file) return null;

  async function saveToDrive() {
    if (!file?.attachmentId) return;
    try {
      const r = await api.post<{ path: string }>('/files/save-attachment', { attachmentId: file.attachmentId });
      toast(`已保存到云盘：${r.path}`, 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <div className="anim-fade fixed inset-0 z-[60] flex items-center justify-center bg-black/40 md:p-4 dark:bg-black/60" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="elevated anim-pop flex h-full w-full max-w-5xl flex-col overflow-hidden md:h-[88vh] md:rounded-2xl" role="dialog" aria-modal="true" aria-label={`预览 ${file.name}`}>
        <div className="glass hairline-b flex items-center gap-3 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="t-headline truncate">{file.name}</div>
            <div className="t-caption text-fg-2">
              {file.mime || '未知类型'} · {formatSize(file.size)}
            </div>
          </div>
          {file.attachmentId && (
            <button className="btn btn-ghost" onClick={saveToDrive}>
              <HardDriveUpload size={14} /> <span className="hidden sm:inline">存到云盘</span>
            </button>
          )}
          <button className="btn btn-secondary" onClick={() => downloadFile(file.path, file.name).catch((e) => toast(e.message, 'error'))}>
            <Download size={14} /> <span className="hidden sm:inline">下载</span>
          </button>
          <button className="icon-btn" onClick={onClose} aria-label="关闭预览">
            <X size={17} />
          </button>
        </div>
        <div className="scroll min-h-0 flex-1 bg-bg">
          {error ? (
            <Centered>
              <div className="text-danger">{error}</div>
            </Centered>
          ) : kind === 'other' ? (
            <Centered>
              <FileQuestion size={44} strokeWidth={1.2} className="text-fg-3" />
              <div className="t-headline mt-2 text-fg-2">该类型暂不支持在线预览</div>
              <button className="btn btn-primary mt-3" onClick={() => downloadFile(file.path, file.name)}>
                <Download size={14} /> 下载文件
              </button>
            </Centered>
          ) : kind === 'image' ? (
            url ? (
              <div className="flex min-h-full items-center justify-center p-6">
                <img src={url} alt={file.name} className="max-h-[78vh] max-w-full rounded-lg object-contain shadow-lg" />
              </div>
            ) : (
              <Loading />
            )
          ) : kind === 'pdf' ? (
            url ? <iframe src={url} title={file.name} className="h-full w-full border-0" /> : <Loading />
          ) : text == null ? (
            <Loading />
          ) : kind === 'markdown' ? (
            <article className="prose-cm mx-auto max-w-3xl px-8 py-7" dangerouslySetInnerHTML={{ __html: highlighted }} />
          ) : kind === 'code' || kind === 'html' ? (
            <CodeView html={highlighted} text={text} />
          ) : (
            <pre className="code-view whitespace-pre-wrap break-words px-6 py-5 text-fg">{text}</pre>
          )}
        </div>
      </div>
    </div>
  );
}

function CodeView({ html, text }: { html: string; text: string }) {
  const lines = text.split('\n').length;
  return (
    <div className="code-view flex min-w-max px-2 py-4">
      <div className="select-none pr-4 text-right text-fg-3" aria-hidden>
        {Array.from({ length: lines }, (_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      {html ? <pre className="hljs m-0 whitespace-pre" dangerouslySetInnerHTML={{ __html: html }} /> : <pre className="m-0 whitespace-pre">{text}</pre>}
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center p-10 text-center">{children}</div>;
}
function Loading() {
  return (
    <Centered>
      <Spinner size={22} />
    </Centered>
  );
}
