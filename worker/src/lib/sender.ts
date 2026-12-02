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
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
  if (!res.ok) throw new HttpError(502, `Resend 发信失败（${res.status}）：${data.message || data.name || '未知错误'}`);
  return { provider: 'resend', providerId: data.id || null };
}
