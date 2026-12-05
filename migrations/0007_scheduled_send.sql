-- 定时发送 / 撤销发送：待发邮件就是带 send_at 的草稿。send_at = -1 表示正在发送
ALTER TABLE messages ADD COLUMN send_at INTEGER;
ALTER TABLE messages ADD COLUMN send_error TEXT;
CREATE INDEX IF NOT EXISTS idx_messages_send_at ON messages(send_at) WHERE send_at IS NOT NULL;
