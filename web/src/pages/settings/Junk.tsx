import { Plus, ShieldBan, ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Segmented, Spinner, Switch, useAsync, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { formatTime } from '../../lib/format';
import { Group, Row } from './shared';

interface SenderRule {
  id: string;
  pattern: string;
  created_at: number;
}

interface JunkConf {
  level: 'off' | 'standard' | 'strict';
  trustContacts: boolean;
  purgeDays: number;
  blockImages: boolean;
}

const JUNK_LEVELS: Record<JunkConf['level'], string> = {
  off: '不自动过滤，只有拦截名单中的发件人会进入垃圾邮件',
  standard: '发件人验证失败（DMARC / SPF 未通过）或上游已标记的邮件进入垃圾邮件；DMARC 失败的仿冒邮件即使冒充安全发件人也会拦下',
  strict: '在「标准」基础上，未通过 SPF 和 DKIM 验证、或显示名称冒充其他地址的邮件也进入垃圾邮件',
};

export function JunkSettings() {
  const toast = useToast();
  const { data, reload } = useAsync(() => api.get<{ settings: JunkConf; blocked: SenderRule[]; safe: SenderRule[] }>('/settings/junk'), []);
  const [conf, setConf] = useState<JunkConf | null>(null);
  useEffect(() => {
    if (data) setConf(data.settings);
  }, [data]);

  async function save(patch: Partial<JunkConf>) {
    if (!conf) return;
    const next = { ...conf, ...patch };
    setConf(next);
    try {
      await api.patch('/settings/junk', patch);
      toast('已保存', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
      setConf(conf);
    }
  }

  if (!data || !conf)
    return (
      <div className="flex justify-center p-8">
        <Spinner />
      </div>
    );

  return (
    <>
      <Group title="垃圾邮件筛选" desc="收信时自动检查发件人验证（SPF / DKIM / DMARC）和名单，可疑邮件直接进入「垃圾邮件」文件夹，不会出现在收件箱">
        <Row first label="筛选级别" hint={JUNK_LEVELS[conf.level]}>
          <Segmented
            value={conf.level}
            onChange={(v) => v !== conf.level && save({ level: v })}
            options={[
              { value: 'off', label: '关闭' },
              { value: 'standard', label: '标准' },
              { value: 'strict', label: '严格' },
            ]}
          />
        </Row>
        <Row label="信任我发过邮件的联系人" hint="给对方发过邮件后，对方的来信不会被判为垃圾邮件（拦截名单除外）">
          <Switch on={conf.trustContacts} onChange={(v) => save({ trustContacts: v })} />
        </Row>
        <Row label="自动清理垃圾邮件" hint="超过指定天数的垃圾邮件每天自动移到垃圾箱，仍可在垃圾箱中恢复">
          <select className="input !h-8 !w-auto" value={conf.purgeDays} onChange={(e) => save({ purgeDays: Number(e.target.value) })}>
            {[0, 7, 14, 30, 60, 90].map((d) => (
              <option key={d} value={d}>
                {d ? `${d} 天后` : '从不'}
              </option>
            ))}
          </select>
        </Row>
      </Group>

      <RuleList
        kind="block"
        title="拦截的发件人和域名"
        desc="来自这些地址或域名的邮件会直接进入垃圾邮件。在邮件里点「垃圾邮件 → 拦截发件人」也会添加到这里"
        rules={data.blocked}
        onChange={reload}
      />
      <RuleList
        kind="safe"
        title="安全发件人和域名"
        desc="来自这些地址或域名的邮件永远不会被判为垃圾邮件。在垃圾邮件里点「不是垃圾邮件并信任发件人」也会添加到这里"
        rules={data.safe}
        onChange={reload}
      />

      <Group title="隐私" desc="远程图片常被用来追踪你何时打开了邮件、你的 IP 和设备">
        <Row first label="阻止下载外部图片" hint="安全发件人和你发过邮件的联系人除外；其他邮件需要在阅读时点「显示图片」">
          <Switch on={conf.blockImages} onChange={(v) => save({ blockImages: v })} />
        </Row>
      </Group>

      <Group title="安全保护" desc="以下保护始终开启">
        <Row first label="垃圾邮件中禁用链接和图片" hint="防止钓鱼链接与追踪像素；确认安全后可在邮件中一键显示" />
        <Row label="发件人验证标识" hint="每封来信显示 SPF / DKIM / DMARC 结果，未通过验证的邮件会有红色警告" />
        <Row label="仿冒发件人提醒" hint="显示名称里含有与实际发件地址不同的邮箱时给出提醒" />
        <Row label="邮件沙盒渲染" hint="HTML 邮件在无脚本的沙盒中显示，脚本、表单、内嵌框架一律清除" />
      </Group>
    </>
  );
}

function RuleList({ kind, title, desc, rules, onChange }: { kind: 'block' | 'safe'; title: string; desc: string; rules: SenderRule[]; onChange: () => void }) {
  const toast = useToast();
  const [value, setValue] = useState('');
  async function add() {
    if (!value.trim()) return;
    try {
      const r = await api.post<{ pattern: string }>('/settings/sender-rules', { kind, pattern: value });
      toast(`已添加 ${r.pattern}`, 'success');
      setValue('');
      onChange();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }
  return (
    <Group title={title} desc={desc}>
      <div className="flex gap-2 p-3">
        <input
          className="input !h-8 flex-1"
          placeholder="user@example.com 或 example.com"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <button className="btn btn-primary !h-8" onClick={add}>
          <Plus size={14} /> 添加
        </button>
      </div>
      {rules.length === 0 ? (
        <div className="hairline-t t-footnote px-4 py-3 text-fg-3">暂无</div>
      ) : (
        rules.map((r) => (
          <Row
            key={r.id}
            label={
              <span className="flex items-center gap-2 font-mono text-[13px]">
                {kind === 'block' ? <ShieldBan size={14} className="text-danger" /> : <ShieldCheck size={14} className="text-success" />}
                {r.pattern.startsWith('@') ? `${r.pattern.slice(1)}（整个域名）` : r.pattern}
              </span>
            }
            hint={`添加于 ${formatTime(r.created_at)}`}
          >
            <button
              className="icon-btn"
              aria-label="移除"
              onClick={async () => {
                await api.del(`/settings/sender-rules/${r.id}`).catch((e) => toast(e.message, 'error'));
                onChange();
              }}
            >
              <Trash2 size={14} />
            </button>
          </Row>
        ))
      )}
    </Group>
  );
}
