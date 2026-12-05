/**
 * 线程聚合：Message-ID / In-Reply-To / References 优先，主题 + 时间窗口兜底
 */
import type { Address, Env } from '../env';
import { normalizeSubject, now, parseJSON, uid } from './util';

const SUBJECT_WINDOW_MS = 30 * 24 * 3600 * 1000;

export async function findOrCreateThread(
  env: Env,
  input: { mailboxId: string; subject: string; inReplyTo: string | null; references: string[]; ts: number },
): Promise<string> {
  const ids = [...new Set([input.inReplyTo, ...input.references].filter((x): x is string => !!x))].slice(-30);
  if (ids.length) {
    const row = await env.DB.prepare(
      `SELECT thread_id FROM messages WHERE mailbox_id = ? AND thread_id IS NOT NULL AND message_id_header IN (${ids.map(() => '?').join(',')})
       ORDER BY created_at DESC LIMIT 1`,
    )
      .bind(input.mailboxId, ...ids)
      .first<{ thread_id: string }>();
    if (row) return row.thread_id;
  }

  const norm = normalizeSubject(input.subject);
  const isReply = /^\s*(re|fw|fwd|回复|答复|转发)\s*[:：]/i.test(input.subject);
  if (norm && (isReply || ids.length)) {
    const row = await env.DB.prepare(
      `SELECT id FROM threads WHERE mailbox_id = ? AND normalized_subject = ? AND last_message_at > ? ORDER BY last_message_at DESC LIMIT 1`,
    )
      .bind(input.mailboxId, norm, input.ts - SUBJECT_WINDOW_MS)
      .first<{ id: string }>();
    if (row) return row.id;
  }

  const id = uid('thr');
  await env.DB.prepare(
    `INSERT INTO threads (id, mailbox_id, subject, normalized_subject, last_message_at, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, input.mailboxId, input.subject || '(无主题)', norm, input.ts, now())
    .run();
  return id;
}

/** 根据线程内邮件重新计算聚合字段（计数、摘要、参与者、标记位） */
export async function refreshThread(env: Env, threadId: string): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT direction, is_read, from_address, from_name, to_addrs, cc_addrs, text_preview, subject, has_attachments,
            COALESCE(received_at, sent_at, created_at) AS ts
     FROM messages WHERE thread_id = ? AND status != 'draft' ORDER BY ts ASC`,
  )
    .bind(threadId)
    .all<{
      direction: string;
      is_read: number;
      from_address: string;
      from_name: string;
      to_addrs: string;
      cc_addrs: string;
      text_preview: string;
      subject: string;
      has_attachments: number;
      ts: number;
    }>();
  if (!results.length) {
    await env.DB.prepare('DELETE FROM threads WHERE id = ?').bind(threadId).run();
    return;
  }
  const last = results[results.length - 1];
  const people = new Map<string, Address>();
  for (const m of results) {
    const list: Address[] = [{ name: m.from_name, address: m.from_address }, ...parseJSON<Address[]>(m.to_addrs, []), ...parseJSON<Address[]>(m.cc_addrs, [])];
    for (const a of list) if (a.address && !people.has(a.address)) people.set(a.address, a);
  }
  await env.DB.prepare(
    `UPDATE threads SET snippet = ?, participants = ?, message_count = ?, unread_count = ?, has_inbound = ?, has_outbound = ?,
       has_attachments = ?, last_message_at = ? WHERE id = ?`,
  )
    .bind(
      last.text_preview,
      JSON.stringify([...people.values()].slice(0, 20)),
      results.length,
      results.filter((m) => m.direction === 'inbound' && !m.is_read).length,
      results.some((m) => m.direction === 'inbound') ? 1 : 0,
      results.some((m) => m.direction === 'outbound') ? 1 : 0,
      results.some((m) => m.has_attachments) ? 1 : 0,
      last.ts,
      threadId,
    )
    .run();
}

/** 通讯录交互频率统计 */
/** sent = true：这是我发出的邮件，对方记为「写过信的联系人」（sent_count + 1） */
export async function touchContacts(env: Env, userId: string | null, addrs: Address[], ownAddresses: string[] = [], sent = false): Promise<void> {
  if (!userId) return;
  const own = new Set(ownAddresses.map((a) => a.toLowerCase()));
  const ts = now();
  const stmts = addrs
    .filter((a) => a.address && !own.has(a.address.toLowerCase()))
    .slice(0, 50)
    .map((a) =>
      env.DB.prepare(
        `INSERT INTO contacts (id, user_id, name, email, interaction_count, last_interaction_at, created_at, sent_count) VALUES (?, ?, ?, ?, 1, ?, ?, ?)
         ON CONFLICT(user_id, email) DO UPDATE SET interaction_count = interaction_count + 1, last_interaction_at = excluded.last_interaction_at,
           sent_count = contacts.sent_count + excluded.sent_count,
           name = CASE WHEN contacts.name = '' THEN excluded.name ELSE contacts.name END`,
      ).bind(uid('ct'), userId, a.name || '', a.address.toLowerCase(), ts, ts, sent ? 1 : 0),
    );
  if (stmts.length) await env.DB.batch(stmts);
}
