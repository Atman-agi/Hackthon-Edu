# ClassCanvas

主动式单元教学设计工作台：以单元意图和学情反馈为状态输入，规划并逐阶段生成知识结构、课件大纲、课堂活动、练习与设计理由。前端按项目约定使用 `public/html` + 原生 HTML/CSS/JS；Next.js Route Handlers 提供 API，OpenNext Cloudflare adapter 部署到 Workers。

## 本地运行

```sh
npm install
npx wrangler d1 migrations apply class --local
cp .dev.vars.example .dev.vars
# 在 .dev.vars 中填写 DEEPSEEK_API_KEY
npm run dev
```

访问 `http://localhost:3000`。会话状态由浏览器生成的 UUID 标识，保存在 D1 的 `canvases` 表（本地开发使用 Wrangler 模拟的 D1）。`migrations/0001_initial.sql` 包含领域型 sessions/artifacts/events 表，`migrations/0002_canvases.sql` 创建应用使用的 `canvases` 状态表及 due 索引。

## 模型接入

使用 DeepSeek V4.1 Flash 的 OpenAI 兼容接口：

- Base URL：`https://api.deepseek.com`
- Model：`deepseek-flash`（官方当前由 DeepSeek-V4.1-Flash-1214 提供服务）
- Endpoint：`POST https://api.deepseek.com/chat/completions`
- 密钥只放在 `.dev.vars`（本地）或 Cloudflare Secret（线上），不要写入 `wrangler.jsonc` 或提交到 Git。

本地 `.dev.vars`：

```dotenv
NEXTJS_ENV=development
DEEPSEEK_API_KEY=...
AI_BASE_URL=https://api.deepseek.com
AI_MODEL=deepseek-flash
```

线上配置 Secret（`AI_BASE_URL`、`AI_MODEL` 已写在 `wrangler.jsonc` 的 vars 中）：

```sh
npx wrangler secret put DEEPSEEK_API_KEY
```

未配置密钥时应用自动回退到内置结构化模板；配置密钥后通过 JSON Output 生成中文教学材料。

## 数据库迁移

```sh
# 本地模拟数据库
npx wrangler d1 migrations apply class --local

# 远程 Cloudflare D1
npx wrangler d1 migrations apply class --remote
```

## 部署到 Cloudflare Workers

Wrangler 绑定已填写说明文件中的 D1 / KV / R2 资源信息，Worker 名称是 `classcanvas`。

### 方式一：本地 CLI 部署

```sh
npm run cf:build
npx wrangler deploy
```

### 方式二：Cloudflare Workers Builds 连接 GitHub 仓库

在 Cloudflare 控制台创建 Worker 并连接 GitHub 仓库 `Atman-agi/Hackthon-Edu`：

- Root directory：仓库根目录（留空）
- Build command：`npm run cf:build`
- Deploy command：`npx wrangler deploy`
- 非生产分支 deploy command：`npx wrangler versions upload`
- Node.js 版本：建议 22（构建环境变量可设置 `NODE_VERSION=22`）
- 构建完成后，在 Worker 的 Settings → Variables and Secrets 中添加 Secret：`DEEPSEEK_API_KEY`

`cf:build` 会执行 `opennextjs-cloudflare build`，生成 `.open-next/worker.js` 与 `.open-next/assets`；`worker.js` 入口同时提供 HTTP 处理和每小时 Cron Trigger 的 `scheduled` 处理。

定时推进只对启用了“按周自动生成”的工作台设置下次 due 时间，由 `wrangler.jsonc` 中的每小时 Cron Trigger 扫描执行；R2 用于缓存生成的 PPTX 导出文件。

## 验证命令

```sh
npx tsc --noEmit
npm run build
npm run cf:build
npx wrangler deploy --dry-run
```
