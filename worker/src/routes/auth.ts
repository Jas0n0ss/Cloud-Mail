import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { currentUser, HttpError, jwtSecret, requireAuth } from '../lib/auth';
import { hashPassword, signJWT, verifyPassword } from '../lib/crypto';
import { createUserWithMailbox, sendableAddresses } from '../lib/db';
import { getRegistration, registrableDomains, RESERVED_LOCAL_PARTS } from '../lib/registration';
import { now } from '../lib/util';

const auth = new Hono<AppEnv>();

// 简易登录限流（单实例内存）：同一 IP + 邮箱 10 分钟内最多 10 次失败
const failures = new Map<string, { n: number; until: number }>();

auth.post('/login', async (c) => {
  const { email, password } = await c.req.json<{ email?: string; password?: string }>().catch(() => ({}) as { email?: string; password?: string });
  if (!email || !password) throw new HttpError(400, '请输入邮箱和密码');
  const key = `${c.req.header('CF-Connecting-IP') || 'local'}:${email.toLowerCase()}`;
  const f = failures.get(key);
  if (f && f.n >= 10 && f.until > now()) throw new HttpError(429, '登录失败次数过多，请 10 分钟后再试');

  const user = await c.env.DB.prepare('SELECT * FROM users WHERE email = ?')
    .bind(email.trim().toLowerCase())
    .first<{ id: string; email: string; name: string; role: string; password_hash: string; is_active: number; token_version: number }>();
  const ok = user && user.is_active ? await verifyPassword(password, user.password_hash) : false;
  if (!user || !ok) {
    failures.set(key, { n: (f && f.until > now() ? f.n : 0) + 1, until: now() + 10 * 60 * 1000 });
    throw new HttpError(401, '邮箱或密码错误');
  }
  failures.delete(key);
  await c.env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(now(), user.id).run();
  const hours = parseFloat(c.env.JWT_EXPIRES_HOURS || '168') || 168;
  const token = await signJWT({ sub: user.id, email: user.email, role: user.role, tv: user.token_version }, jwtSecret(c.env), hours);
  return c.json({ token, expiresIn: hours * 3600, user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});

/** 登录页用：是否开放注册、可注册的域名 */
auth.get('/config', async (c) => {
  const domains = await registrableDomains(c.env);
  return c.json({ name: c.env.APP_NAME || 'Cloud-Mail', registration: domains.length > 0, domains });
});

// 注册限流（单实例内存）：同一 IP 每小时最多 5 次
const signups = new Map<string, { n: number; until: number }>();

auth.post('/register', async (c) => {
  const domains = await registrableDomains(c.env);
  if (!domains.length) throw new HttpError(403, '公开注册已关闭，请联系管理员创建账号');

  const ip = c.req.header('CF-Connecting-IP') || 'local';
  const s = signups.get(ip);
  if (s && s.until > now() && s.n >= 5) throw new HttpError(429, '注册过于频繁，请稍后再试');

  const b = await c.req.json<{ email?: string; password?: string; name?: string }>().catch(() => ({}) as { email?: string; password?: string; name?: string });
  const email = (b.email || '').trim().toLowerCase();
  const m = email.match(/^([a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?)@([a-z0-9.-]+)$/);
  if (!m) throw new HttpError(400, '邮箱地址只能包含小写字母、数字、点、下划线和连字符');
  const [, local, domain] = m;
  if (!domains.includes(domain)) throw new HttpError(400, `不能注册 @${domain} 的地址`);
  if (RESERVED_LOCAL_PARTS.has(local)) throw new HttpError(400, '这个地址是系统保留地址，请换一个');
  if (!b.password || b.password.length < 8) throw new HttpError(400, '密码至少 8 位');

  const taken = await c.env.DB.prepare('SELECT 1 FROM users WHERE email = ?1 UNION SELECT 1 FROM mailboxes WHERE address = ?1').bind(email).first();
  if (taken) throw new HttpError(409, '这个地址已被占用');

  signups.set(ip, { n: (s && s.until > now() ? s.n : 0) + 1, until: now() + 60 * 60 * 1000 });
  const name = (b.name || '').trim().slice(0, 60) || local;
  const id = await createUserWithMailbox(c.env, { email, password: b.password, name, role: 'member', createMailbox: true });
  const hours = parseFloat(c.env.JWT_EXPIRES_HOURS || '168') || 168;
  const token = await signJWT({ sub: id, email, role: 'member', tv: 0 }, jwtSecret(c.env), hours);
  return c.json({ token, expiresIn: hours * 3600, user: { id, email, name, role: 'member' } });
});

auth.get('/me', requireAuth, async (c) => {
  const u = currentUser(c);
  const mailboxes = await sendableAddresses(c.env, u);
  return c.json({
    user: { id: u.id, email: u.email, name: u.name, role: u.role, default_from: u.default_from },
    mailboxes: mailboxes.map((m) => ({ id: m.id, address: m.address, display_name: m.display_name, is_shared: !!m.is_shared, alias_of: m.alias_of })),
    app: { name: c.env.APP_NAME || 'Cloud-Mail', registration: (await getRegistration(c.env)).enabled },
  });
});

auth.post('/password', requireAuth, async (c) => {
  const u = currentUser(c);
  const { oldPassword, newPassword } = await c.req.json<{ oldPassword: string; newPassword: string }>();
  if (!newPassword || newPassword.length < 8) throw new HttpError(400, '新密码至少 8 位');
  const row = await c.env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(u.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(oldPassword || '', row.password_hash))) throw new HttpError(400, '原密码不正确');
  await c.env.DB.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?')
    .bind(await hashPassword(newPassword), now(), u.id)
    .run();
  return c.json({ ok: true, message: '密码已更新，请重新登录' });
});

auth.patch('/profile', requireAuth, async (c) => {
  const u = currentUser(c);
  const { name, default_from } = await c.req.json<{ name?: string; default_from?: string }>();
  if (default_from) {
    const list = await sendableAddresses(c.env, u);
    if (!list.some((m) => m.address === default_from.toLowerCase())) throw new HttpError(400, '默认发件地址不可用');
  }
  await c.env.DB.prepare('UPDATE users SET name = COALESCE(?, name), default_from = COALESCE(?, default_from), updated_at = ? WHERE id = ?')
    .bind(name ?? null, default_from?.toLowerCase() ?? null, now(), u.id)
    .run();
  return c.json({ ok: true });
});

export default auth;
