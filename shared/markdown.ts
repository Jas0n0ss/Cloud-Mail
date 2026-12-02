/**
 * Markdown → 邮件 HTML 渲染（前后端共用）
 * 写信台的实时预览与 Worker 发信使用同一份渲染逻辑，保证"所见即所发"。
 */
import { Marked } from 'marked';

const marked = new Marked({ gfm: true, breaks: true, async: false });

/** 去掉脚本、事件属性、javascript: 链接等邮件客户端不允许的内容 */
function scrub(html: string): string {
  return html
    .replace(/<(script|iframe|object|embed|form|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|iframe|object|embed|form|input|button|meta|link)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

export function renderMarkdownFragment(md: string): string {
  return scrub(marked.parse(md || '') as string);
}

/** 内联样式：多数邮件客户端（Gmail / Outlook）会忽略 <style>，因此把关键样式写到标签上 */
const INLINE: Record<string, string> = {
  h1: 'font-size:24px;line-height:1.3;margin:20px 0 10px;font-weight:700;',
  h2: 'font-size:20px;line-height:1.35;margin:18px 0 8px;font-weight:700;',
  h3: 'font-size:17px;line-height:1.4;margin:16px 0 6px;font-weight:600;',
  h4: 'font-size:15px;margin:14px 0 6px;font-weight:600;',
  p: 'margin:0 0 12px;',
  ul: 'margin:0 0 12px;padding-left:24px;',
  ol: 'margin:0 0 12px;padding-left:24px;',
  li: 'margin:2px 0;',
  blockquote: 'margin:0 0 12px;padding:4px 14px;border-left:3px solid #d2d2d7;color:#515154;',
  pre: 'margin:0 0 12px;padding:12px 14px;background:#f5f5f7;border-radius:8px;overflow:auto;font-size:13px;line-height:1.55;',
  code: 'font-family:SFMono-Regular,Menlo,Consolas,monospace;font-size:0.92em;background:#f5f5f7;padding:1px 5px;border-radius:4px;',
  table: 'border-collapse:collapse;margin:0 0 12px;',
  th: 'border:1px solid #d2d2d7;padding:6px 10px;background:#f5f5f7;text-align:left;',
  td: 'border:1px solid #d2d2d7;padding:6px 10px;',
  a: 'color:#0071e3;text-decoration:none;',
  hr: 'border:none;border-top:1px solid #d2d2d7;margin:18px 0;',
  img: 'max-width:100%;height:auto;',
};

function inlineStyles(html: string): string {
  let out = html.replace(/<(h[1-4]|p|ul|ol|li|blockquote|pre|table|th|td|a|hr|img|code)(\s[^>]*)?>/gi, (m, tag: string, attrs = '') => {
    const t = tag.toLowerCase();
    const style = INLINE[t];
    if (!style || /\sstyle=/i.test(attrs)) return m;
    const selfClose = attrs.endsWith('/');
    const a = selfClose ? attrs.slice(0, -1) : attrs;
    return `<${tag}${a} style="${style}"${selfClose ? ' /' : ''}>`;
  });
  // <pre><code> 内的 code 不需要额外背景
  out = out.replace(/(<pre[^>]*>)<code style="[^"]*"/gi, '$1<code style="font-family:SFMono-Regular,Menlo,Consolas,monospace;"');
  return out;
}

/** 生成完整的邮件 HTML 文档（Markdown 模式发信使用） */
export function renderMarkdownEmail(md: string, opts: { signatureHtml?: string } = {}): string {
  const body = inlineStyles(renderMarkdownFragment(md));
  const sig = opts.signatureHtml ? `<div style="margin-top:20px;">${opts.signatureHtml}</div>` : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;"><div style="font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','PingFang SC','Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.65;color:#1d1d1f;max-width:720px;">${body}${sig}</div></body></html>`;
}
