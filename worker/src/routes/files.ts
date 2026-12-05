/**
 * R2 云盘、邮件附件与原始 .eml 下载
 * 云盘文件统一存放在 drive/{userId}/ 前缀下
 */
import { Hono } from 'hono';
import type { AppEnv, AuthUser, Env } from '../env';
import { currentUser, HttpError } from '../lib/auth';
import { accessibleMailboxes, getSetting, setSetting } from '../lib/db';
import { refreshThread } from '../lib/threads';
import { now, safeFilename } from '../lib/util';

export const files = new Hono<AppEnv>();
export const downloads = new Hono<AppEnv>();

function root(user: AuthUser): string {
  return `drive/${user.id}/`;
}

function cleanPath(p: string | undefined): string {
  const parts = (p || '')
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && s !== '.' && s !== '..')
    .map(safeFilename);
  return parts.length ? `${parts.join('/')}/` : '';
}

/** 同名文件已存在时自动改名为「名称 (1).ext」「名称 (2).ext」，不覆盖原文件 */
async function freeKey(env: Env, dir: string, name: string): Promise<string> {
  const dot = name.lastIndexOf('.');
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let i = 0; i < 100; i++) {
    const key = dir + (i ? `${base} (${i})${ext}` : name);
    if (!(await env.BUCKET.head(key))) return key;
  }
  throw new HttpError(409, `「${name}」的同名文件太多，请先整理`);
}

/** 用量统计要列出全部文件，结果缓存 10 分钟；上传、删除、重命名后清掉缓存 */
const usageKey = (user: AuthUser) => `drive_usage:${user.id}`;
const dropUsage = (env: Env, user: AuthUser) => env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(usageKey(user)).run();

function objectResponse(obj: R2ObjectBody, filename: string, inline: boolean): Response {
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  if (!headers.get('content-type')) headers.set('content-type', 'application/octet-stream');
  headers.set('content-length', String(obj.size));
  headers.set('etag', obj.httpEtag);
  headers.set('content-disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(filename)}`);
  headers.set('x-content-type-options', 'nosniff');
  // 防止 HTML / SVG 附件在本域执行脚本
  headers.set('content-security-policy', "default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; sandbox");
  headers.set('cache-control', 'private, max-age=300');
  return new Response(obj.body, { headers });
}

files.get('/', async (c) => {
  const user = currentUser(c);
  const prefix = root(user) + cleanPath(c.req.query('path'));
  // 分页：每页最多 1000 项，前端用 cursor 加载更多
  const listed = await c.env.BUCKET.list({ prefix, delimiter: '/', limit: 1000, include: ['httpMetadata'], cursor: c.req.query('cursor') || undefined });
  const folders = listed.delimitedPrefixes.map((p) => ({ name: p.slice(prefix.length, -1), path: p.slice(root(user).length) }));
  const items = listed.objects
    .filter((o) => !o.key.endsWith('/.keep'))
    .map((o) => ({
      key: o.key,
      name: o.key.slice(prefix.length),
      path: o.key.slice(root(user).length),
      size: o.size,
      mime: o.httpMetadata?.contentType || 'application/octet-stream',
      uploaded: o.uploaded.getTime(),
    }));
  return c.json({ path: prefix.slice(root(user).length), folders, files: items, truncated: listed.truncated, cursor: listed.truncated ? listed.cursor : null });
});

files.get('/usage', async (c) => {
  const user = currentUser(c);
  const cached = await getSetting(c.env, usageKey(user));
  if (cached) {
    const u = JSON.parse(cached) as { size: number; count: number; at: number };
    if (now() - u.at < 10 * 60_000) return c.json({ size: u.size, count: u.count });
  }
  let size = 0;
  let count = 0;
  let cursor: string | undefined;
  do {
    const r = await c.env.BUCKET.list({ prefix: root(user), cursor, limit: 1000 });
    for (const o of r.objects) {
      size += o.size;
      count++;
    }
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
  await setSetting(c.env, usageKey(user), JSON.stringify({ size, count, at: now() }));
  return c.json({ size, count });
});

files.post('/upload', async (c) => {
  const user = currentUser(c);
  const form = await c.req.formData();
  const dir = root(user) + cleanPath(String(form.get('path') || ''));
  const uploads = form.getAll('file').filter((f): f is File => typeof f !== 'string');
  if (!uploads.length) throw new HttpError(400, '请选择文件');
  const out = [];
  for (const f of uploads) {
    if (f.size > 100 * 1024 * 1024) throw new HttpError(413, `文件「${f.name}」超过 100MB，请使用 wrangler 或 R2 控制台上传`);
    const key = await freeKey(c.env, dir, safeFilename(f.name));
    await c.env.BUCKET.put(key, f.stream(), { httpMetadata: { contentType: f.type || 'application/octet-stream' } });
    out.push({ key, name: key.slice(dir.length), size: f.size, mime: f.type });
  }
  await dropUsage(c.env, user);
  return c.json({ files: out });
});

files.post('/folder', async (c) => {
  const user = currentUser(c);
  const { path } = await c.req.json<{ path: string }>();
  const p = cleanPath(path);
  if (!p) throw new HttpError(400, '文件夹名称无效');
  await c.env.BUCKET.put(`${root(user)}${p}.keep`, '');
  return c.json({ ok: true, path: p });
});

files.post('/rename', async (c) => {
  const user = currentUser(c);
  const { path, name } = await c.req.json<{ path: string; name: string }>();
  const from = root(user) + cleanPath(path).slice(0, -1);
  const dir = from.slice(0, from.lastIndexOf('/') + 1);
  const to = dir + safeFilename(name || '');
  if (to === from) return c.json({ ok: true, path: to.slice(root(user).length) });
  if (!name?.trim() || to === dir) throw new HttpError(400, '文件名无效');
  if (await c.env.BUCKET.head(to)) throw new HttpError(409, '已有同名文件，请换一个名字');
  const obj = await c.env.BUCKET.get(from);
  if (!obj) throw new HttpError(404, '文件不存在');
  // R2 没有重命名：先完整写入新文件并确认，再删旧文件；中途失败时原文件还在
  await c.env.BUCKET.put(to, obj.body, { httpMetadata: obj.httpMetadata, customMetadata: obj.customMetadata });
  const written = await c.env.BUCKET.head(to);
  if (!written || written.size !== obj.size) {
    await c.env.BUCKET.delete(to);
    throw new HttpError(500, '重命名失败，原文件未改动');
  }
  await c.env.BUCKET.delete(from);
  return c.json({ ok: true, path: to.slice(root(user).length) });
});

files.get('/download', async (c) => {
  const user = currentUser(c);
  const rel = cleanPath(c.req.query('path')).slice(0, -1);
  if (!rel) throw new HttpError(400, '缺少 path');
  const obj = await c.env.BUCKET.get(root(user) + rel);
  if (!obj) throw new HttpError(404, '文件不存在');
  return objectResponse(obj, rel.split('/').pop()!, c.req.query('inline') === '1');
});

files.delete('/', async (c) => {
  const user = currentUser(c);
  const raw = c.req.query('path') || '';
  const isDir = raw.endsWith('/');
  const rel = cleanPath(raw);
  if (!rel) throw new HttpError(400, '缺少 path');
  await dropUsage(c.env, user);
  if (!isDir) {
    await c.env.BUCKET.delete(root(user) + rel.slice(0, -1));
    return c.json({ ok: true, deleted: 1 });
  }
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const r = await c.env.BUCKET.list({ prefix: root(user) + rel, cursor, limit: 1000 });
    if (r.objects.length) await c.env.BUCKET.delete(r.objects.map((o) => o.key));
    deleted += r.objects.length;
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
  return c.json({ ok: true, deleted });
});

/** 把邮件附件保存到云盘 */
files.post('/save-attachment', async (c) => {
  const user = currentUser(c);
  const { attachmentId, path } = await c.req.json<{ attachmentId: string; path?: string }>();
  const att = await loadAttachment(c.env, user, attachmentId);
  const obj = await c.env.BUCKET.get(att.r2_key);
  if (!obj) throw new HttpError(404, '附件不存在');
  const key = await freeKey(c.env, root(user) + cleanPath(path || '邮件附件'), safeFilename(att.filename));
  await c.env.BUCKET.put(key, obj.body, { httpMetadata: { contentType: att.mime_type } });
  await dropUsage(c.env, user);
  return c.json({ ok: true, path: key.slice(root(user).length) });
});

async function loadAttachment(env: Env, user: AuthUser, id: string) {
  const att = await env.DB.prepare(
    'SELECT a.*, m.mailbox_id, m.user_id AS owner_id, m.status FROM attachments a JOIN messages m ON m.id = a.message_id WHERE a.id = ?',
  )
    .bind(id)
    .first<{ r2_key: string; filename: string; mime_type: string; mailbox_id: string; owner_id: string | null; status: string }>();
  if (!att) throw new HttpError(404, '附件不存在');
  const boxes = await accessibleMailboxes(env, user);
  if (!boxes.some((b) => b.id === att.mailbox_id)) throw new HttpError(403, '无权访问该附件');
  return att;
}

downloads.get('/attachments/:id', async (c) => {
  const user = currentUser(c);
  const att = await loadAttachment(c.env, user, c.req.param('id'));
  const obj = await c.env.BUCKET.get(att.r2_key);
  if (!obj) throw new HttpError(404, '附件文件已丢失');
  return objectResponse(obj, att.filename, c.req.query('inline') === '1');
});

/** 单封邮件标记已读 / 未读 */
downloads.patch('/messages/:id', async (c) => {
  const user = currentUser(c);
  const m = await c.env.DB.prepare('SELECT mailbox_id, thread_id FROM messages WHERE id = ?')
    .bind(c.req.param('id'))
    .first<{ mailbox_id: string; thread_id: string }>();
  if (!m) throw new HttpError(404, '邮件不存在');
  const boxes = await accessibleMailboxes(c.env, user);
  if (!boxes.some((b) => b.id === m.mailbox_id)) throw new HttpError(403, '无权访问');
  const b = await c.req.json<{ read?: boolean }>();
  if (typeof b.read === 'boolean') {
    await c.env.DB.prepare('UPDATE messages SET is_read = ? WHERE id = ?').bind(b.read ? 1 : 0, c.req.param('id')).run();
    await refreshThread(c.env, m.thread_id);
  }
  return c.json({ ok: true });
});

downloads.get('/messages/:id/raw', async (c) => {
  const user = currentUser(c);
  const m = await c.env.DB.prepare('SELECT mailbox_id, raw_r2_key, subject FROM messages WHERE id = ?')
    .bind(c.req.param('id'))
    .first<{ mailbox_id: string; raw_r2_key: string | null; subject: string }>();
  if (!m || !m.raw_r2_key) throw new HttpError(404, '原始邮件不存在');
  const boxes = await accessibleMailboxes(c.env, user);
  if (!boxes.some((b) => b.id === m.mailbox_id)) throw new HttpError(403, '无权访问');
  const obj = await c.env.BUCKET.get(m.raw_r2_key);
  if (!obj) throw new HttpError(404, '原始邮件文件已丢失');
  return objectResponse(obj, `${safeFilename(m.subject || 'message').slice(0, 80)}.eml`, false);
});
