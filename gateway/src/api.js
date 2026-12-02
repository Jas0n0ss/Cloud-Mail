/**
 * 调用 Cloud-Mail Worker 的 /api/sync 接口。每个登录会话持有自己的 API Key。
 */
const BASE = (process.env.CLOUD_MAIL_URL || 'http://localhost:8787').replace(/\/+$/, '');
const UA = 'Cloud-Mail-Gateway/1.0';

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export class Api {
  constructor(key) {
    this.key = key;
  }

  async req(method, path, body, raw = false) {
    const res = await fetch(`${BASE}/api${path}`, {
      method,
      headers: {
        'X-API-Key': this.key,
        'User-Agent': UA,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        if (j.error) msg = j.error;
      } catch {
        /* 非 JSON */
      }
      throw new ApiError(res.status, msg);
    }
    if (raw) return Buffer.from(await res.arrayBuffer());
    return res.json();
  }

  /** 校验 API Key，返回账号邮箱 */
  async me() {
    const r = await this.req('GET', '/auth/me');
    return r.user || r;
  }

  folders() {
    return this.req('GET', '/sync/folders');
  }

  messages(folder) {
    return this.req('GET', `/sync/folders/${encodeURIComponent(folder)}/messages`);
  }

  raw(id) {
    return this.req('GET', `/sync/messages/${encodeURIComponent(id)}/raw`, null, true);
  }

  flags(ids, patch) {
    return this.req('POST', '/sync/flags', { ids, ...patch });
  }

  move(ids, folder) {
    return this.req('POST', '/sync/move', { ids, folder });
  }

  expunge(ids, folder) {
    return this.req('POST', '/sync/expunge', { ids, folder });
  }

  append(folder, raw, seen) {
    return this.req('POST', '/sync/append', { folder, raw: raw.toString('base64'), seen });
  }

  send(raw, mailFrom, rcptTo) {
    return this.req('POST', '/sync/send', { raw: raw.toString('base64'), mailFrom, rcptTo });
  }
}

/**
 * 登录校验：用户名必须是账号邮箱，密码是该账号的 API Key。
 * 连续失败的 IP 暂时拒绝，防止暴力破解。
 */
const failures = new Map();

export async function authenticate(username, password, ip) {
  const f = failures.get(ip);
  if (f && f.count >= 5 && Date.now() - f.at < 15 * 60_000) throw new ApiError(429, '登录失败次数过多，请 15 分钟后再试');
  const fail = () => {
    const cur = failures.get(ip) || { count: 0, at: 0 };
    failures.set(ip, { count: cur.count + 1, at: Date.now() });
    return null;
  };
  if (!username || !password || !password.startsWith('cm_')) return fail();
  const api = new Api(password);
  let me;
  try {
    me = await api.me();
  } catch (e) {
    if (e.status === 401) return fail();
    throw e;
  }
  if (!me?.email || me.email.toLowerCase() !== String(username).trim().toLowerCase()) return fail();
  failures.delete(ip);
  return { api, email: me.email };
}
