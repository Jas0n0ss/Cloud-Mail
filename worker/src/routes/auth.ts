import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { currentUser, HttpError, jwtSecret, requireAuth } from '../lib/auth';
import { hashPassword, signJWT, verifyPassword } from '../lib/crypto';
import { sendableAddresses } from '../lib/db';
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

// 已关闭公开注册：账号只能由管理员在「设置 → 用户」中创建
auth.all('/register', (c) => c.json({ error: '公开注册已关闭，请联系管理员创建账号' }, 403));

auth.get('/me', requireAuth, async (c) => {
  const u = currentUser(c);
  const mailboxes = await sendableAddresses(c.env, u);
  return c.json({
    user: { id: u.id, email: u.email, name: u.name, role: u.role, default_from: u.default_from },
    mailboxes: mailboxes.map((m) => ({ id: m.id, address: m.address, display_name: m.display_name, is_shared: !!m.is_shared, alias_of: m.alias_of })),
    app: { name: c.env.APP_NAME || 'Cloud-Mail', registration: false },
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
