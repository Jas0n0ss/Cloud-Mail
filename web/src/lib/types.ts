export interface Address {
  name: string;
  address: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  default_from: string | null;
}

export interface Mailbox {
  id: string;
  address: string;
  display_name: string;
  is_shared: boolean;
  alias_of: string | null;
}

export interface Thread {
  id: string;
  mailbox_id: string;
  mailbox_address: string;
  subject: string;
  snippet: string;
  participants: Address[];
  message_count: number;
  unread_count: number;
  is_starred: boolean;
  is_archived: boolean;
  is_trashed: boolean;
  has_attachments: boolean;
  has_inbound: number;
  has_outbound: number;
  labels: string[];
  ai_category: string | null;
  ai_priority: string | null;
  ai_is_spam: boolean;
  spam_reason: string | null;
  /** 线程详情接口返回：发件人可信或已关闭拦截时为 true */
  images_allowed?: boolean;
  ai_summary: string | null;
  ai_todos: string[];
  last_message_at: number;
}

export interface Attachment {
  id: string;
  message_id: string;
  filename: string;
  mime_type: string;
  size: number;
  content_id: string | null;
  is_inline: number;
}

export interface Message {
  id: string;
  direction: 'inbound' | 'outbound';
  status: string;
  from: Address;
  to: Address[];
  cc: Address[];
  bcc: Address[];
  reply_to: string | null;
  subject: string;
  message_id_header: string | null;
  body_mode: 'markdown' | 'plain' | 'html';
  body_text: string | null;
  body_html: string | null;
  body_source: string | null;
  is_read: boolean;
  has_raw: boolean;
  raw_key: string | null;
  raw_size: number | null;
  /** 发件人验证结果 */
  auth: { spf?: string; dkim?: string; dmarc?: string } | null;
  error: string | null;
  date: number;
  attachments: Attachment[];
}

export interface DraftSummary {
  id: string;
  subject: string;
  text_preview: string;
  from_address: string;
  to: Address[];
  body_mode: string;
  updated_at: number;
  /** 定时发送时间；-1 = 正在发送 */
  send_at: number | null;
  /** 定时发送失败的原因 */
  send_error: string | null;
}

export interface ComposeAttachment {
  key: string;
  filename: string;
  mime?: string;
  size?: number;
}

export interface ComposeInit {
  draftId?: string;
  from?: string;
  to?: Address[];
  cc?: Address[];
  bcc?: Address[];
  subject?: string;
  mode?: 'markdown' | 'plain';
  body?: string;
  attachments?: ComposeAttachment[];
  replyToMessageId?: string | null;
  threadId?: string | null;
}

/** label:<名称> 表示按标签查看 */
export type Folder = 'inbox' | 'sent' | 'starred' | 'drafts' | 'archive' | 'spam' | 'trash' | `label:${string}`;
