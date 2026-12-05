import { Copy, KeyRound, Plus } from 'lucide-react';
import { useState } from 'react';
import { Empty, Modal, Spinner, useAsync, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { formatTime } from '../../lib/format';
import { Group, Row } from './shared';

interface KeyRow {
  id: string;
  name: string;
  key_prefix: string;
  last_used_at: number | null;
  expires_at: number | null;
  revoked_at: number | null;
  created_at: number;
}

export function ApiKeys() {
  const toast = useToast();
  const { data, reload } = useAsync(() => api.get<{ keys: KeyRow[] }>('/settings/api-keys'), []);
  const [created, setCreated] = useState<string | null>(null);
  const origin = window.location.origin;

  return (
    <>
      <Group
        title="API Key"
        desc="用于脚本或第三方系统调用 REST API。请求头携带 X-API-Key 或 Authorization: Bearer cm_xxx"
        action={
          <button
            className="btn btn-primary !h-7"
            onClick={async () => {
              const name = prompt('为这个 API Key 命名', '自动化脚本');
              if (!name) return;
              try {
                const r = await api.post<{ key: string }>('/settings/api-keys', { name });
                setCreated(r.key);
                reload();
              } catch (e) {
                toast((e as Error).message, 'error');
              }
            }}
          >
            <Plus size={14} /> 创建
          </button>
        }
      >
        {!data ? (
          <div className="flex justify-center p-8">
            <Spinner />
          </div>
        ) : !data.keys.length ? (
          <Empty icon={<KeyRound size={34} strokeWidth={1.2} />} title="还没有 API Key" />
        ) : (
          data.keys.map((k, i) => (
            <Row
              key={k.id}
              first={i === 0}
              label={<span className="flex items-center gap-2">{k.name}{k.revoked_at && <span className="badge !text-danger">已吊销</span>}</span>}
              hint={`${k.key_prefix} · 创建于 ${formatTime(k.created_at)} · ${k.last_used_at ? `最近使用 ${formatTime(k.last_used_at)}` : '从未使用'}`}
            >
              {!k.revoked_at && (
                <button
                  className="btn btn-danger !h-7"
                  onClick={async () => {
                    if (!confirm(`吊销「${k.name}」？使用它的程序将立即失效`)) return;
                    await api.del(`/settings/api-keys/${k.id}`);
                    reload();
                  }}
                >
                  吊销
                </button>
              )}
            </Row>
          ))
        )}
      </Group>
      <Group title="调用示例">
        <pre className="code-view scroll whitespace-pre p-4 text-fg-2">{`# 发送 Markdown 邮件
curl -X POST ${origin}/api/send \\
  -H "X-API-Key: cm_xxx" -H "Content-Type: application/json" \\
  -d '{"from":"admin@msfts.org","to":"someone@example.com","subject":"你好","mode":"markdown","body":"# 标题\\n- 列表"}'

# 原样发送纯文本
  -d '{"from":"admin@msfts.org","to":"someone@example.com","subject":"Hi","mode":"plain","body":"原样内容"}'

# 查询收件箱
curl ${origin}/api/threads?folder=inbox -H "X-API-Key: cm_xxx"`}</pre>
      </Group>
      <Modal
        open={!!created}
        onClose={() => setCreated(null)}
        title="API Key 已创建"
        footer={
          <button className="btn btn-primary" onClick={() => setCreated(null)}>
            我已保存
          </button>
        }
      >
        <p className="t-footnote mb-3 text-fg-2">这是唯一一次显示完整 Key，请立即复制保存。</p>
        <div className="flex items-center gap-2 rounded-xl bg-surface-2 p-3">
          <code className="min-w-0 flex-1 break-all font-mono text-[12.5px]">{created}</code>
          <button
            className="icon-btn"
            aria-label="复制"
            onClick={() => {
              navigator.clipboard.writeText(created || '');
              toast('已复制', 'success');
            }}
          >
            <Copy size={14} />
          </button>
        </div>
      </Modal>
    </>
  );
}
