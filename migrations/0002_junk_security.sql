-- 垃圾邮件与安全：拦截 / 安全发件人名单、发件人验证结果、垃圾邮件原因

CREATE TABLE IF NOT EXISTS sender_rules (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('block', 'safe')),  -- block = 拦截，safe = 安全发件人
  pattern     TEXT NOT NULL COLLATE NOCASE,                     -- 完整地址 user@example.com 或域名 @example.com
  created_at  INTEGER NOT NULL,
  UNIQUE (user_id, kind, pattern)
);
CREATE INDEX IF NOT EXISTS idx_sender_rules_user ON sender_rules(user_id, kind);

-- 发件人验证结果 JSON：{"spf":"pass","dkim":"pass","dmarc":"pass"}
ALTER TABLE messages ADD COLUMN auth_results TEXT;

-- 进入垃圾邮件的原因与时间（用于提示与自动清理）
ALTER TABLE threads ADD COLUMN spam_reason TEXT;
ALTER TABLE threads ADD COLUMN spam_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_threads_spam ON threads(ai_is_spam, spam_at);
