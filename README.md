# Cloud-Mail

基于 Cloudflare Workers + D1 + R2 + Email Routing 的多域名邮件与文件工作台。界面遵循 Apple HIG 风格，支持浅色、深色和跟随系统三种外观。

## 功能

- **收信**：Email Routing → Worker `email()` → `postal-mime` 解析，原始 `.eml` 与附件存入 R2，按 `Message-ID` / `In-Reply-To` / `References` 聚合线程
- **写信台**：多发件地址、收件人 / 抄送 / 密送标签输入（通讯录联想）、本地上传附件、从 R2 云盘选附件、插入签名、自动保存草稿
- **两种正文模式**：Markdown 模式实时预览，发送时渲染为 HTML 并附纯文本回退；原样发送模式只发纯文本，内容与输入逐字一致
- **AI**：线程摘要与行动项、分类 / 重要度 / 垃圾判断、按语气起草回复、润色 / 扩写 / 纠错 / 翻译；支持 OpenAI、Claude、Gemini、DeepSeek 和 OpenAI 兼容接口
- **阅读区**：线程对话流、折叠引用、DOMPurify + 沙盒 iframe 渲染 HTML 邮件、深色适配与原始配色一键切换
- **R2 云盘与预览器**：图片、PDF、Markdown、代码（语法高亮）、文本在线预览，附件可一键存入云盘
- **管理**：多域名、邮箱与别名、团队共享邮箱、用户管理、签名、DNS 检测
- **安全**：无公开注册（`/api/auth/register` 返回 403）、Web Crypto 实现的 JWT、API Key、PBKDF2 密码哈希、AES-GCM 加密存储 AI Key

## 快速开始

```bash
npm install
npm run db:migrate:local
npm run dev
```

打开 `http://localhost:5173`，使用 `.dev.vars` 中的 `ADMIN_EMAIL` / `ADMIN_PASSWORD` 登录。

部署到 Cloudflare、配置 Email Routing、Resend 发信、SPF / DKIM / DMARC 以及完整 API 说明见 [DEPLOY.md](DEPLOY.md)。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 本地开发（Worker :8787 + Vite :5173） |
| `npm run build` | 类型检查并构建前端 |
| `npm run setup` | 创建 D1 / R2 并执行远程迁移 |
| `npm run db:migrate:local` / `:remote` | 应用数据库迁移 |
| `npm run admin:init:local` / `:remote` | 初始化或重置管理员 |
| `npm run deploy` | 构建并部署到 Cloudflare |
