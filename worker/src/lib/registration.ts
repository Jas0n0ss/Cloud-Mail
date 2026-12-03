/**
 * 公开注册开关：管理员在「设置 → 用户」里开启后，登录页出现注册入口。
 * 只能注册已添加域名下、尚未被占用的地址，注册即创建成员账号和同名邮箱。
 */
import type { Env } from '../env';
import { getSetting, setSetting } from './db';

export interface RegistrationSettings {
  enabled: boolean;
  /** 允许注册的域名；空数组表示全部已添加的域名 */
  domains: string[];
}

const KEY = 'registration';

/** 系统保留的本地部分，防止被普通用户注册后冒充 */
export const RESERVED_LOCAL_PARTS = new Set([
  'admin', 'administrator', 'root', 'postmaster', 'hostmaster', 'webmaster', 'abuse', 'security', 'noreply', 'no-reply',
  'mailer-daemon', 'support', 'help', 'info', 'billing', 'system', 'dmarc', 'ssl', 'www',
]);

export async function getRegistration(env: Env): Promise<RegistrationSettings> {
  const raw = await getSetting(env, KEY);
  try {
    const v = raw ? JSON.parse(raw) : {};
    return { enabled: !!v.enabled, domains: Array.isArray(v.domains) ? v.domains.map(String) : [] };
  } catch {
    return { enabled: false, domains: [] };
  }
}

export async function saveRegistration(env: Env, s: RegistrationSettings): Promise<void> {
  await setSetting(env, KEY, JSON.stringify({ enabled: !!s.enabled, domains: s.domains.map((d) => d.toLowerCase()) }));
}

/** 当前可注册的域名（已添加的域名 ∩ 管理员允许的域名） */
export async function registrableDomains(env: Env, s?: RegistrationSettings): Promise<string[]> {
  const cfg = s || (await getRegistration(env));
  if (!cfg.enabled) return [];
  const { results } = await env.DB.prepare('SELECT name FROM domains ORDER BY name').all<{ name: string }>();
  const all = results.map((r) => r.name.toLowerCase());
  return cfg.domains.length ? all.filter((d) => cfg.domains.includes(d)) : all;
}
