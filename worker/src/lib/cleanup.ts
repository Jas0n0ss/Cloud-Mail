/**
 * 每日清理（03:00 UTC 定时任务）：
 *  - 垃圾箱里超过 30 天的会话彻底删除（连同 R2 里的原文、正文、附件）
 *  - 写信上传后没有发出、也没有被草稿引用的附件（uploads/，超过 7 天）
 *  - 已删除用户留下的云盘文件和上传文件（drive/{userId}/、uploads/{userId}/）
 *  - 过期的限流计数
 *  - 以前转存 R2 的大邮件补上搜索文本
 */
import type { Env } from '../env';
import { deleteThreadPermanently } from '../routes/threads';
import { backfillSearchText } from './db';
import { purgeRateLimits } from './ratelimit';
import { now } from './util';

const DAY = 86_400_000;
export const TRASH_DAYS = 30;

export async function purgeTrash(env: Env, limit = 200): Promise<number> {
  const { results } = await env.DB.prepare('SELECT id FROM threads WHERE trashed_at IS NOT NULL AND trashed_at < ? LIMIT ?')
    .bind(now() - TRASH_DAYS * DAY, limit)
    .all<{ id: string }>();
  for (const t of results) await deleteThreadPermanently(env, t.id);
  return results.length;
}

/** 列出某前缀下的全部对象（R2 每页最多 1000 个） */
async function* listAll(env: Env, prefix: string) {
  let cursor: string | undefined;
  do {
    const page = await env.BUCKET.list({ prefix, cursor, limit: 1000 });
    yield* page.objects;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

/** 用户 ID 列表：drive/ 和 uploads/ 下的第一级目录 */
async function userDirs(env: Env, prefix: string): Promise<string[]> {
  const out: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.BUCKET.list({ prefix, delimiter: '/', cursor, limit: 1000 });
    out.push(...page.delimitedPrefixes);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

async function deleteKeys(env: Env, keys: string[]) {
  for (let i = 0; i < keys.length; i += 1000) await env.BUCKET.delete(keys.slice(i, i + 1000));
}

export async function purgeOrphanFiles(env: Env): Promise<{ uploads: number; orphanUsers: number }> {
  const { results: users } = await env.DB.prepare('SELECT id FROM users').all<{ id: string }>();
  const alive = new Set(users.map((u) => u.id));
  // 草稿里引用着的上传附件不能删
  const { results: drafts } = await env.DB.prepare(`SELECT draft_meta FROM messages WHERE status = 'draft' AND draft_meta LIKE '%uploads/%'`).all<{ draft_meta: string }>();
  const draftRefs = drafts.map((d) => d.draft_meta).join('\n');

  let uploads = 0;
  let orphanUsers = 0;
  for (const root of ['drive/', 'uploads/']) {
    for (const dir of await userDirs(env, root)) {
      const userId = dir.slice(root.length, -1);
      const keys: string[] = [];
      if (!alive.has(userId)) {
        for await (const o of listAll(env, dir)) keys.push(o.key);
        if (keys.length) orphanUsers++;
      } else if (root === 'uploads/') {
        for await (const o of listAll(env, dir)) {
          if (o.uploaded.getTime() < now() - 7 * DAY && !draftRefs.includes(o.key)) keys.push(o.key);
        }
        uploads += keys.length;
      }
      await deleteKeys(env, keys);
    }
  }
  return { uploads, orphanUsers };
}

export async function dailyCleanup(env: Env): Promise<string> {
  const trash = await purgeTrash(env);
  const files = await purgeOrphanFiles(env);
  const limits = await purgeRateLimits(env);
  const search = await backfillSearchText(env);
  return `trash=${trash} uploads=${files.uploads} orphanUsers=${files.orphanUsers} rateLimits=${limits} searchBackfill=${search}`;
}
