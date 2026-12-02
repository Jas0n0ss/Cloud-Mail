/**
 * IMAP 需要的 MIME 结构解析：ENVELOPE、BODYSTRUCTURE、按 section 取字节。
 *
 * 全程按字节处理：原文 Buffer 用 latin1 转成字符串，字符下标 = 字节下标，取出的片段再转回 Buffer。
 */

/** 找到头部与正文的分界（\r\n\r\n 或 \n\n），返回正文起点 */
function splitHeader(s, start, end) {
  if (s.startsWith('\r\n', start)) return { headerEnd: start + 2, bodyStart: start + 2 };
  if (s.startsWith('\n', start)) return { headerEnd: start + 1, bodyStart: start + 1 };
  let i = start;
  while (i < end) {
    const nl = s.indexOf('\n', i);
    if (nl < 0 || nl >= end) break;
    const next = nl + 1;
    if (s.startsWith('\r\n', next)) return { headerEnd: next + 2, bodyStart: next + 2 };
    if (s.startsWith('\n', next)) return { headerEnd: next + 1, bodyStart: next + 1 };
    i = next;
  }
  return { headerEnd: end, bodyStart: end };
}

/** 解析头部为 [{key, value(原始、已展开折行)}] */
export function parseHeaders(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  for (const line of lines) {
    if (!line) continue;
    if (/^[ \t]/.test(line) && out.length) {
      out[out.length - 1].value += ' ' + line.trim();
      continue;
    }
    const i = line.indexOf(':');
    if (i <= 0) continue;
    out.push({ key: line.slice(0, i).trim(), value: line.slice(i + 1).trim() });
  }
  return out;
}

function header(headers, name) {
  const h = headers.find((x) => x.key.toLowerCase() === name);
  return h ? h.value : null;
}

/** 解析 Content-Type / Content-Disposition 的参数 */
export function parseParams(value) {
  const parts = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '"' && value[i - 1] !== '\\') q = !q;
    if (ch === ';' && !q) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  const main = parts.shift().trim();
  const params = [];
  for (const p of parts) {
    const i = p.indexOf('=');
    if (i <= 0) continue;
    let v = p.slice(i + 1).trim();
    if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1).replace(/\\(.)/g, '$1');
    params.push([p.slice(0, i).trim().toLowerCase(), v]);
  }
  return { main, params };
}

/**
 * 解析一个 MIME 实体（整封邮件或其中一部分）
 * @returns 节点 {start, headerEnd, bodyStart, end, headers, type, subtype, params, children, message}
 */
function parseEntity(s, start, end, defaultType = 'text/plain') {
  const { headerEnd, bodyStart } = splitHeader(s, start, end);
  const headers = parseHeaders(s.slice(start, headerEnd));
  const ct = parseParams(header(headers, 'content-type') || defaultType);
  let [type, subtype] = ct.main.toLowerCase().split('/');
  if (!subtype) [type, subtype] = defaultType.split('/');
  const node = { start, headerEnd, bodyStart, end, headers, type, subtype, params: ct.params, children: [], message: null };

  if (type === 'multipart') {
    const boundary = (ct.params.find(([k]) => k === 'boundary') || [])[1];
    if (boundary) node.children = splitMultipart(s, bodyStart, end, boundary, subtype === 'digest' ? 'message/rfc822' : 'text/plain');
  } else if (type === 'message' && (subtype === 'rfc822' || subtype === 'global')) {
    node.message = parseEntity(s, bodyStart, end);
  }
  return node;
}

function splitMultipart(s, start, end, boundary, childDefault) {
  const delim = '--' + boundary;
  const children = [];
  // 找所有分隔行：必须位于行首
  const marks = [];
  let i = start;
  while (i < end) {
    const at = s.indexOf(delim, i);
    if (at < 0 || at >= end) break;
    const lineStart = at === start || s[at - 1] === '\n';
    if (lineStart) {
      const close = s.startsWith('--', at + delim.length);
      let lineEnd = s.indexOf('\n', at);
      if (lineEnd < 0 || lineEnd > end) lineEnd = end;
      else lineEnd += 1;
      // 分隔符前的换行属于分隔符
      let before = at;
      if (before > start && s[before - 1] === '\n') before--;
      if (before > start && s[before - 1] === '\r') before--;
      marks.push({ before, after: lineEnd, close });
      if (close) break;
    }
    i = at + delim.length;
  }
  for (let k = 0; k < marks.length - 1; k++) {
    if (marks[k].close) break;
    children.push(parseEntity(s, marks[k].after, Math.max(marks[k].after, marks[k + 1].before), childDefault));
  }
  if (marks.length && !marks[marks.length - 1].close) {
    // 没有结束分隔符：最后一段到结尾
    const last = marks[marks.length - 1];
    children.push(parseEntity(s, last.after, end, childDefault));
  }
  return children;
}

export class MimeMessage {
  /** @param {Buffer} raw */
  constructor(raw) {
    this.raw = raw;
    this.s = raw.toString('latin1');
    this.root = parseEntity(this.s, 0, this.s.length);
  }

  bytes(a, b) {
    return this.raw.subarray(a, b);
  }

  get size() {
    return this.raw.length;
  }

  header(name) {
    return header(this.root.headers, name.toLowerCase());
  }

  /** 某个节点的「子部分」：multipart 的子节点；message/rfc822 看内层；单一实体就是自己 */
  static partsOf(node) {
    if (node.type === 'multipart') return node.children;
    if (node.message) return MimeMessage.partsOf(node.message);
    return [node];
  }

  /** 按 "1.2.3" 找节点 */
  resolve(path) {
    let node = this.root;
    for (const n of path) {
      const parts = MimeMessage.partsOf(node);
      node = parts[n - 1];
      if (!node) return null;
    }
    return node;
  }

  /**
   * 取 section 内容
   * @param {number[]} path 部分编号
   * @param {string} spec '' | 'HEADER' | 'TEXT' | 'MIME' | 'HEADER.FIELDS' | 'HEADER.FIELDS.NOT'
   * @param {string[]} fields
   */
  section(path, spec, fields = []) {
    let node = path.length ? this.resolve(path) : this.root;
    if (!node) return Buffer.alloc(0);
    if (!spec) {
      if (!path.length) return this.raw;
      return this.bytes(node.bodyStart, node.end);
    }
    if (spec === 'MIME') return this.bytes(node.start, node.headerEnd);
    // HEADER / TEXT 针对整封邮件，或 message/rfc822 部分的内层邮件
    if (path.length) {
      if (!node.message) return Buffer.alloc(0);
      node = node.message;
    }
    if (spec === 'TEXT') return this.bytes(node.bodyStart, node.end);
    const headerBytes = this.bytes(node.start, node.headerEnd);
    if (spec === 'HEADER') return headerBytes;
    // HEADER.FIELDS (...)：按原始行筛选
    const want = new Set(fields.map((f) => f.toLowerCase()));
    const not = spec === 'HEADER.FIELDS.NOT';
    const text = headerBytes.toString('latin1');
    const lines = text.split(/\r?\n/);
    const keep = [];
    let take = false;
    for (const line of lines) {
      if (!line) continue;
      if (/^[ \t]/.test(line)) {
        if (take) keep.push(line);
        continue;
      }
      const key = line.slice(0, line.indexOf(':')).trim().toLowerCase();
      take = not ? !want.has(key) : want.has(key);
      if (take) keep.push(line);
    }
    return Buffer.from(keep.map((l) => l + '\r\n').join('') + '\r\n', 'latin1');
  }
}

// ---------------- IMAP 响应编码 ----------------

/** IMAP 字符串：安全的短 ASCII 用引号，其余用 literal */
export function istr(v) {
  if (v === null || v === undefined) return 'NIL';
  const s = Buffer.isBuffer(v) ? v.toString('latin1') : String(v);
  // eslint-disable-next-line no-control-regex
  if (s.length < 1000 && /^[\x20-\x7e]*$/.test(s)) return '"' + s.replace(/(["\\])/g, '\\$1') + '"';
  const b = Buffer.isBuffer(v) ? v : Buffer.from(s, 'utf8');
  return { literal: b };
}

/** 把含 literal 的片段数组拼成 Buffer */
export function joinParts(parts) {
  const out = [];
  for (const p of parts) {
    if (p && typeof p === 'object' && !Buffer.isBuffer(p) && p.literal) {
      out.push(Buffer.from(`{${p.literal.length}}\r\n`, 'latin1'), p.literal);
    } else if (Buffer.isBuffer(p)) out.push(p);
    else out.push(Buffer.from(String(p), 'latin1'));
  }
  return Buffer.concat(out);
}

/** 把嵌套数组表示的 IMAP 列表转成片段：数组 → 括号列表 */
export function listParts(v, out = []) {
  if (Array.isArray(v)) {
    out.push('(');
    v.forEach((x, i) => {
      if (i) out.push(' ');
      listParts(x, out);
    });
    out.push(')');
  } else if (v && typeof v === 'object' && v.atom !== undefined) {
    out.push(v.atom);
  } else {
    const e = istr(v);
    out.push(e);
  }
  return out;
}

const atom = (a) => ({ atom: a });

// ---------------- ENVELOPE ----------------

/** 拆分地址列表（保留原始编码），返回 [[name, adl, mailbox, host]] */
function addressList(value) {
  if (!value) return null;
  const items = [];
  let cur = '';
  let q = false;
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '"' && value[i - 1] !== '\\') q = !q;
    if (!q && ch === '<') depth++;
    if (!q && ch === '>') depth--;
    if (!q && depth <= 0 && ch === ',') {
      items.push(cur);
      cur = '';
    } else cur += ch;
  }
  items.push(cur);
  const out = [];
  for (let it of items) {
    it = it.replace(/\([^)]*\)/g, '').trim();
    if (!it) continue;
    // 组地址 "name: a, b;" 只取成员
    it = it.replace(/^[^"<]*?:\s*/, '').replace(/;$/, '');
    const m = it.match(/^(.*?)<([^>]*)>\s*$/);
    let name = null;
    let addr = it;
    if (m) {
      name = m[1].trim().replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1') || null;
      addr = m[2].trim();
    }
    const at = addr.lastIndexOf('@');
    out.push([name, null, at > 0 ? addr.slice(0, at) : addr, at > 0 ? addr.slice(at + 1) : null]);
  }
  return out.length ? out : null;
}

function envelopeOf(headers) {
  const h = (n) => header(headers, n);
  const from = addressList(h('from'));
  return [
    h('date'),
    h('subject'),
    from,
    addressList(h('sender')) || from,
    addressList(h('reply-to')) || from,
    addressList(h('to')),
    addressList(h('cc')),
    addressList(h('bcc')),
    h('in-reply-to'),
    h('message-id'),
  ];
}

export function envelope(msg) {
  return envelopeOf(msg.root.headers);
}

// ---------------- BODYSTRUCTURE ----------------

function paramList(params) {
  if (!params.length) return null;
  return params.flatMap(([k, v]) => [k.toUpperCase(), v]);
}

function disposition(node) {
  const d = header(node.headers, 'content-disposition');
  if (!d) return null;
  const p = parseParams(d);
  return [p.main.toUpperCase(), paramList(p.params)];
}

function countLines(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) n++;
  if (s.length && s[s.length - 1] !== '\n') n++;
  return n;
}

function structureOf(msg, node, extended) {
  if (node.type === 'multipart') {
    const kids = node.children.length ? node.children.map((c) => structureOf(msg, c, extended)) : [structureOf(msg, { ...node, type: 'text', subtype: 'plain', params: [], children: [] }, extended)];
    const out = [...kids, node.subtype.toUpperCase()];
    if (extended) out.push(paramList(node.params), disposition(node), header(node.headers, 'content-language'), header(node.headers, 'content-location'));
    // 列表里子结构直接相连，不加空格：用特殊标记处理
    return { multipart: out };
  }
  const body = msg.s.slice(node.bodyStart, node.end);
  const enc = (header(node.headers, 'content-transfer-encoding') || '7BIT').toUpperCase();
  const out = [
    node.type.toUpperCase(),
    node.subtype.toUpperCase(),
    paramList(node.params) || (node.type === 'text' ? ['CHARSET', 'US-ASCII'] : null),
    header(node.headers, 'content-id'),
    header(node.headers, 'content-description'),
    enc,
    atom(String(node.end - node.bodyStart)),
  ];
  if (node.message) {
    out.push(envelopeOf(node.message.headers), structureOf(msg, node.message, extended), atom(String(countLines(body))));
  } else if (node.type === 'text') {
    out.push(atom(String(countLines(body))));
  }
  if (extended) out.push(header(node.headers, 'content-md5'), disposition(node), header(node.headers, 'content-language'), header(node.headers, 'content-location'));
  return out;
}

/** 把结构转成片段；multipart 的子结构之间不留空格 */
function structureParts(v, out = []) {
  if (v && v.multipart) {
    out.push('(');
    const items = v.multipart;
    let i = 0;
    for (; i < items.length && (Array.isArray(items[i]) || (items[i] && items[i].multipart)); i++) structureParts(items[i], out);
    for (; i < items.length; i++) {
      out.push(' ');
      listParts(items[i], out);
    }
    out.push(')');
    return out;
  }
  if (Array.isArray(v)) {
    out.push('(');
    v.forEach((x, i) => {
      if (i) out.push(' ');
      if ((x && x.multipart) || (Array.isArray(x) && isStructure(x))) structureParts(x, out);
      else listParts(x, out);
    });
    out.push(')');
    return out;
  }
  return listParts(v, out);
}

/** 内嵌的 body 结构（message/rfc822 的第 9 项）需要按结构规则输出 */
function isStructure(arr) {
  return arr.length >= 7 && typeof arr[0] === 'string' && typeof arr[1] === 'string' && arr[6] && arr[6].atom !== undefined;
}

export function bodystructure(msg, extended) {
  return structureParts(structureOf(msg, msg.root, extended));
}
