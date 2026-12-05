import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Empty, Field, Modal, Spinner, Switch, useAsync, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { Group, Row } from './shared';

interface RuleCond {
  from: string;
  to: string;
  subject: string;
  body: string;
}

interface RuleAction {
  label: string;
  archive: boolean;
  trash: boolean;
  read: boolean;
  star: boolean;
  stop: boolean;
}

interface RuleRow {
  id: string;
  name: string;
  cond: RuleCond;
  action: RuleAction;
  enabled: boolean;
}

interface AutoReply {
  enabled: boolean;
  subject: string;
  body: string;
  start: number | null;
  end: number | null;
  contactsOnly: boolean;
}

const COND_FIELDS: [keyof RuleCond, string, string][] = [
  ["from", "发件人包含", "如 @github.com 或 张三"],
  ["to", "收件人 / 抄送包含", "如 sales@"],
  ["subject", "主题包含", "如 发票"],
  ["body", "正文包含", ""],
];

const ACTION_FLAGS: [keyof Omit<RuleAction, "label">, string][] = [
  ["read", "标为已读"],
  ["star", "加星标"],
  ["archive", "移到归档"],
  ["trash", "移到垃圾箱"],
  ["stop", "不再执行后面的规则"],
];

const describeRule = (r: RuleRow) =>
  [
    ...COND_FIELDS.filter(([k]) => r.cond[k]).map(
      ([k, l]) => `${l}「${r.cond[k]}」`,
    ),
    "→",
    ...(r.action.label ? [`加标签「${r.action.label}」`] : []),
    ...ACTION_FLAGS.filter(([k]) => r.action[k]).map(([, l]) => l),
  ].join(" ");

export function RulesSettings() {
  const toast = useToast();
  const { data, reload } = useAsync(
    () => api.get<{ rules: RuleRow[] }>("/settings/rules"),
    [],
  );
  const [form, setForm] = useState<
    (Omit<RuleRow, "id" | "enabled"> & { id?: string }) | null
  >(null);

  async function save() {
    if (!form) return;
    try {
      if (form.id) await api.patch(`/settings/rules/${form.id}`, form);
      else await api.post("/settings/rules", form);
      setForm(null);
      reload();
      toast("规则已保存，对之后收到的邮件生效", "success");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  return (
    <>
      <Group
        title="收件规则"
        desc="新邮件到达时按顺序检查，所有填写的条件都满足就执行动作。垃圾邮件不执行规则"
        action={
          <button
            className="btn btn-primary !h-7"
            onClick={() =>
              setForm({
                name: "",
                cond: { from: "", to: "", subject: "", body: "" },
                action: {
                  label: "",
                  archive: false,
                  trash: false,
                  read: false,
                  star: false,
                  stop: false,
                },
              })
            }
          >
            <Plus size={14} /> 新建规则
          </button>
        }
      >
        {!data ? (
          <div className="flex justify-center p-8">
            <Spinner />
          </div>
        ) : !data.rules.length ? (
          <Empty
            className="py-8"
            title="还没有规则"
            hint="例如：发件人包含 @github.com 的邮件加标签「GitHub」并移到归档"
          />
        ) : (
          data.rules.map((r, i) => (
            <Row
              key={r.id}
              first={i === 0}
              label={r.name}
              hint={describeRule(r)}
            >
              <div className="flex items-center gap-2">
                <Switch
                  on={r.enabled}
                  onChange={async (v) => {
                    await api
                      .patch(`/settings/rules/${r.id}`, { enabled: v })
                      .catch((e) => toast(e.message, "error"));
                    reload();
                  }}
                />
                <button
                  className="btn btn-ghost !h-7"
                  onClick={() =>
                    setForm({
                      id: r.id,
                      name: r.name,
                      cond: r.cond,
                      action: r.action,
                    })
                  }
                >
                  编辑
                </button>
                <button
                  className="icon-btn"
                  aria-label="删除"
                  onClick={async () => {
                    if (!confirm(`删除规则「${r.name}」？`)) return;
                    await api.del(`/settings/rules/${r.id}`);
                    reload();
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </Row>
          ))
        )}
      </Group>
      <AutoReplySettings />
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? "编辑规则" : "新建规则"}
        width={560}
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setForm(null)}>
              取消
            </button>
            <button className="btn btn-primary" onClick={save}>
              保存
            </button>
          </>
        }
      >
        {form && (
          <>
            <Field label="规则名称">
              <input
                className="input"
                value={form.name}
                placeholder="如 GitHub 通知"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <div className="t-footnote mb-2 font-medium text-fg-2">
              条件（至少填一项，不区分大小写）
            </div>
            <div className="grid gap-x-3 sm:grid-cols-2">
              {COND_FIELDS.map(([k, l, ph]) => (
                <Field key={k} label={l}>
                  <input
                    className="input"
                    value={form.cond[k]}
                    placeholder={ph}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        cond: { ...form.cond, [k]: e.target.value },
                      })
                    }
                  />
                </Field>
              ))}
            </div>
            <div className="t-footnote mb-2 font-medium text-fg-2">动作</div>
            <Field label="加标签">
              <input
                className="input"
                value={form.action.label}
                placeholder="留空表示不加"
                onChange={(e) =>
                  setForm({
                    ...form,
                    action: { ...form.action, label: e.target.value },
                  })
                }
              />
            </Field>
            <div className="grid gap-2 sm:grid-cols-2">
              {ACTION_FLAGS.map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 text-[13px]">
                  <Switch
                    on={form.action[k]}
                    onChange={(v) =>
                      setForm({ ...form, action: { ...form.action, [k]: v } })
                    }
                  />{" "}
                  {l}
                </label>
              ))}
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

function AutoReplySettings() {
  const toast = useToast();
  const { data, setData } = useAsync(
    () => api.get<{ autoReply: AutoReply }>("/settings/auto-reply"),
    [],
  );
  const ar = data?.autoReply;
  const set = (p: Partial<AutoReply>) =>
    ar && setData({ autoReply: { ...ar, ...p } });
  // datetime-local 用本地时间字符串
  const toLocal = (ts: number | null) =>
    ts
      ? new Date(ts - new Date().getTimezoneOffset() * 60_000)
          .toISOString()
          .slice(0, 16)
      : "";
  const fromLocal = (v: string) => (v ? new Date(v).getTime() : null);

  async function save() {
    if (!ar) return;
    try {
      await api.patch("/settings/auto-reply", ar);
      toast(
        ar.enabled ? "自动回复已开启" : "自动回复已保存（未开启）",
        "success",
      );
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  return (
    <Group
      title="自动回复"
      desc="不在时自动回复来信。同一发件人 4 天内只回复一次，不回复群发邮件、通知和其他自动回复"
      action={
        <button className="btn btn-primary !h-7" onClick={save} disabled={!ar}>
          保存
        </button>
      }
    >
      {!ar ? (
        <div className="flex justify-center p-8">
          <Spinner />
        </div>
      ) : (
        <>
          <Row first label="开启自动回复">
            <Switch on={ar.enabled} onChange={(v) => set({ enabled: v })} />
          </Row>
          <Row
            label="只回复通讯录中的联系人"
            hint="开启后，陌生发件人不会收到自动回复"
          >
            <Switch
              on={ar.contactsOnly}
              onChange={(v) => set({ contactsOnly: v })}
            />
          </Row>
          <div className="hairline-t p-4 pb-1">
            <div className="grid gap-x-3 sm:grid-cols-2">
              <Field label="开始时间（可选）">
                <input
                  type="datetime-local"
                  className="input"
                  value={toLocal(ar.start)}
                  onChange={(e) => set({ start: fromLocal(e.target.value) })}
                />
              </Field>
              <Field label="结束时间（可选）">
                <input
                  type="datetime-local"
                  className="input"
                  value={toLocal(ar.end)}
                  onChange={(e) => set({ end: fromLocal(e.target.value) })}
                />
              </Field>
            </div>
            <Field label="主题">
              <input
                className="input"
                value={ar.subject}
                placeholder="留空则为「自动回复：原主题」"
                onChange={(e) => set({ subject: e.target.value })}
              />
            </Field>
            <Field label="回复内容（纯文本）">
              <textarea
                className="input"
                rows={5}
                value={ar.body}
                placeholder="你好，我 12 月 20 日前休假，回来后尽快回复你。"
                onChange={(e) => set({ body: e.target.value })}
              />
            </Field>
          </div>
        </>
      )}
    </Group>
  );
}
