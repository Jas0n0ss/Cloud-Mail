-- 「给对方写过信」改为查通讯录的 sent_count，不再对已发送邮件的收件人 JSON 做 LIKE 全表扫描
ALTER TABLE contacts ADD COLUMN sent_count INTEGER NOT NULL DEFAULT 0;

-- 按已发送邮件回填（收件人 + 抄送）
INSERT INTO contacts (id, user_id, name, email, interaction_count, last_interaction_at, created_at, sent_count)
SELECT 'ct_' || lower(hex(randomblob(10))), user_id, '', addr, 0, last_at, last_at, n
FROM (
  SELECT m.user_id, lower(json_extract(j.value, '$.address')) AS addr, COUNT(*) AS n, MAX(m.created_at) AS last_at
  FROM messages m, json_each(CASE WHEN json_valid(m.to_addrs) THEN m.to_addrs ELSE '[]' END) j
  WHERE m.direction = 'outbound' AND m.status = 'sent' AND m.user_id IS NOT NULL
  GROUP BY m.user_id, addr
  UNION ALL
  SELECT m.user_id, lower(json_extract(j.value, '$.address')) AS addr, COUNT(*) AS n, MAX(m.created_at) AS last_at
  FROM messages m, json_each(CASE WHEN json_valid(m.cc_addrs) THEN m.cc_addrs ELSE '[]' END) j
  WHERE m.direction = 'outbound' AND m.status = 'sent' AND m.user_id IS NOT NULL
  GROUP BY m.user_id, addr
)
WHERE addr IS NOT NULL AND addr != ''
ON CONFLICT(user_id, email) DO UPDATE SET sent_count = contacts.sent_count + excluded.sent_count;
