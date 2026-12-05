-- 记录会话移进垃圾箱的时间，定时任务据此彻底删除超过 30 天的会话（与 Outlook 默认一致）
ALTER TABLE threads ADD COLUMN trashed_at INTEGER;
-- 已经在垃圾箱里的会话从现在起算，给 30 天缓冲
UPDATE threads SET trashed_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE is_trashed = 1;

CREATE TRIGGER IF NOT EXISTS trg_threads_trashed_at AFTER UPDATE OF is_trashed ON threads
WHEN NEW.is_trashed = 1 AND OLD.is_trashed = 0
BEGIN
  UPDATE threads SET trashed_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_threads_untrashed AFTER UPDATE OF is_trashed ON threads
WHEN NEW.is_trashed = 0 AND OLD.is_trashed = 1
BEGIN
  UPDATE threads SET trashed_at = NULL WHERE id = NEW.id;
END;

CREATE INDEX IF NOT EXISTS idx_threads_trashed_at ON threads(trashed_at) WHERE trashed_at IS NOT NULL;
