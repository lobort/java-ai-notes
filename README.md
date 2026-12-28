# Java 后端与 AI 应用开发学习笔记站

个人技术博客的源代码仓库（公开）。构建产物与 Markdown 正文分离，域名与托管配置见上级目录的建站方案文档。

同级的私有资料库 `java-ai-notes-materials` 存放全部 972 篇原始底稿，本仓库只收录精选并标明 `draft` 状态的文章。

## 仓库结构

```
blog/
├── src/
│   ├── content/blog/     文章正文（Markdown，带 frontmatter）
│   ├── content/docs/     专题文档（可选）
│   ├── layouts/          页面布局
│   └── pages/            路由页面：索引、归档、标签、RSS
├── public/               静态资源：favicon、图片、默认封面
├── scripts/              构建与迁移脚本
├── .github/workflows/    自动构建与部署
└── astro.config.mjs      站点配置
```

## 写作约定

每篇文章一个 Markdown 文件，放在 `src/content/blog/` 下，文件头必须带 frontmatter：

| 字段 | 必填 | 说明 |
|---|---|---|
| `title` | 是 | 一篇文章一个主题 |
| `description` | 是 | 摘要，80–120 字，可独立成段 |
| `pubDate` | 是 | 发布日期 |
| `updatedDate` | 否 | 更新日期，与发布日分开 |
| `tags` | 否 | 0–3 个标签，同义合并 |
| `draft` | 否 | `true` 表示草稿，不进构建 |
| `cover` | 否 | 封面图，缺省用默认图 |

栏目（category）控制在 5 个以内，标签总数控制在 30 个以内。每篇归属 1 个主栏目加 0–3 个标签。

## 本地开发

```bash
npm install
npm run dev        # 本地预览，默认 http://localhost:4321
npm run build      # 构建静态产物到 dist/
npm run preview    # 预览构建结果
```

## 构建与部署

- 构建命令：`npm run build`
- 输出目录：`dist`
- 线上地址：`https://java-ai-notes.2102210041.workers.dev`（Cloudflare Workers 静态资源，`wrangler.jsonc` 声明 `assets.directory = ./dist`）
- Node 版本：Astro 7 要求 Node ≥ 22.23.4，仓库根目录 `.nvmrc` 已固定
- 部署：推送到 GitHub 后由 GitHub Actions 自动构建并发布到 Cloudflare Pages；详见 `.github/workflows/`

### Cloudflare Pages 参数

控制台新建 Pages 项目并连接本仓库时填：

| 项 | 值 |
|---|---|
| Framework preset | Astro |
| Build command | `npm run build` |
| Build output directory | `dist` |
| 环境变量 `NODE_VERSION` | `22.23.4` |
| 环境变量 `SITE_URL` | 站点正式地址（首次可用 `https://<项目名>.pages.dev`） |

若改用 GitHub Actions 发布（`.github/workflows/deploy-cloudflare.yml`），需在仓库 Settings → Secrets and variables → Actions 配置：

- Secrets：`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`、`CLOUDFLARE_PROJECT_NAME`
- Variables：`SITE_URL`

两条通道二选一即可，不要同时开启，否则每次推送会重复构建部署。

## 图片存放

正文图片统一放在 `public/images/`，随站点一起由 Cloudflare Workers 以同域静态资源提供（相对路径 `/images/<名称>.webp`），相当于自带图床：不依赖第三方服务、无跨域问题。

- 原始导出图片多为 1MB 以上的 PNG，已批量转为 WebP（质量 82），体积从约 95MB 降到 16MB；当前共 263 张
- 图片文件名沿用飞书导出时的哈希名，全局唯一，不按文章分目录
- `scripts/source-map.json` 记录每篇博客对应的飞书导出源文件，`scripts/repair-bodies.mjs` 用于按修正后的规则重生成正文（含图片引用改写到 `/images/<名称>.webp`）
- `scripts/fetch-missing-images.mjs` 扫描所有文章的图片引用，发现 `public/images/` 缺失时按同名从导出目录取原图，用 `cwebp -q 82` 补齐到 `/images/<名称>.webp`（`--dry-run` 只列不转）
- 带「请勿外传」版权声明的 5 篇 C++ 文章保持原样，其图片未上传

## 备份策略

本仓库是第一份备份（Markdown 源文件 + 配置）；第二份是构建产物快照；第三份是图片与附件，存对象存储，异地保存。每季度从零恢复一次演练。
