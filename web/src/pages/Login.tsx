import { Lock, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { Spinner } from '../components/ui';

export default function Login() {
  const { login, appName } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api.post<{ token: string }>('/auth/login', { email, password });
      await login(r.token);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex h-full items-center justify-center overflow-hidden p-6">
      {/* 柔和的背景光晕，给毛玻璃提供层次 */}
      <div className="pointer-events-none absolute -left-32 -top-32 h-[420px] w-[420px] rounded-full bg-[#5ac8fa]/25 blur-3xl dark:bg-[#0a84ff]/20" />
      <div className="pointer-events-none absolute -bottom-40 -right-20 h-[460px] w-[460px] rounded-full bg-[#af52de]/15 blur-3xl dark:bg-[#5e5ce6]/15" />

      <form onSubmit={submit} className="elevated anim-pop relative w-full max-w-[360px] rounded-[22px] px-8 pb-8 pt-9">
        <img src="/favicon.svg" alt="" className="mx-auto mb-4 h-14 w-14 rounded-[14px] shadow-lg" />
        <h1 className="t-title text-center">{appName}</h1>
        <p className="t-footnote mb-7 mt-1.5 text-center text-fg-2">登录你的邮件与文件工作台</p>

        <label className="relative mb-3 block">
          <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" />
          <input className="input !h-10 !pl-9" type="email" autoComplete="username" placeholder="邮箱地址" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        <label className="relative mb-4 block">
          <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" />
          <input className="input !h-10 !pl-9" type="password" autoComplete="current-password" placeholder="密码" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <div className="t-footnote mb-3 text-center text-danger" role="alert">{error}</div>}
        <button className="btn btn-primary !h-10 w-full !text-[14px]" disabled={busy}>
          {busy ? <Spinner size={16} className="!text-white" /> : '登录'}
        </button>
        <p className="t-caption mt-6 text-center text-fg-3">账号由管理员统一创建，如需开通请联系管理员</p>
      </form>
    </div>
  );
}
