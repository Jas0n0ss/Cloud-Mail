-- 收件规则：条件都满足时执行动作（JSON）
CREATE TABLE IF NOT EXISTS mail_rules (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  cond        TEXT NOT NULL,   -- {"from":"","to":"","subject":"","body":""}，包含即匹配，不区分大小写
  action      TEXT NOT NULL,   -- {"label":"","archive":false,"trash":false,"read":false,"star":false,"stop":false}
  enabled     INTEGER NOT NULL DEFAULT 1,
  sort        INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mail_rules_user ON mail_rules(user_id, sort);
