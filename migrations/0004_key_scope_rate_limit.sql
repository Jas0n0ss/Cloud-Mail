-- 安全加固
--
-- 1. API Key 增加权限范围：full = 全部接口（脚本用），mail = 只能收信和发信（邮件客户端密码）。
--    已有的邮件客户端密码按名称前缀「邮件客户端：」归为 mail。
ALTER TABLE api_keys ADD COLUMN scope TEXT NOT NULL DEFAULT 'full';
UPDATE api_keys SET scope = 'mail' WHERE name LIKE '邮件客户端：%';

-- 2. 登录 / 注册限流计数：放在 D1 里，所有 Worker 实例共用（原来只在单个实例内存里，换个实例就重新计数）
CREATE TABLE IF NOT EXISTS rate_limits (
  key       TEXT PRIMARY KEY,
  n         INTEGER NOT NULL,
  reset_at  INTEGER NOT NULL
);
