import { Hono } from 'hono';
import type { AppEnv, AuthUser, Env } from '../env';
import { currentUser, HttpError } from '../lib/auth';
import { accessibleMailboxes, inClause, loadBody, sendableAddresses } from '../lib/db';
import { addRule, imagesAllowed, threadSenders } from '../lib/security';
import { refreshThread } from '../lib/threads';
import { parseJSON } from '../lib/util';

const threads = new Hono<AppEnv>();

const FOLDERS: Record<string, string> = {
  inbox: 't.has_inbound = 1 AND t.is_archived = 0 AND t.is_trashed = 0 AND t.ai_is_spam = 0',
  sent: 't.has_outbound = 1 AND t.is_trashed = 0',
  starred: 't.is_starred = 1 AND t.is_trashed = 0 AND t.ai_is_spam = 0',
  archive: 't.is_archived = 1 AND t.is_trashed = 0 AND t.ai_is_spam = 0',
  spam: 't.ai_is_spam = 1 AND t.is_trashed = 0',
  trash: 't.is_trashed = 1',
  all: 't.is_trashed = 0',
};

export async function assertThreadAccess(env: Env, user: AuthUser, threadId: string) {
  const t = await env.DB.prepare('SELECT * FROM threads WHERE id = ?').bind(threadId).first<Record<string, unknown> & { mailbox_id: string }>();
  if (!t) throw new HttpError(404, '线程不存在');
  const boxes = await accessibleMailboxes(env, user);
  if (!boxes.some((b) => b.id === t.mailbox_id)) throw new HttpError(403, '无权访问该线程');
  return t;
}

function formatThread(t: Record<string, unknown>) {
  return {
    ...t,
    participants: parseJSON(t.participants as string, []),
    labels: parseJSON(t.labels as string, []),
    ai_todos: parseJSON(t.ai_todos as string, []),
    is_starred: !!t.is_starred,
    is_archived: !!t.is_archived,
    is_trashed: !!t.is_trashed,
    ai_is_spam: !!t.ai_is_spam,
    has_attachments: !!t.has_attachments,
  };
}

/** 用过的标签和对应会话数（侧边栏） */
threads.get('/labels', async (c) => {
  const user = currentUser(c);
  const boxes = await accessibleMailboxes(c.env, user);
  if (!boxes.length) return c.json({ labels: [] });
  const { results } = await c.env.DB.prepare(
    `SELECT j.value AS name, count(*) AS n FROM threads t, json_each(t.labels) j
     WHERE t.mailbox_id IN (${inClause(boxes.length)}) AND t.is_trashed = 0 GROUP BY j.value ORDER BY j.value LIMIT 100`,
  )
    .bind(...boxes.map((b) => b.id))
    .all<{ name: string; n: number }>();
  return c.json({ labels: results });
});

threads.get('/', async (c) => {
  const user = currentUser(c);
  const folder = c.req.query('folder') || 'inbox';
  const mailbox = c.req.query('mailbox');
  const q = (c.req.query('q') || '').trim();
  const unread = c.req.query('unread') === '1';
  const label = c.req.query('label');
  const page = Math.max(1, parseInt(c.req.query('page') || '1', 10));
  const pageSize = Math.min(100, Math.max(1, parseInt(c.req.query('pageSize') || '50', 10)));

  const boxes = await accessibleMailboxes(c.env, user);
  let ids = boxes.map((b) => b.id);
  if (mailbox && mailbox !== 'all') ids = ids.filter((id) => id === mailbox);
  if (!ids.length) return c.json({ threads: [], total: 0, page, pageSize });

  const where = [`t.mailbox_id IN (${inClause(ids.length)})`, FOLDERS[folder] || FOLDERS.inbox];
  const params: unknown[] = [...ids];
  if (unread) where.push('t.unread_count > 0');
  if (label) {
    where.push(`EXISTS (SELECT 1 FROM json_each(t.labels) WHERE json_each.value = ?)`);
    params.push(label);
  }
  if (q) {
    const like = `%${q.replace(/[%_]/g, (m) => `\\${m}`)}%`;
    where.push(
      `(t.subject LIKE ? ESCAPE '\\' OR t.snippet LIKE ? ESCAPE '\\' OR t.participants LIKE ? ESCAPE '\\' OR t.ai_summary LIKE ? ESCAPE '\\'
        OR EXISTS (SELECT 1 FROM messages m WHERE m.thread_id = t.id AND (m.body_text LIKE ? ESCAPE '\\' OR m.from_address LIKE ? ESCAPE '\\')))`,
    );
    params.push(like, like, like, like, like, like);
  }
  const whereSql = where.join(' AND ');
  const total = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM threads t WHERE ${whereSql}`)
    .bind(...params)
    .first<{ n: number }>();
  const { results } = await c.env.DB.prepare(
    `SELECT t.*, mb.address AS mailbox_address FROM threads t JOIN mailboxes mb ON mb.id = t.mailbox_id
     WHERE ${whereSql} ORDER BY t.last_message_at DESC LIMIT ? OFFSET ?`,
  )
    .bind(...params, pageSize, (page - 1) * pageSize)
    .all();
  return c.json({ threads: results.map(formatThread), total: total?.n ?? 0, page, pageSize });
});

threads.get('/counts', async (c) => {
  const user = currentUser(c);
  const boxes = await accessibleMailboxes(c.env, user);
  const mailbox = c.req.query('mailbox');
  const ids = boxes.map((b) => b.id).filter((id) => !mailbox || mailbox === 'all' || id === mailbox);
  const perMailbox: Record<string, number> = {};
  let inbox = 0;
  let spam = 0;
  if (ids.length) {
    const { results } = await c.env.DB.prepare(
      `SELECT mailbox_id, SUM(unread_count) AS n FROM threads WHERE mailbox_id IN (${inClause(ids.length)})
       AND has_inbound = 1 AND is_archived = 0 AND is_trashed = 0 AND ai_is_spam = 0 GROUP BY mailbox_id`,
    )
      .bind(...ids)
      .all<{ mailbox_id: string; n: number }>();
    for (const r of results) {
      perMailbox[r.mailbox_id] = r.n || 0;
      inbox += r.n || 0;
    }
    const s = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM threads WHERE mailbox_id IN (${inClause(ids.length)}) AND ai_is_spam = 1 AND is_trashed = 0 AND unread_count > 0`,
    )
      .bind(...ids)
      .first<{ n: number }>();
    spam = s?.n ?? 0;
  }
  const drafts = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE user_id = ? AND status = 'draft'`).bind(user.id).first<{ n: number }>();
  return c.json({ inbox, spam, drafts: drafts?.n ?? 0, perMailbox });
});

threads.get('/:id', async (c) => {
  const user = currentUser(c);
  const id = c.req.param('id');
  const t = await assertThreadAccess(c.env, user, id);
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM messages WHERE thread_id = ? AND status != 'draft' ORDER BY COALESCE(received_at, sent_at, created_at) ASC`,
  )
    .bind(id)
    .all<Record<string, unknown> & { id: string; body_text: string | null; body_html: string | null; body_r2_key: string | null }>();
  const msgIds = results.map((m) => m.id);
  const atts = msgIds.length
    ? (
        await c.env.DB.prepare(`SELECT id, message_id, filename, mime_type, size, r2_key, content_id, is_inline FROM attachments WHERE message_id IN (${inClause(msgIds.length)})`)
          .bind(...msgIds)
          .all<{ message_id: string }>()
      ).results
    : [];
  // 正文可能存在 R2，并发读取
  const bodies = await Promise.all(results.map((m) => loadBody(c.env, m)));
  const senders = [...new Set(results.filter((m) => m.direction === 'inbound').map((m) => String(m.from_address).toLowerCase()))];
  const allowImages = imagesAllowed(c.env, user.id, senders).catch(() => false);
  const messages = [];
  for (const [i, m] of results.entries()) {
    const body = bodies[i];
    messages.push({
      id: m.id,
      direction: m.direction,
      status: m.status,
      from: { name: m.from_name, address: m.from_address },
      to: parseJSON(m.to_addrs as string, []),
      cc: parseJSON(m.cc_addrs as string, []),
      bcc: m.direction === 'outbound' ? parseJSON(m.bcc_addrs as string, []) : [],
      reply_to: m.reply_to,
      subject: m.subject,
      message_id_header: m.message_id_header,
      body_mode: m.body_mode,
      body_text: body.text,
      body_html: body.html,
      body_source: m.body_source,
      is_read: !!m.is_read,
      has_raw: !!m.raw_r2_key,
      raw_key: m.raw_r2_key,
      raw_size: m.size,
      auth: parseJSON(m.auth_results as string, null),
      error: m.error,
      date: (m.received_at || m.sent_at || m.created_at) as number,
      attachments: atts.filter((a) => a.message_id === m.id),
    });
  }
  if (c.req.query('markRead') !== '0' && (t.unread_count as number) > 0) {
    await c.env.DB.prepare(`UPDATE messages SET is_read = 1 WHERE thread_id = ? AND is_read = 0`).bind(id).run();
    await refreshThread(c.env, id);
  }
  const fresh = await c.env.DB.prepare('SELECT t.*, mb.address AS mailbox_address FROM threads t JOIN mailboxes mb ON mb.id = t.mailbox_id WHERE t.id = ?')
    .bind(id)
    .first();
  return c.json({ thread: { ...formatThread(fresh || t), images_allowed: await allowImages }, messages });
});

export async function applyAction(env: Env, ids: string[], action: string): Promise<void> {
  const ph = inClause(ids.length);
  if (action === 'spam' || action === 'phishing') {
    const reason = action === 'phishing' ? '你报告为钓鱼邮件' : '你手动标记为垃圾邮件';
    await env.DB.prepare(`UPDATE threads SET ai_is_spam = 1, is_archived = 0, spam_reason = ?, spam_at = ? WHERE id IN (${ph})`)
      .bind(reason, Date.now(), ...ids)
      .run();
    return;
  }
  if (action === 'notspam') {
    // 不是垃圾邮件：移回收件箱（同时撤销归档 / 删除）
    await env.DB.prepare(`UPDATE threads SET ai_is_spam = 0, is_archived = 0, is_trashed = 0, spam_reason = NULL, spam_at = NULL WHERE id IN (${ph})`)
      .bind(...ids)
      .run();
    return;
  }
  const simple: Record<string, string> = {
    star: 'is_starred = 1',
    unstar: 'is_starred = 0',
    archive: 'is_archived = 1',
    unarchive: 'is_archived = 0',
    trash: 'is_trashed = 1',
    restore: 'is_trashed = 0',
  };
  if (simple[action]) {
    await env.DB.prepare(`UPDATE threads SET ${simple[action]} WHERE id IN (${ph})`).bind(...ids).run();
    return;
  }
  if (action === 'read' || action === 'unread') {
    await env.DB.prepare(`UPDATE messages SET is_read = ? WHERE thread_id IN (${ph}) AND direction = 'inbound'`)
      .bind(action === 'read' ? 1 : 0, ...ids)
      .run();
    for (const id of ids) await refreshThread(env, id);
    return;
  }
  if (action === 'delete') {
    for (const id of ids) await deleteThreadPermanently(env, id);
    return;
  }
  throw new HttpError(400, `未知操作：${action}`);
}

export async function deleteThreadPermanently(env: Env, threadId: string): Promise<void> {
  const { results: msgs } = await env.DB.prepare('SELECT id, raw_r2_key, body_r2_key FROM messages WHERE thread_id = ?')
    .bind(threadId)
    .all<{ id: string; raw_r2_key: string | null; body_r2_key: string | null }>();
  // 旧数据里同一封信的多份副本可能共用一个原文文件，别的线程还在用的不删
  const { results: shared } = await env.DB.prepare(
    'SELECT DISTINCT raw_r2_key FROM messages WHERE thread_id != ?1 AND raw_r2_key IN (SELECT raw_r2_key FROM messages WHERE thread_id = ?1)',
  )
    .bind(threadId)
    .all<{ raw_r2_key: string }>();
  const keep = new Set(shared.map((r) => r.raw_r2_key));
  const keys: string[] = [];
  for (const m of msgs) {
    if (m.raw_r2_key && !keep.has(m.raw_r2_key)) keys.push(m.raw_r2_key);
    if (m.body_r2_key) keys.push(m.body_r2_key);
  }
  if (msgs.length) {
    const { results: atts } = await env.DB.prepare(`SELECT r2_key FROM attachments WHERE message_id IN (${inClause(msgs.length)})`)
      .bind(...msgs.map((m) => m.id))
      .all<{ r2_key: string }>();
    keys.push(...atts.map((a) => a.r2_key));
  }
  for (let i = 0; i < keys.length; i += 1000) await env.BUCKET.delete(keys.slice(i, i + 1000));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM messages WHERE thread_id = ?').bind(threadId),
    env.DB.prepare('DELETE FROM threads WHERE id = ?').bind(threadId),
  ]);
}

threads.patch('/:id', async (c) => {
  const user = currentUser(c);
  const id = c.req.param('id');
  await assertThreadAccess(c.env, user, id);
  const body = await c.req.json<{
    is_starred?: boolean;
    is_archived?: boolean;
    is_trashed?: boolean;
    read?: boolean;
    labels?: string[];
    ai_is_spam?: boolean;
    block_sender?: boolean;
    trust_sender?: boolean;
  }>();
  if (body.is_starred !== undefined) await applyAction(c.env, [id], body.is_starred ? 'star' : 'unstar');
  if (body.is_archived !== undefined) await applyAction(c.env, [id], body.is_archived ? 'archive' : 'unarchive');
  if (body.is_trashed !== undefined) await applyAction(c.env, [id], body.is_trashed ? 'trash' : 'restore');
  if (body.ai_is_spam !== undefined) await applyAction(c.env, [id], body.ai_is_spam ? 'spam' : 'notspam');
  if (body.read !== undefined) await applyAction(c.env, [id], body.read ? 'read' : 'unread');
  if (Array.isArray(body.labels)) {
    // 标签名会放进网址，去掉 / 和 %
    const labels = [...new Set(body.labels.map((l) => String(l).replace(/[/%]/g, '').trim().slice(0, 40)).filter(Boolean))].slice(0, 20);
    await c.env.DB.prepare('UPDATE threads SET labels = ? WHERE id = ?').bind(JSON.stringify(labels), id).run();
  }
  const senders = body.block_sender || body.trust_sender ? await senderRules(c.env, user, [id], body.block_sender ? 'block' : 'safe') : [];
  return c.json({ ok: true, senders });
});

/** 把线程的外部发件人加入拦截 / 安全名单；拦截时，该发件人已有的其他邮件也一并移到垃圾邮件 */
async function senderRules(env: Env, user: AuthUser, ids: string[], kind: 'block' | 'safe'): Promise<string[]> {
  const own = (await sendableAddresses(env, user)).map((m) => m.address);
  const senders = await threadSenders(env, ids, [...own, user.email]);
  for (const s of senders) await addRule(env, user.id, kind, s);
  if (kind === 'block' && senders.length) {
    const boxes = (await accessibleMailboxes(env, user)).map((b) => b.id);
    await env.DB.prepare(
      `UPDATE threads SET ai_is_spam = 1, spam_reason = '发件人在拦截名单中', spam_at = ?
       WHERE ai_is_spam = 0 AND is_trashed = 0 AND mailbox_id IN (${inClause(boxes.length)})
       AND id IN (SELECT thread_id FROM messages WHERE direction = 'inbound' AND from_address IN (${inClause(senders.length)}))`,
    )
      .bind(Date.now(), ...boxes, ...senders)
      .run();
  }
  return senders;
}

threads.post('/batch', async (c) => {
  const user = currentUser(c);
  const { ids, action, block_sender, trust_sender } = await c.req.json<{ ids: string[]; action: string; block_sender?: boolean; trust_sender?: boolean }>();
  if (!Array.isArray(ids) || !ids.length) throw new HttpError(400, '请选择线程');
  for (const id of ids.slice(0, 200)) {
    const t = await assertThreadAccess(c.env, user, id);
    if (action === 'delete' && !t.is_trashed) throw new HttpError(400, '只能彻底删除垃圾箱中的线程');
  }
  await applyAction(c.env, ids.slice(0, 200), action);
  const blocking = block_sender || action === 'phishing';
  const senders = blocking || trust_sender ? await senderRules(c.env, user, ids.slice(0, 200), blocking ? 'block' : 'safe') : [];
  return c.json({ ok: true, count: Math.min(ids.length, 200), senders });
});

/** 清空垃圾邮件：全部移到垃圾箱（可在垃圾箱中恢复） */
threads.post('/empty-spam', async (c) => {
  const user = currentUser(c);
  const mailbox = c.req.query('mailbox');
  const ids = (await accessibleMailboxes(c.env, user)).map((b) => b.id).filter((id) => !mailbox || mailbox === 'all' || id === mailbox);
  if (!ids.length) return c.json({ ok: true, count: 0 });
  const r = await c.env.DB.prepare(`UPDATE threads SET is_trashed = 1 WHERE ai_is_spam = 1 AND is_trashed = 0 AND mailbox_id IN (${inClause(ids.length)})`)
    .bind(...ids)
    .run();
  return c.json({ ok: true, count: r.meta.changes || 0 });
});

threads.delete('/:id', async (c) => {
  const user = currentUser(c);
  const id = c.req.param('id');
  const t = await assertThreadAccess(c.env, user, id);
  if (!t.is_trashed) throw new HttpError(400, '只能彻底删除垃圾箱中的线程');
  await deleteThreadPermanently(c.env, id);
  return c.json({ ok: true });
});

export default threads;
