/**
 * 垃圾邮件与安全（参照 Outlook 的垃圾邮件筛选）
 *  - 发件人验证：解析 Authentication-Results（SPF / DKIM / DMARC）
 *  - 拦截名单（直接进垃圾邮件）与安全发件人名单（永不进垃圾邮件）
 *  - 过滤级别：off 仅拦截名单 / standard 验证失败 / strict 验证不完整也拦截
 *  - 垃圾邮件自动清理：超过 N 天自动移到垃圾箱
 */
import type { Env } from '../env';
import { getSetting, inClause, setSetting } from './db';
import { now, uid } from './util';

export type JunkLevel = 'off' | 'standard' | 'strict';

export interface JunkSettings {
  level: JunkLevel;
  /** 信任我发过邮件的联系人 */
  trustContacts: boolean;
  /** 垃圾邮件超过 N 天自动移到垃圾箱，0 = 不清理 */
  purgeDays: number;
  /** 阻止外部图片（防追踪像素），安全发件人和发过信的联系人除外 */
  blockImages: boolean;
}

export const DEFAULT_JUNK: JunkSettings = { level: 'standard', trustContacts: true, purgeDays: 30, blockImages: true };

export interface AuthResults {
  spf?: string;
  dkim?: string;
  dmarc?: string;
}

export async function getJunkSettings(env: Env, userId: string): Promise<JunkSettings> {
  const raw = await getSetting(env, `junk:${userId}`);
  if (!raw) return { ...DEFAULT_JUNK };
  try {
    return { ...DEFAULT_JUNK, ...(JSON.parse(raw) as Partial<JunkSettings>) };
  } catch {
    return { ...DEFAULT_JUNK };
  }
}

export async function saveJunkSettings(env: Env, userId: string, s: Partial<JunkSettings>): Promise<JunkSettings> {
  const cur = await getJunkSettings(env, userId);
  const next: JunkSettings = {
    level: s.level && ['off', 'standard', 'strict'].includes(s.level) ? s.level : cur.level,
    trustContacts: typeof s.trustContacts === 'boolean' ? s.trustContacts : cur.trustContacts,
    purgeDays: typeof s.purgeDays === 'number' && s.purgeDays >= 0 ? Math.min(365, Math.floor(s.purgeDays)) : cur.purgeDays,
    blockImages: typeof s.blockImages === 'boolean' ? s.blockImages : cur.blockImages,
  };
  await setSetting(env, `junk:${userId}`, JSON.stringify(next));
  return next;
}

/** 从邮件头解析 SPF / DKIM / DMARC 结果（Cloudflare Email Routing 会写入 Authentication-Results / ARC-Authentication-Results） */
export function parseAuthResults(headers: { key: string; value: string }[]): AuthResults {
  const out: AuthResults = {};
  const pick = (k: keyof AuthResults, v: string) => {
    if (!out[k]) out[k] = v.toLowerCase();
  };
  // 按邮件头原始顺序取：接收方服务器的结果加在最上面，发件人自己写进去的伪造结果只会在它下面
  const ordered = headers.filter((h) => ['authentication-results', 'arc-authentication-results'].includes(h.key.toLowerCase()));
  for (const h of ordered) {
    for (const m of h.value.matchAll(/\b(spf|dkim|dmarc)\s*=\s*([a-z]+)/gi)) pick(m[1].toLowerCase() as keyof AuthResults, m[2]);
  }
  if (!out.spf) {
    const r = headers.find((h) => h.key.toLowerCase() === 'received-spf');
    const m = r?.value.match(/^\s*([a-z]+)/i);
    if (m) pick('spf', m[1]);
  }
  return out;
}

/** 规范化名单条目：完整地址，或以 @ 开头的域名 */
export function normalizePattern(p: string): string | null {
  const s = p.trim().toLowerCase().replace(/^mailto:/, '');
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) return s;
  const d = s.replace(/^\*?@/, '').replace(/^\*\./, '');
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) return `@${d}`;
  return null;
}

function matches(pattern: string, address: string): boolean {
  const a = address.toLowerCase();
  if (!pattern.startsWith('@')) return pattern === a;
  const domain = a.split('@')[1] || '';
  const d = pattern.slice(1);
  return domain === d || domain.endsWith(`.${d}`);
}

export async function listRules(env: Env, userId: string): Promise<{ id: string; kind: 'block' | 'safe'; pattern: string; created_at: number }[]> {
  const { results } = await env.DB.prepare('SELECT id, kind, pattern, created_at FROM sender_rules WHERE user_id = ? ORDER BY created_at DESC')
    .bind(userId)
    .all<{ id: string; kind: 'block' | 'safe'; pattern: string; created_at: number }>();
  return results;
}

/** 添加名单条目；同一地址在拦截 / 安全名单中互斥 */
export async function addRule(env: Env, userId: string, kind: 'block' | 'safe', rawPattern: string): Promise<string | null> {
  const pattern = normalizePattern(rawPattern);
  if (!pattern) return null;
  const other = kind === 'block' ? 'safe' : 'block';
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sender_rules WHERE user_id = ? AND kind = ? AND pattern = ?').bind(userId, other, pattern),
    env.DB.prepare('INSERT OR IGNORE INTO sender_rules (id, user_id, kind, pattern, created_at) VALUES (?, ?, ?, ?, ?)').bind(uid('sr'), userId, kind, pattern, now()),
  ]);
  return pattern;
}

export interface JunkVerdict {
  spam: boolean;
  reason: string | null;
}

/** 收信时判断是否为垃圾邮件 */
export async function evaluateInbound(
  env: Env,
  userId: string,
  from: { name: string; address: string },
  auth: AuthResults,
  headers: { key: string; value: string }[],
): Promise<JunkVerdict> {
  const [rules, settings] = await Promise.all([listRules(env, userId), getJunkSettings(env, userId)]);
  const addr = from.address.toLowerCase();
  // 拦截名单优先于一切（与 Outlook 一致：拦截的发件人始终进入垃圾邮件）
  const blocked = rules.find((r) => r.kind === 'block' && matches(r.pattern, addr));
  if (blocked) return { spam: true, reason: `发件人在拦截名单中（${blocked.pattern}）` };
  // DMARC 失败说明发件地址是仿冒的，冒充安全发件人或联系人也不能放行
  if (settings.level !== 'off' && auth.dmarc === 'fail') return { spam: true, reason: '发件人验证失败（DMARC 未通过），可能是仿冒邮件' };
  if (rules.some((r) => r.kind === 'safe' && matches(r.pattern, addr))) return { spam: false, reason: null };
  if (settings.level === 'off') return { spam: false, reason: null };

  if (settings.trustContacts && (await hasWrittenTo(env, userId, addr))) return { spam: false, reason: null };

  const header = (k: string) => headers.find((h) => h.key.toLowerCase() === k)?.value || '';
  if (/^\s*yes/i.test(header('x-spam-flag')) || /^\s*yes/i.test(header('x-spam-status'))) {
    return { spam: true, reason: '上游服务器已标记为垃圾邮件' };
  }
  if (auth.spf === 'fail' && auth.dkim !== 'pass') return { spam: true, reason: '发件人验证失败（SPF 未通过且没有有效 DKIM 签名）' };

  if (settings.level === 'strict') {
    if (auth.dkim !== 'pass' && auth.spf !== 'pass') return { spam: true, reason: '严格模式：发件人没有通过 SPF 或 DKIM 验证' };
    const nameAddr = from.name.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);
    if (nameAddr && nameAddr[0].toLowerCase() !== addr) return { spam: true, reason: `严格模式：显示名称中的地址（${nameAddr[0]}）与实际发件地址不一致` };
  }
  return { spam: false, reason: null };
}

async function hasWrittenTo(env: Env, userId: string, addr: string): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT 1 FROM messages WHERE user_id = ? AND direction = 'outbound' AND status = 'sent' AND (to_addrs LIKE ? OR cc_addrs LIKE ?) LIMIT 1`,
  )
    .bind(userId, `%"${addr}"%`, `%"${addr}"%`)
    .first();
  return !!row;
}

/** 阅读时能否直接加载外部图片：关闭了拦截，或者每个发件人都是安全发件人 / 发过信的联系人（同 Outlook） */
export async function imagesAllowed(env: Env, userId: string, senders: string[]): Promise<boolean> {
  const [rules, settings] = await Promise.all([listRules(env, userId), getJunkSettings(env, userId)]);
  if (!settings.blockImages) return true;
  for (const addr of senders) {
    if (rules.some((r) => r.kind === 'safe' && matches(r.pattern, addr))) continue;
    if (!(await hasWrittenTo(env, userId, addr))) return false;
  }
  return true;
}

/** 线程里的外部发件人地址（用于一键拦截 / 信任） */
export async function threadSenders(env: Env, threadIds: string[], own: string[]): Promise<string[]> {
  if (!threadIds.length) return [];
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT from_address FROM messages WHERE thread_id IN (${inClause(threadIds.length)}) AND direction = 'inbound'`,
  )
    .bind(...threadIds)
    .all<{ from_address: string }>();
  const ownSet = new Set(own.map((a) => a.toLowerCase()));
  return results.map((r) => r.from_address.toLowerCase()).filter((a) => a && !ownSet.has(a));
}

/** 定时任务：把超过保留天数的垃圾邮件移到垃圾箱 */
export async function purgeOldSpam(env: Env): Promise<number> {
  const { results: users } = await env.DB.prepare('SELECT id FROM users').all<{ id: string }>();
  let moved = 0;
  for (const u of users) {
    const s = await getJunkSettings(env, u.id);
    if (!s.purgeDays) continue;
    const cutoff = now() - s.purgeDays * 86_400_000;
    const r = await env.DB.prepare(
      `UPDATE threads SET is_trashed = 1 WHERE ai_is_spam = 1 AND is_trashed = 0 AND COALESCE(spam_at, last_message_at) < ?
       AND mailbox_id IN (SELECT id FROM mailboxes WHERE user_id = ?)`,
    )
      .bind(cutoff, u.id)
      .run();
    moved += r.meta.changes || 0;
  }
  return moved;
}
