import {
  AtSign,
  Bot,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  Filter,
  Globe,
  Info,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  PenSquare,
  Plus,
  RefreshCw,
  ShieldBan,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Empty, Field, Modal, Segmented, Spinner, Switch, useAsync, useToast } from '../components/ui';
import { api, downloadFile } from '../lib/api';
import { formatTime } from '../lib/format';
import { navigate } from '../lib/router';
import { disableNotify, enableNotify, notifyEnabled, notifySupported } from '../lib/notify';
import { useApp } from '../lib/store';
import { useTheme } from '../lib/theme';
import { setWallpaper, uploadWallpaper, useWallpaper, WALLPAPERS } from '../lib/wallpaper';

const TABS = [
  { id: 'general', label: '通用', icon: <Palette size={15} /> },
  { id: 'ai', label: 'AI 助手', icon: <Bot size={15} /> },
  { id: 'signatures', label: '签名', icon: <PenSquare size={15} /> },
  { id: 'rules', label: '规则与自动回复', icon: <Filter size={15} /> },
  { id: 'junk', label: '垃圾邮件与安全', icon: <ShieldCheck size={15} /> },
  { id: 'domains', label: '域名', icon: <Globe size={15} />, admin: true },
  { id: 'mailboxes', label: '邮箱与别名', icon: <AtSign size={15} />, admin: true },
  { id: 'users', label: '用户', icon: <Users size={15} />, admin: true },
  { id: 'clients', label: '邮件客户端', icon: <Smartphone size={15} /> },
  { id: 'apikeys', label: 'API Key', icon: <KeyRound size={15} /> },
];

export default function Settings({ tab }: { tab: string }) {
  const { user } = useApp();
  const tabs = TABS.filter((t) => !t.admin || user?.role === 'admin');
  const current = tabs.find((t) => t.id === tab) ? tab : 'general';
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    navRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [current]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="glass hairline-b px-2 pb-0 pt-3.5 md:px-6">
        <h2 className="t-title mb-2.5 pl-10 md:pl-0">设置</h2>
        {/* 手机上标签横向滑动，当前标签自动滚到可见位置 */}
        <nav ref={navRef} className="no-scrollbar -mb-px flex gap-1 overflow-x-auto" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={current === t.id}
              className={`flex h-9 flex-none items-center gap-1.5 border-b-2 px-3 text-[13px] font-medium ${current === t.id ? 'border-accent text-accent' : 'border-transparent text-fg-2 hover:text-fg'}`}
              onClick={() => navigate(`settings/${t.id}`)}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <div className="scroll min-h-0 flex-1">
        <div className="mx-auto max-w-[880px] px-4 py-6 md:px-8">
          {current === 'general' && <General />}
          {current === 'ai' && <AISettings />}
          {current === 'signatures' && <Signatures />}
          {current === 'rules' && <RulesSettings />}
          {current === 'junk' && <JunkSettings />}
          {current === 'domains' && <Domains />}
          {current === 'mailboxes' && <Mailboxes />}
          {current === 'users' && <UsersAdmin />}
          {current === 'clients' && <MailClients />}
          {current === 'apikeys' && <ApiKeys />}
        </div>
      </div>
    </div>
  );
}

function Group({ title, desc, children, action }: { title: string; desc?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mb-7">
      <div className="mb-2.5 px-1">
        <div className="flex items-center justify-between gap-3">
          <h3 className="t-headline">{title}</h3>
          {action}
        </div>
        {desc && <p className="t-footnote mt-0.5 text-fg-2">{desc}</p>}
      </div>
      <div className="card rounded-2xl">{children}</div>
    </section>
  );
}

function Row({ label, hint, children, first }: { label: ReactNode; hint?: ReactNode; children?: ReactNode; first?: boolean }) {
  return (
    // 控件放不下时换到下一行（手机上的分段选择器、多个按钮），不把说明文字挤成窄条
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 ${first ? '' : 'hairline-t'}`}>
      <div className="min-w-[12rem] flex-1">
        <div className="text-[13.5px]">{label}</div>
        {hint && <div className="t-footnote mt-0.5 text-fg-2">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

// ======================= 背景壁纸 =======================
function WallpaperPicker() {
  const toast = useToast();
  const wp = useWallpaper();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dim, setDim] = useState(wp.dim);
  useEffect(() => setDim(wp.dim), [wp.dim]);

  async function pick(id: string) {
    try {
      await setWallpaper({ id });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }
  async function upload(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast('请选择图片文件', 'error');
    if (f.size > 8 * 1024 * 1024) return toast('图片不能超过 8MB', 'error');
    setUploading(true);
    try {
      await uploadWallpaper(f);
      toast('已设为背景壁纸', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const tile = (active: boolean) =>
    `group relative aspect-[16/10] overflow-hidden rounded-xl border-2 transition ${active ? 'border-accent shadow-[0_0_0_3px_var(--accent-soft)]' : 'border-transparent hover:border-line-strong'}`;

  return (
    <Group title="背景壁纸" desc="为邮件界面选择背景，侧边栏、列表和邮件卡片会以毛玻璃效果透出壁纸。选择会同步到你的所有设备">
      <div className="grid grid-cols-3 gap-3 p-4 sm:grid-cols-4 lg:grid-cols-6">
        <button className={tile(wp.id === 'none')} onClick={() => pick('none')} title="无壁纸">
          <div className="flex h-full w-full items-center justify-center bg-surface-2 text-[12px] text-fg-2">无</div>
        </button>
        {WALLPAPERS.map((w) => (
          <button key={w.id} className={tile(wp.id === w.id)} onClick={() => pick(w.id)} title={w.name}>
            <div className="h-full w-full" style={{ background: w.css }} />
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 to-transparent px-2 pb-1 pt-3 text-left text-[11px] font-medium text-white">{w.name}</span>
          </button>
        ))}
        <button className={tile(wp.id === 'custom')} onClick={() => fileRef.current?.click()} title="上传本地图片" disabled={uploading}>
          {wp.id === 'custom' && wp.customUrl ? (
            <div className="h-full w-full" style={{ background: `url("${wp.customUrl}") center / cover` }} />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-surface-2 text-[12px] text-fg-2">
              {uploading ? <Spinner size={16} /> : <Upload size={16} />}
              本地上传
            </div>
          )}
          {wp.id === 'custom' && (
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 to-transparent px-2 pb-1 pt-3 text-left text-[11px] font-medium text-white">
              {uploading ? '上传中…' : '自定义 · 点击更换'}
            </span>
          )}
        </button>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
      </div>
      {wp.id !== 'none' && (
        <Row label={`背景遮罩：${dim}%`} hint="壁纸颜色较艳或文字不够清晰时，调高遮罩（深色模式压暗，浅色模式提亮）">
          <input
            type="range"
            min={0}
            max={80}
            step={5}
            value={dim}
            onChange={(e) => setDim(Number(e.target.value))}
            onPointerUp={() => setWallpaper({ dim }).catch((e) => toast(e.message, 'error'))}
            onKeyUp={() => setWallpaper({ dim }).catch((e) => toast(e.message, 'error'))}
            className="w-40 accent-[var(--accent)]"
          />
        </Row>
      )}
    </Group>
  );
}

// ======================= 垃圾邮件与安全 =======================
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

function JunkSettings() {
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

function Status({ ok }: { ok: boolean }) {
  return ok ? <CheckCircle2 size={15} className="text-success" /> : <XCircle size={15} className="text-fg-3" />;
}

// ======================= 通用 =======================
function General() {
  const { user, mailboxes, refreshMe } = useApp();
  const { pref, setPref } = useTheme();
  const toast = useToast();
  const [name, setName] = useState(user?.name || '');
  const [defFrom, setDefFrom] = useState(user?.default_from || '');
  const [pw, setPw] = useState({ old: '', next: '', confirm: '' });
  const [darkAdapt, setDarkAdapt] = useState(() => localStorage.getItem('cm.darkAdapt') !== 'off');
  const [notify, setNotify] = useState(notifyEnabled);
  const [undoSend, setUndoSend] = useState(() => localStorage.getItem('cm.undoSend') ?? '10');
  const [composeMode, setComposeMode] = useState<'markdown' | 'plain'>(() => (localStorage.getItem('cm.composeMode') === 'plain' ? 'plain' : 'markdown'));

  async function saveProfile() {
    try {
      await api.patch('/auth/profile', { name, default_from: defFrom });
      await refreshMe();
      toast('已保存', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }
  async function changePw() {
    if (pw.next !== pw.confirm) return toast('两次输入的新密码不一致', 'error');
    try {
      await api.post('/auth/password', { oldPassword: pw.old, newPassword: pw.next });
      toast('密码已更新，请重新登录', 'success');
      setTimeout(() => window.location.reload(), 1200);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <>
      <Group title="外观" desc="遵循 Apple 设计规范的浅色 / 深色外观，可跟随系统自动切换">
        <Row first label="外观模式">
          <Segmented
            value={pref}
            onChange={setPref}
            options={[
              { value: 'light', label: <><Sun size={13} /> 浅色</> },
              { value: 'dark', label: <><Moon size={13} /> 深色</> },
              { value: 'system', label: <><Monitor size={13} /> 跟随系统</> },
            ]}
          />
        </Row>
        <Row label="深色模式下的 HTML 邮件" hint="默认智能适配深色阅读，可在阅读邮件时一键切换为原始配色">
          <Switch
            on={darkAdapt}
            onChange={(v) => {
              setDarkAdapt(v);
              localStorage.setItem('cm.darkAdapt', v ? 'on' : 'off');
              toast(v ? '已开启深色适配' : '已改为显示原始配色', 'success');
            }}
          />
        </Row>
        <Row label="默认正文模式" hint="Markdown：渲染为 HTML 发送；原样发送：纯文本，不做任何改动">
          <Segmented
            value={composeMode}
            onChange={(v) => {
              if (v === composeMode) return;
              setComposeMode(v);
              localStorage.setItem('cm.composeMode', v);
              toast('已更新默认正文模式', 'success');
            }}
            options={[
              { value: 'markdown', label: 'Markdown' },
              { value: 'plain', label: '原样发送' },
            ]}
          />
        </Row>
        <Row label="撤销发送" hint="点发送后等待几秒再真正发出，期间可以点「撤销」改回草稿">
          <Segmented
            value={undoSend}
            onChange={(v) => {
              setUndoSend(v);
              localStorage.setItem('cm.undoSend', v);
            }}
            options={[
              { value: '0', label: '关闭' },
              { value: '5', label: '5 秒' },
              { value: '10', label: '10 秒' },
              { value: '20', label: '20 秒' },
            ]}
          />
        </Row>
        {notifySupported() && (
          <Row label="新邮件通知" hint="页面在后台或已添加到主屏幕并打开时，收件箱有新邮件会弹出系统通知（iPhone 需先「添加到主屏幕」）">
            <Switch
              on={notify}
              onChange={async (v) => {
                if (!v) return disableNotify(), setNotify(false);
                if (await enableNotify()) return setNotify(true), toast('已开启新邮件通知', 'success');
                toast('浏览器未允许通知，请在浏览器的网站设置里允许', 'error');
              }}
            />
          </Row>
        )}
      </Group>

      <WallpaperPicker />

      <Group title="个人资料" action={<button className="btn btn-primary !h-7" onClick={saveProfile}>保存</button>}>
        <div className="p-4 pb-1">
          <Field label="登录邮箱">
            <input className="input" value={user?.email || ''} disabled />
          </Field>
          <Field label="显示名称">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="默认发件地址">
            <select className="input" value={defFrom} onChange={(e) => setDefFrom(e.target.value)}>
              {mailboxes.map((m) => (
                <option key={m.id} value={m.address}>
                  {m.address}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Group>

      <Group title="修改密码" desc="修改后所有已登录设备需要重新登录">
        <div className="grid gap-x-3 p-4 pb-1 sm:grid-cols-3">
          <Field label="当前密码">
            <input className="input" type="password" autoComplete="current-password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} />
          </Field>
          <Field label="新密码（至少 8 位）">
            <input className="input" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          </Field>
          <Field label="确认新密码">
            <input className="input" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
          </Field>
        </div>
        <div className="flex justify-end px-4 pb-4">
          <button className="btn btn-primary" onClick={changePw} disabled={!pw.old || pw.next.length < 8}>
            更新密码
          </button>
        </div>
      </Group>
    </>
  );
}

// ======================= AI 助手 =======================
interface AIConfigRow {
  id: string;
  name: string;
  provider: string;
  base_url: string;
  api_key_hint: string;
  model: string;
  system_prompt: string;
  temperature: number;
  is_enabled: boolean;
  is_default: boolean;
  scope: 'personal' | 'global';
}
interface ProviderInfo {
  id: string;
  baseUrl: string;
  model: string;
  label: string;
}

const AI_EMPTY = { name: '', provider: 'openai', base_url: '', api_key: '', model: '', system_prompt: '', temperature: 0.4, is_enabled: true, is_default: true, scope: 'personal' as 'personal' | 'global' };

function AISettings() {
  const { user } = useApp();
  const toast = useToast();
  const { data, loading, reload } = useAsync(
    () => api.get<{ configs: AIConfigRow[]; providers: ProviderInfo[]; envDefault: { provider: string; baseUrl: string; model: string; keyHint: string } | null }>('/settings/ai-configs'),
    [],
  );
  const [form, setForm] = useState<(typeof AI_EMPTY & { id?: string }) | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [models, setModels] = useState<{ recommended: string[]; all: string[]; error?: string; loading?: boolean } | null>(null);
  const fetchSeq = useRef(0);

  const providers = data?.providers || [];

  /** 从服务商实时拉取模型列表（编辑已保存渠道时可不填 Key，使用已保存的 Key） */
  async function fetchModels(f: NonNullable<typeof form>, autoPick: boolean) {
    if (!f.id && !f.api_key) return setModels(null);
    if (f.provider === 'openai_compatible' && !f.base_url) return setModels(null);
    const seq = ++fetchSeq.current;
    setModels((m) => ({ recommended: m?.recommended || [], all: m?.all || [], loading: true }));
    try {
      const body: Record<string, unknown> = { provider: f.provider, base_url: f.base_url, api_key: f.api_key, name: f.name };
      if (f.id) body.id = f.id;
      const r = await api.post<{ recommended: string[]; all: string[] }>('/settings/ai-configs/models', body);
      if (seq !== fetchSeq.current) return;
      setModels(r);
      // 手动指定的模型已不在可用列表里时，改回「自动」
      if (autoPick) setForm((cur) => (cur && cur.model && r.all.length && !r.all.includes(cur.model) ? { ...cur, model: '' } : cur));
    } catch (e) {
      if (seq === fetchSeq.current) setModels({ recommended: [], all: [], error: (e as Error).message });
    }
  }

  // 打开表单、切换服务商、填写 Key / Base URL 后自动获取
  useEffect(() => {
    if (!form) {
      setModels(null);
      return;
    }
    const t = setTimeout(() => fetchModels(form, true), form.api_key ? 700 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form?.id, form?.provider, form?.base_url, form?.api_key, !!form]);
  const def = (p: string) => providers.find((x) => x.id === p);

  async function test(body: Record<string, unknown>, key: string) {
    setTesting(key);
    try {
      const r = await api.post<{ reply: string; latencyMs: number; model: string; configuredModel: string; fellBack: boolean }>('/settings/ai-configs/test', body);
      toast(
        r.fellBack
          ? `连接成功 · ${r.configuredModel} 已不可用，已自动改用最新的 ${r.model} · ${r.latencyMs}ms`
          : `连接成功 · ${r.configuredModel ? '' : '自动选择 '}${r.model} · ${r.latencyMs}ms`,
        'success',
      );
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setTesting(null);
    }
  }

  async function save() {
    if (!form) return;
    const body: Record<string, unknown> = { ...form };
    if (form.id && !form.api_key) delete body.api_key;
    try {
      if (form.id) await api.patch(`/settings/ai-configs/${form.id}`, body);
      else await api.post('/settings/ai-configs', body);
      toast('AI 渠道已保存', 'success');
      setForm(null);
      reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <>
      <Group
        title="AI 渠道"
        desc="支持 OpenAI、Claude (Anthropic)、Gemini、DeepSeek 以及任意 OpenAI Chat Completions 兼容接口。API Key 使用 AES-GCM 加密存储。"
        action={
          <button className="btn btn-primary !h-7" onClick={() => setForm({ ...AI_EMPTY, name: def('openai')?.label || '', base_url: def('openai')?.baseUrl || '', model: '' })}>
            <Plus size={14} /> 添加渠道
          </button>
        }
      >
        {loading ? (
          <div className="flex justify-center p-8">
            <Spinner />
          </div>
        ) : (
          <>
            {data?.envDefault && (
              <Row first label={<span className="flex items-center gap-2">环境变量默认渠道 <span className="badge">AI_PROVIDER</span></span>} hint={`${data.envDefault.provider} · ${data.envDefault.model || '自动选择模型'} · ${data.envDefault.baseUrl} · Key ${data.envDefault.keyHint}`}>
                <button className="btn btn-secondary !h-7" onClick={() => test({ env: true }, 'env')} disabled={testing === 'env'}>
                  {testing === 'env' ? <Spinner size={13} /> : <Zap size={13} />} 测试
                </button>
              </Row>
            )}
            {!data?.configs.length && !data?.envDefault && <Empty icon={<Bot size={36} strokeWidth={1.2} />} title="尚未配置 AI 渠道" hint="添加一个渠道，或在部署时设置 AI_API_KEY 等环境变量" />}
            {data?.configs.map((c, i) => (
              <Row
                key={c.id}
                first={i === 0 && !data.envDefault}
                label={
                  <span className="flex flex-wrap items-center gap-2">
                    {c.name}
                    {c.is_default && <span className="badge badge-accent">默认</span>}
                    {c.scope === 'global' && <span className="badge">全局</span>}
                    {!c.is_enabled && <span className="badge">已停用</span>}
                  </span>
                }
                hint={`${def(c.provider)?.label || c.provider} · ${c.model || '自动选择模型'} · ${c.base_url} · Key ${c.api_key_hint || '未设置'}`}
              >
                <div className="flex gap-1">
                  <button className="btn btn-secondary !h-7" onClick={() => test({ id: c.id }, c.id)} disabled={testing === c.id}>
                    {testing === c.id ? <Spinner size={13} /> : <Zap size={13} />} 测试
                  </button>
                  {(c.scope === 'personal' || user?.role === 'admin') && (
                    <>
                      <button className="btn btn-ghost !h-7" onClick={() => setForm({ ...AI_EMPTY, ...c, api_key: '' })}>
                        编辑
                      </button>
                      <button
                        className="icon-btn"
                        aria-label="删除"
                        onClick={async () => {
                          if (!confirm(`删除 AI 渠道「${c.name}」？`)) return;
                          await api.del(`/settings/ai-configs/${c.id}`);
                          reload();
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </div>
              </Row>
            ))}
          </>
        )}
      </Group>

      <Group title="AI 能力" desc="配置渠道后，以下功能会自动可用">
        <Row first label="线程摘要与行动项" hint="阅读邮件时点击「AI 摘要」，生成摘要、To-Do、分类、重要度与垃圾邮件判断" />
        <Row label="智能回复草稿" hint="在快捷回复中选择语气（简洁 / 专业 / 友好 / 正式），一键起草并可填入写信台" />
        <Row label="润色 / 扩写 / 纠错 / 翻译" hint="写信台工具栏「AI」菜单，支持撤销" />
        <Row label="收件箱智能整理" hint="列表顶部 ✨ 按钮批量生成摘要与分类；设置 AI_AUTO_CLASSIFY=true 可在收信时自动处理" />
      </Group>

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? '编辑 AI 渠道' : '添加 AI 渠道'}
        width={560}
        footer={
          <>
            <button
              className="btn btn-secondary mr-auto"
              onClick={() => form && test(form.id && !form.api_key ? { id: form.id } : { ...form }, 'form')}
              disabled={testing === 'form'}
            >
              {testing === 'form' ? <Spinner size={13} /> : <Zap size={13} />} 测试连接
            </button>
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
            <Field label="服务商">
              <select
                className="input"
                value={form.provider}
                onChange={(e) => {
                  const d = def(e.target.value);
                  setForm({ ...form, provider: e.target.value, name: d?.label || form.name, base_url: d?.baseUrl || '', model: '' });
                }}
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-x-3 sm:grid-cols-2">
              <Field label="名称">
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label="模型">
                <input
                  className="input"
                  list="ai-model-options"
                  value={form.model}
                  placeholder="自动（始终使用最新可用模型）"
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                />
                <datalist id="ai-model-options">
                  {models?.all.map((m) => <option key={m} value={m} />)}
                </datalist>
              </Field>
            </div>
            <div className="-mt-1 mb-3 rounded-[10px] bg-[var(--surface-2)] px-3 py-2.5 text-[12px]">
              <div className="mb-1.5 flex items-center gap-2 text-[var(--fg-2)]">
                <span>默认「自动」：调用时实时获取并使用最新可用模型，模型下线会自动切换。也可以固定一个：</span>
                <button className="icon-btn !h-6 !w-6 ml-auto" aria-label="重新获取模型" onClick={() => fetchModels(form, false)} disabled={models?.loading}>
                  {models?.loading ? <Spinner size={12} /> : <RefreshCw size={12} />}
                </button>
              </div>
              {!models && <div className="text-[var(--fg-3)]">{form.id ? '正在读取…' : '填写 API Key 后自动获取'}</div>}
              {models?.error && <div className="text-[var(--danger)]">{models.error}</div>}
              {models && !models.error && !models.loading && !models.recommended.length && <div className="text-[var(--fg-3)]">没有获取到可用的对话模型，请手动填写</div>}
              {!!models?.recommended.length && (
                <div className="flex flex-wrap gap-1.5">
                  <button className={`badge cursor-pointer !px-2.5 !py-1 ${!form.model ? 'badge-accent' : ''}`} onClick={() => setForm({ ...form, model: '' })}>
                    自动（推荐）
                  </button>
                  {models.recommended.map((m) => (
                    <button
                      key={m}
                      className={`badge cursor-pointer !px-2.5 !py-1 font-mono ${form.model === m ? 'badge-accent' : ''}`}
                      onClick={() => setForm({ ...form, model: m })}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
              {!!models?.all.length && form.model && !models.all.includes(form.model) && (
                <div className="mt-1.5 text-[var(--amber)]">「{form.model}」不在该渠道的可用列表中，调用时会自动换成最新可用模型</div>
              )}
              {!!models?.all.length && <div className="mt-1.5 text-[var(--fg-3)]">共 {models.all.length} 个可用模型，模型输入框可下拉选择全部</div>}
            </div>
            <Field label="Base URL" hint={form.provider === 'openai_compatible' ? '填写兼容接口地址，例如 https://api.example.com/v1（会请求 /chat/completions）' : '留空使用官方默认地址'}>
              <input className="input" value={form.base_url} placeholder={def(form.provider)?.baseUrl} onChange={(e) => setForm({ ...form, base_url: e.target.value })} />
            </Field>
            <Field label="API Key" hint={form.id ? '留空表示保持原 Key 不变' : '加密存储，界面仅显示脱敏后的值'}>
              <input className="input font-mono" type="password" autoComplete="off" value={form.api_key} onChange={(e) => setForm({ ...form, api_key: e.target.value })} />
            </Field>
            <Field label="系统提示词（可选）" hint="会附加在每次 AI 请求之前，例如署名、公司背景、写作偏好">
              <textarea className="input" rows={3} value={form.system_prompt} onChange={(e) => setForm({ ...form, system_prompt: e.target.value })} />
            </Field>
            <Field label={`温度：${form.temperature.toFixed(1)}`}>
              <input type="range" min={0} max={1.5} step={0.1} value={form.temperature} onChange={(e) => setForm({ ...form, temperature: parseFloat(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </Field>
            <div className="flex flex-wrap gap-5">
              <label className="flex items-center gap-2 text-[13px]">
                <Switch on={form.is_enabled} onChange={(v) => setForm({ ...form, is_enabled: v })} /> 启用
              </label>
              <label className="flex items-center gap-2 text-[13px]">
                <Switch on={form.is_default} onChange={(v) => setForm({ ...form, is_default: v })} /> 设为默认
              </label>
              {user?.role === 'admin' && (
                <label className="flex items-center gap-2 text-[13px]">
                  <Switch on={form.scope === 'global'} onChange={(v) => setForm({ ...form, scope: v ? 'global' : 'personal' })} /> 全局渠道（所有成员可用）
                </label>
              )}
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

// ======================= 签名 =======================
interface SignatureRow {
  id: string;
  name: string;
  html: string;
  mailbox_id: string | null;
  is_default: number;
}

function Signatures() {
  const { mailboxes } = useApp();
  const toast = useToast();
  const { data, reload } = useAsync(() => api.get<{ signatures: SignatureRow[] }>('/settings/signatures'), []);
  const [form, setForm] = useState<{ id?: string; name: string; html: string; mailbox_id: string; is_default: boolean } | null>(null);

  async function save() {
    if (!form) return;
    try {
      if (form.id) await api.patch(`/settings/signatures/${form.id}`, form);
      else await api.post('/settings/signatures', form);
      setForm(null);
      reload();
      toast('签名已保存', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <>
      <Group
        title="我的签名"
        desc="签名可在写信台一键插入：Markdown 模式插入 HTML 片段，原样模式插入其纯文本"
        action={
          <button className="btn btn-primary !h-7" onClick={() => setForm({ name: '默认签名', html: '<p>此致<br><strong>Cloud-Mail</strong></p>', mailbox_id: '', is_default: true })}>
            <Plus size={14} /> 新建签名
          </button>
        }
      >
        {!data ? (
          <div className="flex justify-center p-8">
            <Spinner />
          </div>
        ) : !data.signatures.length ? (
          <Empty title="还没有签名" />
        ) : (
          data.signatures.map((s, i) => (
            <Row key={s.id} first={i === 0} label={<span className="flex items-center gap-2">{s.name}{!!s.is_default && <span className="badge badge-accent">默认</span>}</span>} hint={mailboxes.find((m) => m.id === s.mailbox_id)?.address || '适用于所有发件地址'}>
              <button className="btn btn-ghost !h-7" onClick={() => setForm({ id: s.id, name: s.name, html: s.html, mailbox_id: s.mailbox_id || '', is_default: !!s.is_default })}>
                编辑
              </button>
              <button
                className="icon-btn"
                aria-label="删除"
                onClick={async () => {
                  if (!confirm(`删除签名「${s.name}」？`)) return;
                  await api.del(`/settings/signatures/${s.id}`);
                  reload();
                }}
              >
                <Trash2 size={14} />
              </button>
            </Row>
          ))
        )}
      </Group>
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? '编辑签名' : '新建签名'}
        width={640}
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
            <div className="grid gap-x-3 sm:grid-cols-2">
              <Field label="名称">
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label="关联发件地址">
                <select className="input" value={form.mailbox_id} onChange={(e) => setForm({ ...form, mailbox_id: e.target.value })}>
                  <option value="">所有地址</option>
                  {mailboxes.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.address}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="签名 HTML">
              <textarea className="input font-mono !text-[12.5px]" rows={6} value={form.html} onChange={(e) => setForm({ ...form, html: e.target.value })} />
            </Field>
            <div className="t-footnote mb-1.5 font-medium text-fg-2">预览</div>
            <iframe title="签名预览" sandbox="" className="mb-3 h-28 w-full rounded-xl border border-line bg-white" srcDoc={`<body style="font-family:-apple-system,sans-serif;font-size:14px;color:#1d1d1f;margin:12px">${form.html}</body>`} />
            <label className="flex items-center gap-2 text-[13px]">
              <Switch on={form.is_default} onChange={(v) => setForm({ ...form, is_default: v })} /> 设为默认签名
            </label>
          </>
        )}
      </Modal>
    </>
  );
}

// ======================= 收件规则与自动回复 =======================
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

function RulesSettings() {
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

// ======================= 域名（管理员） =======================
interface DomainRow {
  id: string;
  name: string;
  is_active: number;
  dns_mx_ok: number;
  dns_spf_ok: number;
  dns_dkim_ok: number;
  dns_dmarc_ok: number;
  dns_checked_at: number | null;
  signature_html: string;
  catch_all_mailbox_id: string | null;
  mailbox_count: number;
}

function Domains() {
  const toast = useToast();
  const { data, reload } = useAsync(() => api.get<{ domains: DomainRow[] }>('/settings/domains'), []);
  const boxes = useAsync(() => api.get<{ mailboxes: { id: string; address: string; alias_of: string | null }[] }>('/settings/mailboxes'), []);
  const [checking, setChecking] = useState<string | null>(null);
  const [editing, setEditing] = useState<DomainRow | null>(null);

  async function check(d: DomainRow) {
    setChecking(d.id);
    try {
      await api.post(`/settings/domains/${d.id}/check`);
      reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setChecking(null);
    }
  }

  return (
    <>
      <Group
        title="邮件域名"
        desc="每个域名需要在 Cloudflare 中开启 Email Routing（收信）并在 Resend 中验证（发信）。详见 DEPLOY.md。"
        action={
          <button
            className="btn btn-primary !h-7"
            onClick={async () => {
              const name = prompt('输入要添加的域名，例如 example.com');
              if (!name) return;
              try {
                await api.post('/settings/domains', { name });
                reload();
              } catch (e) {
                toast((e as Error).message, 'error');
              }
            }}
          >
            <Plus size={14} /> 添加域名
          </button>
        }
      >
        {!data ? (
          <div className="flex justify-center p-8">
            <Spinner />
          </div>
        ) : (
          data.domains.map((d, i) => (
            <div key={d.id} className={`px-4 py-3 ${i ? 'hairline-t' : ''}`}>
              <div className="flex flex-wrap items-center gap-3">
                <Globe size={16} className="text-accent" />
                <span className="t-headline flex-1">{d.name}</span>
                <span className="t-caption text-fg-3">{d.mailbox_count} 个邮箱</span>
                <button className="btn btn-secondary !h-7" onClick={() => check(d)} disabled={checking === d.id}>
                  {checking === d.id ? <Spinner size={13} /> : <RefreshCw size={13} />} 检测 DNS
                </button>
                <button className="btn btn-ghost !h-7" onClick={() => setEditing(d)}>
                  设置
                </button>
                <button
                  className="icon-btn"
                  aria-label="删除域名"
                  onClick={async () => {
                    if (!confirm(`删除域名 ${d.name}？`)) return;
                    await api.del(`/settings/domains/${d.id}`).catch((e) => toast(e.message, 'error'));
                    reload();
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <div className="t-footnote mt-2 flex flex-wrap gap-x-5 gap-y-1 pl-7 text-fg-2">
                <span className="flex items-center gap-1.5"><Status ok={!!d.dns_mx_ok} /> MX（Email Routing）</span>
                <span className="flex items-center gap-1.5"><Status ok={!!d.dns_spf_ok} /> SPF</span>
                <span className="flex items-center gap-1.5"><Status ok={!!d.dns_dkim_ok} /> DKIM</span>
                <span className="flex items-center gap-1.5"><Status ok={!!d.dns_dmarc_ok} /> DMARC</span>
                <span className="text-fg-3">{d.dns_checked_at ? `检测于 ${formatTime(d.dns_checked_at)}` : '尚未检测'}</span>
              </div>
            </div>
          ))
        )}
      </Group>

      <Group title="DNS 记录参考" desc="收信由 Cloudflare Email Routing 自动添加；发信以 Resend 控制台显示的值为准">
        <div className="t-footnote overflow-x-auto p-4 font-mono leading-[1.8] text-fg-2">
          <div>MX    @                  route1/2/3.mx.cloudflare.net（Email Routing 自动添加）</div>
          <div>TXT   @                  v=spf1 include:_spf.mx.cloudflare.net ~all</div>
          <div>MX    send               feedback-smtp.&lt;region&gt;.amazonses.com（Resend 提供）</div>
          <div>TXT   send               v=spf1 include:amazonses.com ~all（Resend 提供）</div>
          <div>TXT   resend._domainkey  p=MIGfMA0...（Resend 提供的 DKIM 公钥）</div>
          <div>TXT   _dmarc             v=DMARC1; p=quarantine; rua=mailto:admin@你的域名; adkim=r; aspf=r</div>
        </div>
      </Group>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={`域名设置 · ${editing?.name}`}
        width={600}
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setEditing(null)}>
              取消
            </button>
            <button
              className="btn btn-primary"
              onClick={async () => {
                if (!editing) return;
                await api
                  .patch(`/settings/domains/${editing.id}`, { is_active: !!editing.is_active, signature_html: editing.signature_html, catch_all_mailbox_id: editing.catch_all_mailbox_id })
                  .catch((e) => toast(e.message, 'error'));
                setEditing(null);
                reload();
              }}
            >
              保存
            </button>
          </>
        }
      >
        {editing && (
          <>
            <Row first label="启用收信" hint="停用后，该域名的未知地址来信将不再投递">
              <Switch on={!!editing.is_active} onChange={(v) => setEditing({ ...editing, is_active: v ? 1 : 0 })} />
            </Row>
            <div className="mt-3">
              <Field label="Catch-all 投递邮箱" hint="发往该域名下不存在地址的邮件将投递到这里">
                <select className="input" value={editing.catch_all_mailbox_id || ''} onChange={(e) => setEditing({ ...editing, catch_all_mailbox_id: e.target.value || null })}>
                  <option value="">不设置（按 UNKNOWN_RECIPIENT_POLICY 处理）</option>
                  {boxes.data?.mailboxes
                    .filter((m) => !m.alias_of)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.address}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="域名默认签名（HTML）" hint="所有成员都可在写信台插入该签名">
                <textarea className="input font-mono !text-[12.5px]" rows={5} value={editing.signature_html} onChange={(e) => setEditing({ ...editing, signature_html: e.target.value })} />
              </Field>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

// ======================= 邮箱与别名（管理员） =======================
interface MailboxAdminRow {
  id: string;
  address: string;
  display_name: string;
  user_id: string | null;
  owner_email: string | null;
  is_shared: number;
  alias_of: string | null;
  alias_target: string | null;
}

function Mailboxes() {
  const toast = useToast();
  const { refreshMe } = useApp();
  const { data, reload } = useAsync(() => api.get<{ mailboxes: MailboxAdminRow[] }>('/settings/mailboxes'), []);
  const users = useAsync(() => api.get<{ users: { id: string; email: string; name: string }[] }>('/settings/users'), []);
  const [form, setForm] = useState<{ id?: string; address: string; display_name: string; user_id: string; is_shared: boolean; alias_of: string } | null>(null);

  async function save() {
    if (!form) return;
    try {
      if (form.id) await api.patch(`/settings/mailboxes/${form.id}`, { display_name: form.display_name, user_id: form.user_id || null, is_shared: form.is_shared });
      else await api.post('/settings/mailboxes', { ...form, user_id: form.user_id || null, alias_of: form.alias_of || null });
      setForm(null);
      reload();
      refreshMe();
      toast('已保存', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  const real = data?.mailboxes.filter((m) => !m.alias_of) || [];

  return (
    <>
      <Group
        title="邮箱与别名"
        desc="邮箱可分配给指定用户或设为团队共享；别名的来信会投递到目标邮箱，也可作为发件地址"
        action={
          <button className="btn btn-primary !h-7" onClick={() => setForm({ address: '', display_name: '', user_id: '', is_shared: false, alias_of: '' })}>
            <Plus size={14} /> 新建
          </button>
        }
      >
        {!data ? (
          <div className="flex justify-center p-8">
            <Spinner />
          </div>
        ) : (
          data.mailboxes.map((m, i) => (
            <Row
              key={m.id}
              first={i === 0}
              label={
                <span className="flex flex-wrap items-center gap-2">
                  {m.address}
                  {m.alias_of && <span className="badge">别名 → {m.alias_target}</span>}
                  {!!m.is_shared && <span className="badge badge-accent">团队共享</span>}
                </span>
              }
              hint={`${m.display_name || '未设置显示名'} · ${m.owner_email ? `归属 ${m.owner_email}` : '未分配用户'}`}
            >
              {!m.alias_of && (
                <button className="btn btn-ghost !h-7" onClick={() => setForm({ id: m.id, address: m.address, display_name: m.display_name, user_id: m.user_id || '', is_shared: !!m.is_shared, alias_of: '' })}>
                  编辑
                </button>
              )}
              <button
                className="icon-btn"
                aria-label="删除"
                onClick={async () => {
                  if (!confirm(`删除 ${m.address}？${m.alias_of ? '' : '该邮箱下的所有邮件与附件也会被永久删除！'}`)) return;
                  await api.del(`/settings/mailboxes/${m.id}`).catch((e) => toast(e.message, 'error'));
                  reload();
                  refreshMe();
                }}
              >
                <Trash2 size={14} />
              </button>
            </Row>
          ))
        )}
      </Group>
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? '编辑邮箱' : '新建邮箱 / 别名'}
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
            <Field label="邮箱地址">
              <input className="input" value={form.address} disabled={!!form.id} placeholder="support@msfts.org" onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </Field>
            {!form.id && (
              <Field label="类型" hint="别名不单独存储邮件，来信进入目标邮箱">
                <select className="input" value={form.alias_of} onChange={(e) => setForm({ ...form, alias_of: e.target.value })}>
                  <option value="">独立邮箱</option>
                  {real.map((m) => (
                    <option key={m.id} value={m.id}>
                      别名 → {m.address}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {!form.alias_of && (
              <>
                <Field label="发件显示名">
                  <input className="input" value={form.display_name} placeholder="Cloud-Mail" onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
                </Field>
                <Field label="分配给用户">
                  <select className="input" value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value })}>
                    <option value="">不分配</option>
                    {users.data?.users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} · {u.email}
                      </option>
                    ))}
                  </select>
                </Field>
                <label className="flex items-center gap-2 text-[13px]">
                  <Switch on={form.is_shared} onChange={(v) => setForm({ ...form, is_shared: v })} /> 团队共享（所有成员可收发）
                </label>
              </>
            )}
          </>
        )}
      </Modal>
    </>
  );
}

// ======================= 用户（管理员） =======================
interface UserRow {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  is_active: number;
  last_login_at: number | null;
}

function RegistrationSettings() {
  const toast = useToast();
  const { data, reload } = useAsync(
    () =>
      Promise.all([
        api.get<{ enabled: boolean; domains: string[] }>('/settings/registration'),
        api.get<{ domains: { name: string }[] }>('/settings/domains'),
      ]),
    [],
  );
  if (!data) return null;
  const [cfg, { domains }] = data;
  const all = domains.map((d) => d.name.toLowerCase());
  const allowed = cfg.domains.length ? cfg.domains : all;

  async function save(next: { enabled: boolean; domains: string[] }, msg: string) {
    try {
      // 全部勾选时存空数组，之后新增的域名自动可注册
      const list = next.domains.length === all.length ? [] : next.domains;
      await api.patch('/settings/registration', { ...next, domains: list });
      toast(msg, 'success');
      reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <Group title="公开注册" desc="开启后，登录页会出现「注册」入口，访客可以自己创建成员账号和同名邮箱">
      <Row first label="允许公开注册" hint={cfg.enabled ? '已开启：任何人都能在登录页注册' : '已关闭：只有管理员能创建账号'}>
        <Switch on={cfg.enabled} label="允许公开注册" onChange={(v) => save({ enabled: v, domains: allowed }, v ? '已开启公开注册' : '已关闭公开注册')} />
      </Row>
      {cfg.enabled && (
        <>
          <Row label="可注册的域名" hint="至少保留一个；只能注册未被占用的地址，admin、postmaster 等系统地址不能注册">
            <div className="flex flex-wrap justify-end gap-1.5">
              {all.map((d) => {
                const on = allowed.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    className={`badge !h-7 !px-2.5 !text-[12.5px] transition-colors ${on ? 'badge-accent' : 'opacity-60 hover:opacity-100'}`}
                    onClick={() => {
                      const next = on ? allowed.filter((x) => x !== d) : [...allowed, d];
                      if (!next.length) return toast('至少保留一个域名', 'error');
                      save({ enabled: true, domains: next }, '已更新');
                    }}
                  >
                    @{d}
                  </button>
                );
              })}
            </div>
          </Row>
          <div className="hairline-t flex gap-2.5 px-4 py-3 text-[12.5px] leading-5 text-fg-2">
            <Info size={14} className="mt-0.5 shrink-0 text-fg-3" />
            <div>新注册的地址要能收信，Cloudflare Email Routing 里需要把这些地址（或该域名的 catch-all）路由到 Cloud-Mail Worker。</div>
          </div>
        </>
      )}
    </Group>
  );
}

/** 收信出错时原文存在 R2 failed/ 下，这里列出来供管理员重新导入；没有失败记录时不显示 */
function FailedMail() {
  const toast = useToast();
  const { data, reload } = useAsync(() => api.get<{ items: { key: string; size: number; uploaded: string; to: string; from: string; error: string }[] }>('/settings/failed-mail'), []);
  if (!data?.items.length) return null;

  async function act(fn: () => Promise<unknown>, msg: string) {
    try {
      await fn();
      toast(msg, 'success');
      reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <Group title="收信失败的邮件" desc="处理来信时出错，原文已经保存，没有丢失。修复问题后可以重新导入">
      {data.items.map((it, i) => (
        <Row key={it.key} first={i === 0} label={`${it.from || '未知发件人'} → ${it.to || '未知收件人'}`} hint={`${formatTime(Date.parse(it.uploaded))} · ${it.error || '未知错误'}`}>
          <div className="flex flex-none gap-1.5">
            <button className="btn btn-secondary !h-7" onClick={() => act(() => api.post('/settings/failed-mail/retry', { key: it.key }), '已重新导入')}>
              重新导入
            </button>
            <button className="btn btn-ghost !h-7" onClick={() => act(() => downloadFile(`/settings/failed-mail/raw?key=${encodeURIComponent(it.key)}`, 'failed.eml'), '已下载')}>
              下载
            </button>
            <button
              className="btn btn-ghost !h-7 !text-danger"
              onClick={() => confirm('删除这封邮件的原文？删除后无法恢复') && act(() => api.del(`/settings/failed-mail?key=${encodeURIComponent(it.key)}`), '已删除')}
            >
              删除
            </button>
          </div>
        </Row>
      ))}
    </Group>
  );
}

function UsersAdmin() {
  const toast = useToast();
  const { user: me, refreshMe } = useApp();
  const { data, reload } = useAsync(() => api.get<{ users: UserRow[] }>('/settings/users'), []);
  const [form, setForm] = useState<{ email: string; password: string; name: string; role: 'admin' | 'member'; createMailbox: boolean } | null>(null);

  async function patch(id: string, body: Record<string, unknown>, msg: string) {
    try {
      await api.patch(`/settings/users/${id}`, body);
      toast(msg, 'success');
      reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <>
      <FailedMail />
      <RegistrationSettings />
      <Group
        title="用户管理"
        desc="管理员可以在这里直接创建账号，不受公开注册开关影响"
        action={
          <button className="btn btn-primary !h-7" onClick={() => setForm({ email: '', password: '', name: '', role: 'member', createMailbox: true })}>
            <Plus size={14} /> 新建用户
          </button>
        }
      >
        {!data ? (
          <div className="flex justify-center p-8">
            <Spinner />
          </div>
        ) : (
          data.users.map((u, i) => (
            <Row
              key={u.id}
              first={i === 0}
              label={
                <span className="flex flex-wrap items-center gap-2">
                  {u.name || u.email}
                  <span className={`badge ${u.role === 'admin' ? 'badge-accent' : ''}`}>{u.role === 'admin' ? '管理员' : '成员'}</span>
                  {!u.is_active && <span className="badge !text-danger">已停用</span>}
                  {u.id === me?.id && <span className="badge">我</span>}
                </span>
              }
              hint={`${u.email} · ${u.last_login_at ? `最近登录 ${formatTime(u.last_login_at)}` : '从未登录'}`}
            >
              {u.id !== me?.id && (
                <div className="flex items-center gap-1">
                  <button className="btn btn-ghost !h-7" onClick={() => patch(u.id, { role: u.role === 'admin' ? 'member' : 'admin' }, '角色已更新')}>
                    {u.role === 'admin' ? '设为成员' : '设为管理员'}
                  </button>
                  <button
                    className="btn btn-ghost !h-7"
                    onClick={() => {
                      const p = prompt(`为 ${u.email} 设置新密码（至少 8 位）`);
                      if (p) patch(u.id, { password: p }, '密码已重置');
                    }}
                  >
                    重置密码
                  </button>
                  <Switch on={!!u.is_active} label="启用账号" onChange={(v) => patch(u.id, { is_active: v }, v ? '已启用' : '已停用')} />
                  <button
                    className="icon-btn"
                    aria-label="删除用户"
                    onClick={async () => {
                      if (!confirm(`删除用户 ${u.email}？其邮箱会保留但不再归属任何人`)) return;
                      await api.del(`/settings/users/${u.id}`).catch((e) => toast(e.message, 'error'));
                      reload();
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              )}
            </Row>
          ))
        )}
      </Group>
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title="新建用户"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setForm(null)}>
              取消
            </button>
            <button
              className="btn btn-primary"
              onClick={async () => {
                if (!form) return;
                try {
                  await api.post('/settings/users', form);
                  toast('用户已创建', 'success');
                  setForm(null);
                  reload();
                  refreshMe();
                } catch (e) {
                  toast((e as Error).message, 'error');
                }
              }}
            >
              创建
            </button>
          </>
        }
      >
        {form && (
          <>
            <Field label="登录邮箱">
              <input className="input" type="email" placeholder="name@msfts.org" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="初始密码" hint="至少 8 位，请告知用户登录后修改">
              <input className="input" type="text" autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
            <Field label="姓名">
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="角色">
              <Segmented
                value={form.role}
                onChange={(v) => setForm({ ...form, role: v })}
                options={[
                  { value: 'member', label: '成员' },
                  { value: 'admin', label: '管理员' },
                ]}
              />
            </Field>
            <label className="flex items-center gap-2 text-[13px]">
              <Switch on={form.createMailbox} onChange={(v) => setForm({ ...form, createMailbox: v })} /> 同时创建同名邮箱并分配给该用户
            </label>
          </>
        )}
      </Modal>
    </>
  );
}

// ======================= API Key =======================
interface KeyRow {
  id: string;
  name: string;
  key_prefix: string;
  last_used_at: number | null;
  expires_at: number | null;
  revoked_at: number | null;
  created_at: number;
}

// ======================= 邮件客户端（IMAP / SMTP） =======================
interface ClientConfig {
  enabled: boolean;
  host: string | null;
  ports: { imap: number; smtp: number; submission: number };
  username: string;
}

function MailClients() {
  const toast = useToast();
  const { data } = useAsync(() => api.get<ClientConfig>('/sync/client-config'), []);
  const [created, setCreated] = useState<string | null>(null);

  if (!data) {
    return (
      <div className="flex justify-center p-8">
        <Spinner />
      </div>
    );
  }
  const host = data.host || '（网关未部署）';
  const copy = (v: string) => navigator.clipboard.writeText(v).then(() => toast('已复制', 'success'));
  const Val = ({ v }: { v: string }) => (
    <button className="flex items-center gap-1.5 font-mono text-[13px] text-fg-2 hover:text-fg" onClick={() => copy(v)} title="复制">
      {v}
      <Copy size={13} />
    </button>
  );

  async function createPassword() {
    const device = prompt('这个密码给哪台设备用？（用于区分，可随时吊销）', 'iPhone 邮件');
    if (!device) return;
    try {
      const r = await api.post<{ key: string }>('/settings/api-keys', { name: `邮件客户端：${device}`, scope: 'mail' });
      setCreated(r.key);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <>
      {!data.enabled && (
        <div className="card mb-5 rounded-2xl p-4 text-[13px] text-fg-2">
          IMAP / SMTP 网关还没有部署。部署后在 Worker 环境变量里设置 <code>MAIL_CLIENT_HOST</code>，这里会显示服务器地址，客户端也能自动识别。部署方法见仓库里的 DEPLOY.md。
        </div>
      )}
      <Group
        title="客户端密码"
        desc="在 Outlook、iPhone 邮件、Gmail App 等客户端里登录时，用户名填邮箱地址，密码填这里生成的客户端密码（不是网页登录密码）。每台设备单独生成一个，丢失设备时在「API Key」里吊销即可。"
        action={
          <button className="btn btn-primary !h-7" onClick={createPassword}>
            <Plus size={14} /> 生成客户端密码
          </button>
        }
      >
        <Row first label="用户名" hint="所有客户端都填完整邮箱地址">
          <Val v={data.username} />
        </Row>
        <Row label="密码" hint="点击右上角生成，只显示一次" />
      </Group>

      <Group title="服务器设置" desc="客户端无法自动识别时，按下面的信息手动填写">
        <Row first label="收件服务器（IMAP）" hint={`端口 ${data.ports.imap}，SSL/TLS`}>
          <Val v={host} />
        </Row>
        <Row label="发件服务器（SMTP）" hint={`端口 ${data.ports.smtp}（SSL/TLS），或 ${data.ports.submission}（STARTTLS）；需要身份验证，与收件服务器使用相同的用户名和密码`}>
          <Val v={host} />
        </Row>
      </Group>

      <ClientGuide host={host} username={data.username} ports={data.ports} enabled={data.enabled} />

      <Group title="说明">
        <div className="space-y-1.5 p-4 text-[13px] text-fg-2">
          <p>文件夹对应关系：收件箱、已发送、草稿、归档、垃圾邮件、垃圾箱，与网页版保持同步。</p>
          <p>在客户端里移动或删除一封邮件，会移动它所在的整个会话；已读、星标会同步到网页版。</p>
          <p>新邮件大约 5 秒内推送到客户端。从客户端发出的邮件会出现在网页版的「已发送」里。</p>
        </div>
      </Group>

      <Modal
        open={!!created}
        onClose={() => setCreated(null)}
        title="客户端密码已生成"
        footer={
          <button className="btn btn-primary" onClick={() => setCreated(null)}>
            我已保存
          </button>
        }
      >
        <p className="mb-3 text-[13px] text-fg-2">请立即在客户端中填入，关闭后无法再次查看。</p>
        <button className="code-view w-full break-all rounded-xl p-3 text-left font-mono text-[13px]" onClick={() => created && copy(created)}>
          {created}
        </button>
      </Modal>
    </>
  );
}

type GuideKey = 'ios' | 'mac' | 'outlook' | 'outlook-mobile' | 'gmail' | 'thunderbird';

/** 菜单路径：设置 › 邮件 › 账户 */
function MenuPath({ items }: { items: string[] }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 align-baseline font-medium text-fg">
      {items.map((it, i) => (
        <span key={i} className="inline-flex items-center gap-x-1">
          {i > 0 && <ChevronRight size={12} className="text-fg-3" />}
          {it}
        </span>
      ))}
    </span>
  );
}

function ClientGuide({ host, username, ports, enabled }: { host: string; username: string; ports: ClientConfig['ports']; enabled: boolean }) {
  const toast = useToast();
  const [tab, setTab] = useState<GuideKey>('ios');
  const V = ({ children }: { children: string }) => (
    <button
      type="button"
      title="点击复制"
      onClick={() => navigator.clipboard.writeText(children).then(() => toast('已复制', 'success'))}
      className="mx-0.5 inline-flex items-center rounded-md bg-surface-2 px-1.5 align-baseline font-mono text-[12px] leading-5 text-fg transition-colors hover:bg-accent-soft hover:text-accent"
    >
      {children}
    </button>
  );
  const P = ({ children }: { children: string }) => <MenuPath items={children.split(' > ')} />;
  const pwd = <span className="font-medium text-fg">客户端密码</span>;

  const guides: Record<GuideKey, { label: string; profile?: boolean; steps: ReactNode[]; note?: ReactNode }> = {
    ios: {
      label: 'iPhone / iPad',
      profile: true,
      steps: [
        <>打开 <P>{'设置 > App > 邮件 > 邮件账户'}</P>，点「添加账户」，选「其他」再选「添加邮件账户」。</>,
        <>电子邮件填 <V>{username}</V>，密码填{pwd}，点「下一页」。</>,
        <>顶部选 IMAP。收件和发件服务器的主机名都填 <V>{host}</V>，用户名都填 <V>{username}</V>，密码都填{pwd}。</>,
        <>点「下一页」，验证通过后存储。iOS 会自动使用 SSL，端口不用改。</>,
      ],
      note: <>iOS 17 及更早版本的入口在 <P>{'设置 > 邮件 > 账户'}</P>。</>,
    },
    mac: {
      label: 'Mac 邮件',
      profile: true,
      steps: [
        <>打开「邮件」App，在菜单栏选 <P>{'邮件 > 添加账户'}</P>，选「其他邮件账户」。</>,
        <>填入电子邮件 <V>{username}</V> 和{pwd}，点「登录」。</>,
        <>提示无法验证时会展开更多选项：账户类型选 IMAP，收件和发件服务器都填 <V>{host}</V>。</>,
        <>再次点「登录」完成。</>,
      ],
      note: <>仍然失败时，到 <P>{'邮件 > 设置 > 账户 > 服务器设置'}</P>，关闭「自动管理连接设置」，收件端口填 {ports.imap}、发件端口填 {ports.smtp}，并勾选 TLS/SSL。</>,
    },
    outlook: {
      label: 'Outlook 电脑版',
      steps: [
        <>新版 Outlook 打开 <P>{'设置 > 账户 > 添加账户'}</P>；经典版打开 <P>{'文件 > 添加账户'}</P>。</>,
        <>输入 <V>{username}</V>。经典版先点「高级选项」，勾选「让我手动设置我的账户」。</>,
        <>账户类型选 IMAP。</>,
        <>收件服务器 <V>{host}</V>，端口 {ports.imap}，加密 SSL/TLS；发件服务器 <V>{host}</V>，端口 {ports.smtp}，加密 SSL/TLS。</>,
        <>密码填{pwd}，点「连接」。</>,
      ],
      note: <>新版 Outlook 可能提示账户数据会经 Microsoft 云同步，这是 Outlook 自身的机制，继续即可。</>,
    },
    'outlook-mobile': {
      label: 'Outlook 手机版',
      steps: [
        <>点左上角头像，再点「添加账户」，选「添加电子邮件账户」。</>,
        <>输入 <V>{username}</V> 并继续。出现账户类型时选 IMAP，它可能在「手动设置账户」里。</>,
        <>打开「高级设置」：IMAP 和 SMTP 主机名都填 <V>{host}</V>，用户名都填 <V>{username}</V>，密码都填{pwd}。</>,
        <>点右上角的勾号完成。</>,
      ],
    },
    gmail: {
      label: 'Gmail App',
      steps: [
        <>点右上角头像，选「添加另一个账号」，再选「其他」。</>,
        <>输入 <V>{username}</V>，点「手动设置」，类型选「个人（IMAP）」，密码填{pwd}。</>,
        <>接收服务器填 <V>{host}</V>，端口 {ports.imap}，安全类型 SSL/TLS。</>,
        <>外发服务器填 <V>{host}</V>，端口 {ports.smtp}，安全类型 SSL/TLS，开启「需要登录」，用户名和密码同上。</>,
      ],
      note: <>iOS 版 Gmail App 不支持添加 IMAP 账户，iPhone 上请用自带的邮件或 Outlook。</>,
    },
    thunderbird: {
      label: 'Thunderbird',
      steps: [
        <>打开 <P>{'账户设置 > 账户操作 > 添加邮件账户'}</P>。</>,
        <>填入电子邮件 <V>{username}</V> 和{pwd}，点「继续」。</>,
        <>Thunderbird 会自动找到 <V>{host}</V> 的设置，确认后点「完成」。</>,
      ],
      note: <>没有自动识别时点「手动配置」，按上方「服务器设置」填写。</>,
    },
  };
  const g = guides[tab];

  return (
    <Group title="添加到邮件 App" desc="选择你使用的 App，按步骤操作。灰底的内容点一下就能复制">
      <div className="scroll overflow-x-auto px-4 pb-1 pt-4">
        <Segmented value={tab} onChange={setTab} options={(Object.keys(guides) as GuideKey[]).map((k) => ({ value: k, label: guides[k].label }))} />
      </div>

      {g.profile && (
        <div className="mx-4 mt-4 flex items-center gap-3 rounded-xl bg-accent-soft px-4 py-3">
          <Download size={18} className="shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-medium">推荐：用描述文件一键添加</div>
            <div className="t-footnote mt-0.5 text-fg-2">下载后到「设置 › 已下载的描述文件」安装，输入客户端密码即可，不用看下面的步骤</div>
          </div>
          <button
            className="btn btn-primary !h-7 shrink-0"
            disabled={!enabled}
            onClick={() => downloadFile('/sync/mobileconfig', 'cloud-mail.mobileconfig').catch((e) => toast(e.message, 'error'))}
          >
            下载
          </button>
        </div>
      )}

      <ol className="px-4 pb-2 pt-4">
        {g.steps.map((step, i) => (
          <li key={i} className="relative flex gap-3.5 pb-4">
            {i < g.steps.length - 1 && <span aria-hidden className="absolute bottom-0 left-[11px] top-7 w-px bg-line" />}
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[12px] font-semibold tabular-nums text-accent">{i + 1}</span>
            <p className="min-w-0 flex-1 pt-0.5 text-[13.5px] leading-6 text-fg-2">{step}</p>
          </li>
        ))}
      </ol>

      {g.note && (
        <div className="hairline-t flex gap-2.5 px-4 py-3 text-[12.5px] leading-5 text-fg-2">
          <Info size={14} className="mt-0.5 shrink-0 text-fg-3" />
          <div>{g.note}</div>
        </div>
      )}
    </Group>
  );
}

function ApiKeys() {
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
