#!/usr/bin/env node
/**
 * 一键创建 Cloudflare 资源（需先 npx wrangler login）：
 *   1. wrangler d1 create cloud-mail-db，并把 database_id 写入 wrangler.toml
 *   2. wrangler r2 bucket create cloud-mail-storage
 *   3. 应用远程数据库迁移
 * 密钥（JWT_SECRET 等）仍需手动 wrangler secret put，见 DEPLOY.md
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const DB = 'cloud-mail-db';
const BUCKET = 'cloud-mail-storage';
const run = (args, capture = false) =>
  execFileSync('npx', ['wrangler', ...args], { encoding: 'utf8', stdio: capture ? ['inherit', 'pipe', 'pipe'] : 'inherit' });

let toml = readFileSync('wrangler.toml', 'utf8');
if (/database_id = "0{8}-/.test(toml)) {
  console.log(`→ 创建 D1 数据库 ${DB}`);
  let out = '';
  try {
    out = run(['d1', 'create', DB], true);
  } catch (e) {
    out = String(e.stdout || '') + String(e.stderr || '');
    if (!/already exists/i.test(out)) throw e;
    out = run(['d1', 'info', DB, '--json'], true);
  }
  const id = out.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
  if (!id) {
    console.error('未能解析 database_id，请手动填写 wrangler.toml：\n' + out);
    process.exit(1);
  }
  toml = toml.replace(/database_id = "[^"]*"/, `database_id = "${id}"`);
  writeFileSync('wrangler.toml', toml);
  console.log(`✓ database_id = ${id}`);
} else {
  console.log('✓ wrangler.toml 已配置 database_id，跳过创建 D1');
}

console.log(`→ 创建 R2 存储桶 ${BUCKET}`);
try {
  run(['r2', 'bucket', 'create', BUCKET], true);
  console.log('✓ R2 存储桶已创建');
} catch (e) {
  const out = String(e.stdout || '') + String(e.stderr || '');
  if (/already exists|already owned/i.test(out)) console.log('✓ R2 存储桶已存在');
  else throw e;
}

console.log('→ 应用远程数据库迁移');
run(['d1', 'migrations', 'apply', DB, '--remote']);
console.log('\n下一步：设置密钥（见 DEPLOY.md「环境配置」），然后 npm run deploy');
