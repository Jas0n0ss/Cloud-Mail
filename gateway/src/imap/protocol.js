/** IMAP 协议的纯函数：命令解析、序列集合、日期格式，不碰网络和会话状态 */

export const FOLDERS = ['INBOX', 'Sent', 'Drafts', 'Archive', 'Junk', 'Trash'];
export const SPECIAL = { Sent: '\\Sent', Drafts: '\\Drafts', Archive: '\\Archive', Junk: '\\Junk', Trash: '\\Trash' };

/** 把文本与 literal 片段解析成 token 树：字符串 / Buffer / 数组 / null(NIL) */
export function tokenize(chunks) {
  const toks = [];
  const stack = [toks];
  const push = (t) => stack[stack.length - 1].push(t);
  for (const ch of chunks) {
    if (Buffer.isBuffer(ch)) {
      push({ lit: ch });
      continue;
    }
    const s = ch;
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === ' ') {
        i++;
        continue;
      }
      if (c === '(') {
        const arr = [];
        push(arr);
        stack.push(arr);
        i++;
        continue;
      }
      if (c === ')') {
        if (stack.length > 1) stack.pop();
        i++;
        continue;
      }
      if (c === '"') {
        let out = '';
        i++;
        while (i < s.length && s[i] !== '"') {
          if (s[i] === '\\' && i + 1 < s.length) i++;
          out += s[i++];
        }
        i++;
        push({ q: out });
        continue;
      }
      // atom：允许中间出现 [...]（BODY[HEADER.FIELDS (A B)]<0.10>）
      let out = '';
      while (i < s.length && s[i] !== ' ' && s[i] !== ')' && s[i] !== '(') {
        if (s[i] === '[') {
          const end = s.indexOf(']', i);
          const stop = end < 0 ? s.length : end + 1;
          out += s.slice(i, stop);
          i = stop;
          continue;
        }
        out += s[i++];
      }
      push(out.toUpperCase() === 'NIL' ? null : out);
    }
  }
  return toks;
}

/** token → 字符串（atom / 引号字符串 / literal） */
export function str(t) {
  if (t === null || t === undefined) return '';
  if (typeof t === 'string') return t;
  if (t.q !== undefined) return t.q;
  if (t.lit) return t.lit.toString('utf8');
  return '';
}

/** 解码 IMAP modified UTF-7 文件夹名（只需要识别我们自己的英文名，原样返回） */
export function folderName(t) {
  const s = str(t).replace(/^\/+|\/+$/g, '');
  const f = FOLDERS.find((x) => x.toLowerCase() === s.toLowerCase());
  return f || null;
}

/** 序列集合 → 判断函数 */
export function seqSet(spec, max) {
  const ranges = String(spec)
    .split(',')
    .map((p) => {
      const [a, b] = p.split(':');
      const n = (x) => (x === '*' ? max : Number(x));
      const lo = n(a);
      const hi = b === undefined ? lo : n(b);
      return [Math.min(lo, hi), Math.max(lo, hi)];
    });
  return (x) => ranges.some(([lo, hi]) => x >= lo && x <= hi);
}

export function uidSetString(uids) {
  return uids.join(',');
}

export function imapDate(ms) {
  const d = new Date(ms || Date.now());
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}-${mon}-${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} +0000`;
}

export function parseSearchDate(s) {
  const t = Date.parse(String(s).replace(/-/g, ' '));
  if (Number.isNaN(t)) return null;
  const d = new Date(t);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

export class Bad extends Error {}
export class No extends Error {
  constructor(msg, code) {
    super(msg);
    this.code = code;
  }
}
