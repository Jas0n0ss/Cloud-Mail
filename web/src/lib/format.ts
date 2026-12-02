import type { Address } from './types';

export function formatTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return '昨天';
  if (now.getTime() - ts < 6 * 86400_000) return d.toLocaleDateString('zh-CN', { weekday: 'short' });
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`;
  return d.toLocaleDateString('zh-CN');
}

export function formatFullTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });
}

export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function displayName(a: Address | undefined | null): string {
  if (!a) return '';
  return a.name || a.address.split('@')[0];
}

export function formatAddress(a: Address): string {
  return a.name ? `${a.name} <${a.address}>` : a.address;
}

export function initials(a: Address | string): string {
  const s = typeof a === 'string' ? a : a.name || a.address;
  const t = s.trim();
  if (!t) return '?';
  if (/^[一-龥]/.test(t)) return t.slice(-2).length === 2 && t.length > 2 ? t.slice(-2) : t.slice(0, 2);
  const parts = t.split(/[\s._@-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || t[0].toUpperCase();
}

const AVATAR_COLORS = ['#ff9500', '#ff2d55', '#af52de', '#5856d6', '#007aff', '#32ade6', '#34c759', '#a2845e', '#ff3b30', '#00c7be'];
export function avatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
  doc.querySelectorAll('p,div,li,tr,h1,h2,h3,h4').forEach((el) => el.append('\n'));
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

export function fileKind(name: string, mime: string): 'image' | 'pdf' | 'markdown' | 'code' | 'text' | 'html' | 'other' {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif'].includes(ext)) return 'image';
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (['md', 'markdown', 'mdx'].includes(ext) || mime === 'text/markdown') return 'markdown';
  if (['html', 'htm'].includes(ext)) return 'html';
  if (CODE_EXT[ext]) return 'code';
  if (mime.startsWith('text/') || ['txt', 'log', 'csv', 'tsv', 'ini', 'conf', 'env', 'eml'].includes(ext) || mime === 'application/json') return 'text';
  return 'other';
}

export const CODE_EXT: Record<string, string> = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
  json: 'json', py: 'python', rb: 'ruby', go: 'go', rs: 'rust', java: 'java', kt: 'kotlin', swift: 'swift',
  c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', hpp: 'cpp', cs: 'csharp', php: 'php', sh: 'bash', bash: 'bash', zsh: 'bash',
  yml: 'yaml', yaml: 'yaml', toml: 'ini', xml: 'xml', css: 'css', scss: 'scss', sql: 'sql', vue: 'xml', dart: 'dart',
  lua: 'lua', r: 'r', pl: 'perl', dockerfile: 'dockerfile', makefile: 'makefile', diff: 'diff', patch: 'diff',
};
