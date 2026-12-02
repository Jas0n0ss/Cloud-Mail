# Cloud-Mail

跑在 Cloudflare 上的多域名邮件与文件工作台。收信、发信、存储、AI 都不需要自己的服务器：一个 Worker 加上 D1、R2、Email Routing 和 Resend 就能用。

界面采用 Apple 风格，有浅色、深色两套毛玻璃主题，可换壁纸。不开放注册，账号由管理员创建。

## 功能一览

| 模块 | 能做什么 |
| --- | --- |
| 邮件 | 多域名、邮箱别名、共享邮箱、catch-all；线程视图；仿 Outlook 的工具栏 |
| 写信 | Markdown 渲染发送，或原样纯文本发送；附件可来自本地、R2 云盘或原邮件；自动保存草稿 |
| AI | 线程摘要与待办、自动分类、按语气起草回复、润色和翻译；模型自动发现，下线自动切换 |
| 垃圾邮件与安全 | 按 SPF / DKIM / DMARC 判定；拦截名单与安全发件人名单；可疑邮件禁用链接和图片；定期清理 |
| R2 云盘 | 上传、管理、在线预览图片、PDF、Markdown、代码；文件直接作为附件发送 |
| 通讯录 | 收发邮件自动记录，写信时按往来频率联想 |
| 外观 | 浅色、深色、跟随系统；10 款内置壁纸和本地上传壁纸 |

完整功能说明见 [docs/FEATURES.md](docs/FEATURES.md)。

## 架构

```mermaid
flowchart LR
    Sender[外部发件人] --> ER[Email Routing] --> W[Cloudflare Worker<br/>Hono]
    Browser[浏览器 React 应用] --> W
    W --> D1[(D1)]
    W --> R2[(R2)]
    W --> Resend[Resend 发信]
    W --> AI[AI 服务商]
```

| 层 | 选型 |
| --- | --- |
| 后端 | Cloudflare Workers、Hono 4、D1、R2、Email Routing、`postal-mime` |
| 发信 | Resend |
| 前端 | React 19、Vite 8、Tailwind CSS 4、lucide-react |
| 渲染 | `marked`、DOMPurify、highlight.js |
| AI | OpenAI、Claude、Gemini、DeepSeek、任意 OpenAI 兼容接口 |
| 加密 | Web Crypto：PBKDF2 密码哈希、HS256 JWT、AES-GCM 加密 AI Key |

## 文档

| 文档 | 内容 |
| --- | --- |
| [docs/FEATURES.md](docs/FEATURES.md) | 产品功能和各功能入口 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 架构图、收发信流程、数据模型、前端结构、安全设计 |
| [docs/AI.md](docs/AI.md) | AI 渠道、模型自动回退、全部提示词原文与设计理由 |
| [docs/TODO.md](docs/TODO.md) | 待办清单：IMAP / SMTP 支持等 |
| [DEPLOY.md](DEPLOY.md) | 本地开发、部署到 Cloudflare、DNS 与 Resend 配置、API 接口 |

## 快速开始

```bash
npm install
cp .env.example .dev.vars   # 填入管理员账号、JWT 密钥等
npm run db:migrate:local
npm run dev
```

打开 `http://localhost:5173`，用 `.dev.vars` 里的 `ADMIN_EMAIL` 和 `ADMIN_PASSWORD` 登录。本地开发可设 `SEND_PROVIDER=log`，邮件只打印到控制台不真正发出。

部署到 Cloudflare 的完整步骤见 [DEPLOY.md](DEPLOY.md)。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 本地开发（Worker :8787 + Vite :5173） |
| `npm run build` | 类型检查并构建前端 |
| `npm run setup` | 创建 D1 / R2 并执行远程迁移 |
| `npm run db:migrate:local` / `:remote` | 应用数据库迁移 |
| `npm run admin:init:local` / `:remote` | 初始化或重置管理员 |
| `npm run deploy` | 构建并部署到 Cloudflare |

## 安全提示

`.dev.vars`、`.env` 已在 `.gitignore` 中，不要提交。线上的管理员密码、`JWT_SECRET`、`ENCRYPTION_KEY`、`RESEND_API_KEY` 用 `wrangler secret put` 设置。
