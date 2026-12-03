<div align="center">

<img src="web/public/favicon.svg" width="88" height="88" alt="Cloud-Mail" />

# Cloud-Mail

**跑在 Cloudflare 上的多域名邮件与文件工作台**

不用自己的服务器：一个 Worker 加上 D1、R2、Email Routing 和 Resend，就能收发邮件、存文件、用 AI 处理邮件。<br/>
需要在 Outlook 和手机上收发时，再加一个可选的 IMAP / SMTP 网关。

<p>
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white" />
  <img alt="D1" src="https://img.shields.io/badge/D1-SQLite-003B57?logo=sqlite&logoColor=white" />
  <img alt="R2" src="https://img.shields.io/badge/R2-Storage-F38020?logo=cloudflare&logoColor=white" />
  <img alt="Hono" src="https://img.shields.io/badge/Hono-4-E36002?logo=hono&logoColor=white" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" />
</p>

[功能](#功能) · [截图](#截图) · [架构](#架构) · [快速开始](#快速开始) · [文档](#文档) · [部署指南](DEPLOY.md)

<br/>

<img src="docs/images/mail-light.jpg" alt="Cloud-Mail 收件箱（浅色，山峦壁纸）" width="100%" />

</div>

## 功能

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>📬 邮件</h3>
      多域名、邮箱别名、团队共享邮箱、catch-all。<br/>
      线程视图，仿 Outlook 的工具栏：存档、移动、报告、阻止、沉浸式阅读。
    </td>
    <td width="50%" valign="top">
      <h3>✍️ 写信</h3>
      Markdown 实时预览并渲染成 HTML 发送，或原样发送纯文本，一个字都不改。<br/>
      附件可来自本地、R2 云盘或原邮件，草稿自动保存。
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>✨ AI 助手</h3>
      线程摘要与待办、自动分类、按语气起草回复、润色和中英互译。<br/>
      支持 OpenAI、Claude、Gemini、DeepSeek 和兼容接口，模型自动发现，下线自动切换。
    </td>
    <td valign="top">
      <h3>🛡️ 垃圾邮件与安全</h3>
      按 SPF / DKIM / DMARC 判定可疑邮件，拦截名单和安全发件人名单。<br/>
      垃圾邮件里的链接和远程图片默认禁用，过期自动清理。
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>📱 邮件客户端</h3>
      可选的 IMAP / SMTP 网关，在 Outlook、iPhone 邮件、Gmail App 里收发。<br/>
      新邮件约 20 秒推送，已读、星标、移动双向同步。
    </td>
    <td valign="top">
      <h3>☁️ R2 云盘</h3>
      上传、整理、在线预览图片、PDF、Markdown 和代码。<br/>
      文件直接作为附件发送，邮件附件一键存入云盘。
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>🎨 外观</h3>
      浅色、深色、跟随系统，Apple 风格毛玻璃界面。<br/>
      10 款内置壁纸，也可以上传自己的图片，换设备自动同步。
    </td>
    <td valign="top">
      <h3>🔐 账号与权限</h3>
      关闭公开注册，账号由管理员创建。<br/>
      PBKDF2 密码哈希、JWT 会话、可吊销的 API Key，AI Key 加密存储。
    </td>
  </tr>
</table>

完整功能说明见 [docs/FEATURES.md](docs/FEATURES.md)。

## 截图

<table>
  <tr>
    <td width="50%"><img src="docs/images/mail-dark.jpg" alt="深色模式，极光壁纸" /></td>
    <td width="50%"><img src="docs/images/wallpapers.jpg" alt="背景壁纸设置" /></td>
  </tr>
  <tr>
    <td align="center"><sub>深色模式 · 极光壁纸</sub></td>
    <td align="center"><sub>10 款内置壁纸 + 本地上传</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/images/mail-clients.png" alt="邮件客户端设置" /></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>邮件客户端：生成客户端密码，iPhone 一键下载配置描述文件</sub></td>
  </tr>
</table>

## 架构

```mermaid
flowchart LR
    Sender[外部发件人] --> ER[Email Routing] --> W
    Browser[浏览器<br/>React 应用] --> W
    Client[Outlook / 手机邮件 App] -.->|IMAP · SMTP| GW[网关<br/>可选，Docker]
    GW -.->|HTTPS| W

    subgraph CF[Cloudflare]
        W[Worker<br/>Hono]
        D1[(D1)]
        R2[(R2)]
    end

    W --> D1
    W --> R2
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
| 客户端网关 | Node.js、`smtp-server`、自研 IMAP4rev1 服务端 |
| 加密 | Web Crypto：PBKDF2、HS256 JWT、AES-GCM |

## 快速开始

```bash
npm install
cp .env.example .dev.vars   # 填入管理员账号、JWT_SECRET、ENCRYPTION_KEY
npm run db:migrate:local
npm run dev
```

打开 `http://localhost:5173`，用 `.dev.vars` 里的 `ADMIN_EMAIL` 和 `ADMIN_PASSWORD` 登录。本地开发可设 `SEND_PROVIDER=log`，邮件只打印到控制台，不会真正发出。

部署到 Cloudflare：

```bash
npm run setup     # 创建 D1 / R2 并执行远程迁移
npm run deploy    # 构建并部署
```

再配置 Email Routing 和 Resend，完整步骤见 [DEPLOY.md](DEPLOY.md)。

### 可选：IMAP / SMTP 网关

```bash
cd gateway
cp .env.example .env                                  # 改成你的域名
sudo certbot certonly --standalone -d imap.msfts.org  # 申请证书
docker compose up -d --build
```

DNS、防火墙、Cloudflare WAF 放行等完整步骤见 [DEPLOY.md 第 7 节](DEPLOY.md#7-imap--smtp-网关outlook手机邮件-app)。

## 文档

| 文档 | 内容 |
| --- | --- |
| [DEPLOY.md](DEPLOY.md) | 本地开发、部署、DNS 与 Resend、API 接口、IMAP / SMTP 网关部署 |
| [docs/FEATURES.md](docs/FEATURES.md) | 全部功能和入口 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 架构图、收发信流程、数据模型、IMAP UID 设计、安全设计 |
| [docs/AI.md](docs/AI.md) | AI 渠道、模型自动回退、全部提示词原文与设计理由 |
| [docs/TODO.md](docs/TODO.md) | 待办清单 |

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
