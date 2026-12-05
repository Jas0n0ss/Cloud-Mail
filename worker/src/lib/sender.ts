/**
 * 发信渠道封装。默认 Resend（https://resend.com/docs/api-reference/emails/send-email）。
 * SEND_PROVIDER=log 时仅记录不真正发送，便于本地开发调试。
 */
import type { Address, Env } from '../env';
import { HttpError } from './auth';
import { bytesToBase64, formatAddress } from './util';

export interface OutgoingEmail {
  from: Address;
  to: Address[];
  cc: Address[];
  bcc: Address[];
  replyTo?: string | null;
  subject: string;
  text: string;
  html?: string | null; // 为空表示纯文本邮件（原样发送模式）
  headers: Record<string, string>;
  attachments: { filename: string; contentType: string; content: Uint8Array }[];
}

export interface SendResult {
  provider: string;
  providerId: string | null;
}

export async function sendEmail(env: Env, mail: OutgoingEmail): Promise<SendResult> {
  const provider = (env.SEND_PROVIDER || 'resend').toLowerCase();
  if (provider === 'log') {
    console.log('[send:log]', JSON.stringify({ ...mail, attachments: mail.attachments.map((a) => a.filename) }));
    return { provider, providerId: `log_${crypto.randomUUID()}` };
  }
  if (provider === 'resend') return sendViaResend(env, mail);
  throw new HttpError(500, `不支持的发信渠道：${provider}`);
}

async function sendViaResend(env: Env, mail: OutgoingEmail): Promise<SendResult> {
  if (!env.RESEND_API_KEY) throw new HttpError(400, 'RESEND_API_KEY 未配置，无法发信。请执行 wrangler secret put RESEND_API_KEY');
  const body: Record<string, unknown> = {
    from: formatAddress(mail.from),
    to: mail.to.map(formatAddress),
    subject: mail.subject,
    text: mail.text,
    headers: mail.headers,
  };
  if (mail.cc.length) body.cc = mail.cc.map(formatAddress);
  if (mail.bcc.length) body.bcc = mail.bcc.map(formatAddress);
  if (mail.replyTo) body.reply_to = mail.replyTo;
  if (mail.html) body.html = mail.html;
  if (mail.attachments.length) {
    body.attachments = mail.attachments.map((a) => ({
      filename: a.filename,
      content: bytesToBase64(a.content),
      content_type: a.contentType,
    }));
  }
  // 网络错误、429 和 5xx 自动重试；同一封信带同一个 Idempotency-Key，Resend 24 小时内不会重复发出
  const idemKey = mail.headers?.['X-Entity-Ref-ID'] || crypto.randomUUID();
  let res: Response | null = null;
  let data: { id?: string; message?: string; name?: string } = {};
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, attempt * 1500));
    try {
      res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': idemKey },
        body: JSON.stringify(body),
      });
    } catch (e) {
      if (attempt === 2) throw new HttpError(502, `无法连接 Resend：${(e as Error).message}`);
      continue;
    }
    data = (await res.json().catch(() => ({}))) as typeof data;
    if (res.ok || (res.status !== 429 && res.status < 500)) break;
  }
  if (!res?.ok) throw new HttpError(502, `Resend 发信失败（${res?.status}）：${data.message || data.name || '未知错误'}`);
  return { provider: 'resend', providerId: data.id || null };
}
