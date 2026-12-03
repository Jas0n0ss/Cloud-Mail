/**
 * 外部 HTML 邮件安全渲染
 *  - DOMPurify 清洗（去脚本、事件、表单、iframe 等）
 *  - 沙盒 iframe（不含 allow-scripts，任何脚本都不会执行）+ CSP
 *  - 深色模式：默认「适配深色阅读」（智能反色 + 图片还原），可一键切回「原始配色」
 *  - 折叠引用内容（Gmail / Outlook / Apple Mail 常见引用块）
 */
import DOMPurify from 'dompurify';
import { useEffect, useMemo, useRef, useState } from 'react';

const QUOTE_SELECTORS = ['.gmail_quote', 'blockquote[type="cite"]', '.yahoo_quoted', '#divRplyFwdMsg', '#appendonsend', '.moz-cite-prefix'];

export default function HtmlEmail({
  html,
  dark,
  adapt,
  safe = false,
  blockImages = false,
  showQuotes,
  cidMap,
  onHasQuotes,
}: {
  html: string;
  dark: boolean;
  adapt: boolean;
  /** 安全模式（垃圾邮件）：禁用所有链接与外部图片，只保留内嵌图片 */
  safe?: boolean;
  /** 只阻止外部图片、字体和样式（防追踪），链接照常可点 */
  blockImages?: boolean;
  showQuotes: boolean;
  cidMap: Record<string, string>;
  onHasQuotes?: (v: boolean) => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(120);

  const clean = useMemo(() => {
    let s = DOMPurify.sanitize(html, {
      WHOLE_DOCUMENT: false,
      FORCE_BODY: true,
      ADD_TAGS: ['style'],
      ADD_ATTR: ['target'],
      FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'base', 'meta', 'link'],
      ALLOW_UNKNOWN_PROTOCOLS: false,
      ADD_URI_SAFE_ATTR: [],
    });
    if (safe) {
      // 去掉链接地址，避免误点钓鱼链接
      s = s.replace(/\shref\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    }
    // 内嵌图片 cid: → 已下载的 blob URL
    s = s.replace(/(["'(])cid:([^"')\s]+)/gi, (m, q: string, cid: string) => (cidMap[cid] ? `${q}${cidMap[cid]}` : m));
    return s;
  }, [html, cidMap, safe]);

  const hasQuotes = useMemo(() => /gmail_quote|type="cite"|yahoo_quoted|divRplyFwdMsg|appendonsend|moz-cite-prefix/.test(clean), [clean]);
  useEffect(() => onHasQuotes?.(hasQuotes), [hasQuotes, onHasQuotes]);

  const doc = useMemo(() => {
    const darkAdapt = dark && adapt;
    const noRemote = safe || blockImages;
    const css = `
      html, body { margin: 0; padding: 0; }
      body { font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Helvetica Neue', sans-serif;
             font-size: 14px; line-height: 1.6; color: #1d1d1f; background: #ffffff; word-wrap: break-word; overflow-wrap: anywhere; padding: 16px 18px; }
      img { max-width: 100%; height: auto; }
      table { max-width: 100% !important; }
      pre, code { white-space: pre-wrap; font-family: 'SF Mono', Menlo, monospace; line-height: 1.65; }
      a { color: #0066cc; }
      ${safe ? 'a { pointer-events: none; cursor: default; color: inherit; text-decoration: underline dotted; }' : ''}
      ${noRemote ? 'img:not([src^="blob:"]):not([src^="data:"]) { display: none !important; }' : ''}
      ${showQuotes ? '' : `${QUOTE_SELECTORS.join(',')} { display: none !important; }`}
      ${
        darkAdapt
          ? /* 智能深色：整体反色+色相回转，使白底黑字变为深灰底柔白字；图片/视频再反转回原色 */
            `html { filter: invert(0.9) hue-rotate(180deg); background: #f2f2f2; }
             body { background: #f2f2f2 !important; }
             img, video, picture, svg, [style*="background-image"] { filter: invert(1) hue-rotate(180deg) brightness(0.92); }`
          : dark
            ? `html { background: #ffffff; }`
            : ''
      }
    `;
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${noRemote ? 'data: blob:' : '* data: blob:'}; style-src 'unsafe-inline'${noRemote ? '' : ' *'}; font-src ${noRemote ? 'data:' : '* data:'}; media-src ${noRemote ? 'data: blob:' : '* data: blob:'};"><meta name="referrer" content="no-referrer"><base target="_blank"><style>${css}</style></head><body>${clean}</body></html>`;
  }, [clean, dark, adapt, showQuotes, safe, blockImages]);

  useEffect(() => {
    const iframe = ref.current;
    if (!iframe) return;
    let ro: ResizeObserver | null = null;
    const measure = () => {
      const d = iframe.contentDocument;
      if (!d?.documentElement) return;
      setHeight(Math.max(60, Math.ceil(d.documentElement.scrollHeight)));
    };
    const onLoad = () => {
      measure();
      const d = iframe.contentDocument;
      if (d?.body) {
        ro = new ResizeObserver(measure);
        ro.observe(d.body);
        d.querySelectorAll('img').forEach((img) => img.addEventListener('load', measure));
      }
    };
    iframe.addEventListener('load', onLoad);
    return () => {
      iframe.removeEventListener('load', onLoad);
      ro?.disconnect();
    };
  }, [doc]);

  return (
    <iframe
      ref={ref}
      title="邮件正文"
      // 不包含 allow-scripts：邮件中的任何脚本都无法执行；allow-same-origin 仅用于测量高度
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      srcDoc={doc}
      className={`block w-full overflow-hidden rounded-xl border-0 ${dark && !adapt ? 'ring-1 ring-line' : ''}`}
      style={{ height, colorScheme: 'light' }}
    />
  );
}
