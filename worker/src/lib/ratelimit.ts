/**
 * 限流计数存在 D1 的 rate_limits 表里，所有 Worker 实例共用。
 * 原来用实例内存计数，请求落到别的实例就重新算，起不到限流作用。
 */
import type { Env } from '../env';
import { now } from './util';

/** 当前窗口内次数已达上限 */
export async function isLimited(env: Env, key: string, limit: number): Promise<boolean> {
  const row = await env.DB.prepare('SELECT n, reset_at FROM rate_limits WHERE key = ?').bind(key).first<{ n: number; reset_at: number }>();
  return !!row && row.reset_at > now() && row.n >= limit;
}

/** 记一次；窗口过期就从 1 重新开始 */
export async function bump(env: Env, key: string, windowMs: number): Promise<void> {
  const t = now();
  await env.DB.prepare(
    `INSERT INTO rate_limits (key, n, reset_at) VALUES (?1, 1, ?2)
     ON CONFLICT(key) DO UPDATE SET n = CASE WHEN reset_at <= ?3 THEN 1 ELSE n + 1 END,
                                    reset_at = CASE WHEN reset_at <= ?3 THEN ?2 ELSE reset_at END`,
  )
    .bind(key, t + windowMs, t)
    .run();
}

export async function clearLimit(env: Env, key: string): Promise<void> {
  await env.DB.prepare('DELETE FROM rate_limits WHERE key = ?').bind(key).run();
}

/** 定时任务：删掉过期的计数 */
export async function purgeRateLimits(env: Env): Promise<number> {
  const r = await env.DB.prepare('DELETE FROM rate_limits WHERE reset_at <= ?').bind(now()).run();
  return r.meta.changes || 0;
}
