import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { currentUser, HttpError } from '../lib/auth';
import { isEmail, now, parseJSON, uid } from '../lib/util';

const contacts = new Hono<AppEnv>();

const fmt = (r: Record<string, unknown>) => ({ ...r, tags: parseJSON(r.tags as string, []) });

contacts.get('/', async (c) => {
  const user = currentUser(c);
  const q = (c.req.query('q') || '').trim();
  const limit = Math.min(500, parseInt(c.req.query('limit') || '200', 10) || 200);
  const like = `%${q}%`;
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM contacts WHERE user_id = ? AND (? = '' OR name LIKE ? OR email LIKE ? OR company LIKE ? OR tags LIKE ?)
     ORDER BY interaction_count DESC, last_interaction_at DESC LIMIT ?`,
  )
    .bind(user.id, q, like, like, like, like, limit)
    .all<Record<string, unknown>>();
  return c.json({ contacts: results.map(fmt) });
});

interface ContactInput {
  name?: string;
  email?: string;
  company?: string;
  notes?: string;
  tags?: string[];
}

contacts.post('/', async (c) => {
  const user = currentUser(c);
  const b = await c.req.json<ContactInput>();
  const email = (b.email || '').trim().toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, '邮箱格式不正确');
  const id = uid('ct');
  await c.env.DB.prepare(
    `INSERT INTO contacts (id, user_id, name, email, company, notes, tags, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, email) DO UPDATE SET name = excluded.name, company = excluded.company, notes = excluded.notes, tags = excluded.tags`,
  )
    .bind(id, user.id, b.name || '', email, b.company || '', b.notes || '', JSON.stringify(b.tags || []), now())
    .run();
  return c.json({ ok: true });
});

contacts.patch('/:id', async (c) => {
  const user = currentUser(c);
  const b = await c.req.json<ContactInput>();
  if (b.email !== undefined && !isEmail(b.email.trim())) throw new HttpError(400, '邮箱格式不正确');
  await c.env.DB.prepare(
    `UPDATE contacts SET name = COALESCE(?, name), email = COALESCE(?, email), company = COALESCE(?, company), notes = COALESCE(?, notes),
       tags = COALESCE(?, tags) WHERE id = ? AND user_id = ?`,
  )
    .bind(b.name ?? null, b.email?.trim().toLowerCase() ?? null, b.company ?? null, b.notes ?? null, b.tags ? JSON.stringify(b.tags) : null, c.req.param('id'), user.id)
    .run();
  return c.json({ ok: true });
});

contacts.delete('/:id', async (c) => {
  const user = currentUser(c);
  await c.env.DB.prepare('DELETE FROM contacts WHERE id = ? AND user_id = ?').bind(c.req.param('id'), user.id).run();
  return c.json({ ok: true });
});

export default contacts;
