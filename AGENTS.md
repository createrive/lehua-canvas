# AGENTS.md

本文档用于约束本项目中的 AI / 自动化开发行为。开发时优先遵循本文件，其次遵循用户当前消息。

## 基本原则

- 先读现有代码，再动手修改，优先沿用项目已有结构和写法。
- 写代码保持最少行数，能简单实现就不要引入复杂抽象。
- 标准格式、协议、解析、压缩、加密、日期等通用能力优先使用成熟稳定的库，不要手写底层实现，除非用户明确要求或项目已有实现必须沿用。
- 不要为了“兼容更多场景”写大量分支，只实现当前明确需要的功能。
- 项目尚未上线，不需要兼容旧数据；表结构或字段调整时直接按新设计修改，不写旧字段兼容、数据迁移兜底或删除旧表的清理逻辑，除非用户明确要求。
- 每次写完代码，不需要检查语法，不需要执行构建，用户会自己做。
- 不要改无关文件，不要顺手重构。
- 如果工作区已有用户改动，不要回滚，不要覆盖；只在必要范围内追加修改。

## 反复提醒沉淀

- 如果开发过程中总是遇到某个问题，或者用户反复提醒同一个注意事项，需要把该注意事项补充到本文件。
- 补充时写成明确、可执行的规则，避免只写模糊描述。
- 新规则应放到最相关的章节；找不到合适章节时放到“项目注意事项”。

## 后端规范

- 后端使用 Go + Gin + GORM。
- `handler/` 只处理 HTTP 入参、调用 service、返回 `OK` / `Fail`。
- `service/` 放业务逻辑、默认值、校验、时间、ID、鉴权等处理。
- `repository/` 只做数据库访问和 GORM 查询。
- `model/` 只定义数据结构、枚举和简单模型方法。
- 列表接口优先沿用 `model.Query`、`Normalize`、分页和标签筛选方式。
- 业务接口保持 `{ code, data, msg }` 的响应结构。
- 新增数据表时同步更新 `docs/backend-database.md`。

## 前端规范

- 前端使用 Vite、React、React Router、TypeScript、Ant Design、Tailwind、Zustand。
- 编写 Ant Design 相关代码时，参考 https://ant.design/llms-full.txt 理解组件 API、示例和设计规范，并优先结合项目当前 antd 版本与既有写法。
- API 请求统一放在 `web/src/services/api/`。
- 全局或跨页面状态优先放在 `web/src/stores/`。
- 已经放在全局 store 或全局 hook 中的状态/动作，组件需要时直接使用对应 store/hook，不要为了“纯组件”层层透传 props；避免一个组件传递过多参数。
- 全局组件、全局常量、全局配置等全局性质的内容不要作为 props 或参数层层传递；哪里需要就在哪里直接从对应全局入口获取。
- 多个页面重复出现的 UI 副作用动作，例如复制文本并提示、下载并提示、统一确认弹窗，优先抽成 `web/src/hooks/` 下的全局 hook；不要放进 store，除非它确实是需要共享/订阅的状态。
- 路由页面放在 `web/src/pages/`，页面布局放在 `web/src/layouts/`，路由配置放在 `web/src/router.tsx`。
- 画布页面放在 `web/src/pages/canvas/`，画布组件放在 `web/src/components/canvas/`，画布状态放在 `web/src/stores/canvas/`，画布工具函数放在 `web/src/lib/canvas/`。
- 页面按目录组织，例如 `web/src/pages/image/index.tsx`；页面里只有一个主业务组件时直接写在对应页面入口中，不要单独拆 `Manager` 组件再传一堆 props。
- 不要新增只做简单转发的组件，例如只 `return <X>{children}</X>` 或只换个名字透传 props；直接在使用处使用真实组件或把逻辑写进当前文件。
- 页面私有 hook 放在对应页面目录下，例如 `admin/assets/use-admin-assets.ts`；只有多个页面真实复用的 hook 才放到外层 `hooks/`。
- 管理后台页面私有组件放到各自页面目录的 `components/` 下，例如 `admin/assets/components/`、`admin/prompts/components/`；不要为了单页面使用放到 `admin/components/` 共享目录。
- 管理后台主题、背景、卡片阴影、表格配色等统一在 `web/src/lib/app-theme.ts`、`AppProviders` 或必要的全局 CSS 作用域中配置；页面私有组件不要自己写 `dark ? ...` 主题分支。
- 组件优先使用函数组件和现有 hooks，不新增大型状态管理方案。
- UI 图标优先使用 `lucide-react` 或项目已经使用的 Ant Design 图标。
- 页面文案保持中文。
- 不要在组件里堆太多无关逻辑；复杂逻辑优先抽成同目录工具函数或小组件。
- 样式优先由组件自己管理；组件私有样式优先使用 Tailwind className 或少量内联 style，不要为单个组件新增大量全局 CSS。
- 全局 CSS 只放基础变量、全局重置、跨页面通用样式和少量第三方组件必要覆盖；不要在 `globals.css` 堆页面私有样式。
- 代码尽量短小直接，少拆不必要组件，少做多层 props 传递，避免为了抽象堆出更多代码。
- 前端业务数据需要浏览器本地持久化时，默认使用 `localforage`；`localStorage` 只用于极小的简单配置，不要用来保存业务列表、生成记录、图片、base64 或大 JSON。

## 画布 UI 规范

- 做 canvas 前端 UI 时必须遵循当前画布主题。
- 优先使用 `canvasThemes`、`useThemeStore` 或 Ant Design `ConfigProvider` token。
- 不要硬编码黑白、stone、slate 等颜色导致浅色/深色主题不一致。
- 新增画布按钮、弹窗、浮层时，尽量复用已有工具栏、节点面板、Modal 的视觉风格。
- 画布顶部工具栏和状态信息优先采用极简扁平风格：无边框、无阴影、无胶囊背景，融入整体背景，弱化按钮感，仅保留轻微 hover 反馈，保持简洁现代、低视觉重量。
- 图片节点尺寸逻辑要尊重原始比例，除非功能明确要求自由变形。
- 批量生成、多图展示、助手面板等画布交互要尽量简洁，不要占用过多画布空间。

## 文档规范

- README 保持简洁，只放项目介绍、核心功能、快速开始和文档入口。
- `docs/index.md` 放给 AI 使用的文档索引，不要再放到 `docs/content/docs/` 内容目录里。
- 详细功能介绍写到 `docs/content/docs/overview/features.mdx`。
- 后续待办写到 `docs/content/docs/progress/todo.mdx`。
- 已实现但还需要用户测试确认的事项写到 `docs/content/docs/progress/pending-test.mdx`。
- `docs/content/docs/progress/pending-test.mdx` 用来记录这个版本实际做了哪些可测试变更；`CHANGELOG.md` 的 `Unreleased` 只保留对这些变更的版本级归纳，避免逐条照搬实现细节。
- 每次 todo 事项完成后，先从 `docs/content/docs/progress/todo.mdx` 移到 `docs/content/docs/progress/pending-test.mdx`，不要直接写进正式功能说明；用户确认测试通过后再更新 `docs/content/docs/overview/features.mdx`。
- 每次任务完成前，都要根据实际变更检查并更新 `docs/content/docs/progress/todo.mdx` 和 `docs/content/docs/progress/pending-test.mdx`；如果功能或待办没有变化，也要确认无需修改。
- 接口响应规则写到 `docs/content/docs/backend/api-response.mdx`。
- 数据库结构写到 `docs/content/docs/backend/backend-database.mdx`。
- 文档不要写过期日期；除非用户明确要求记录具体时间。
- 站内「使用指南」（`/guide`，右上角书本图标，新标签页打开）的正文在 `web/src/pages/guide/guide.md`，面向站点用户，只讲图片模型的用法和参数含义。**改了图片模型的参数行为（比例、画质、背景、参考图上限、Midjourney 规则等）必须同步更新这份指南**，参数说明以代码实际发出的请求为准，不照抄模型官方文档。
- 指南里二级、三级标题的文字就是锚点 id（如 `/guide#背景`），改标题会让已有的深链接失效。

## 发版本流程

- 发版本时，先把 `CHANGELOG.md` 的 `Unreleased` 变更整理成新的版本记录，并保留空的 `Unreleased` 标题。
- 按当前版本号提升一个版本，更新根目录 `VERSION`。
- 将当前未提交的代码全部提交到 Git。
- 提交完成后，给当前提交打最新版本号对应的 tag，例如 `v0.0.5`。
- 发版本流程中不要执行编译、测试或构建，除非用户明确要求。

## 线上部署方式

线上站点 **不走 GitHub，也不走 Render**（`render.yaml` 的 `autoDeployTrigger` 是关的，`.github/workflows/docker-image.yml` 只在 `v*` tag 时构建镜像）。实际方式是**从本地用 wrangler 直传 Cloudflare Pages**，Pages 项目的 Git Provider 是 `No`。

| 项 | 值 |
| --- | --- |
| Pages 项目名 | `lehua-canvas` |
| 正式域名 | `canvas.lehua.chat`（另有 `lehua-canvas.pages.dev`） |
| Cloudflare 账号 ID | `<账号 ID>` |
| 部署目录 | `web/dist` |
| Functions | 仓库根目录 `functions/`（`image-proxy`、`prompt-source`、`uploads`、登录门禁），wrangler 自动打包 |

部署两步：

```bash
cd web && npm run build          # 产物在 web/dist
```

```bash
CLOUDFLARE_ACCOUNT_ID=<账号 ID> npx wrangler pages deploy web/dist --project-name lehua-canvas --branch main --commit-dirty=true
```

注意事项：

- **`CLOUDFLARE_ACCOUNT_ID` 不能省。** 缺了它 wrangler 会在"列出账号"这步失败，并误报成 `authentication may have expired / Try running wrangler login`，加上账号 ID 即可。
- **凭据现在走用户环境变量 `CLOUDFLARE_API_TOKEN`**（自定义 token，权限：Account 的 Cloudflare Pages:Edit、Workers R2 Storage:Edit、D1:Edit、Account Settings:Read，以及 User Details:Read）。wrangler 自己那套 OAuth 登录**已经失效**（refresh token 挂了，日志里是 `Token refresh failed`），别再照着 `~/.wrangler/config/default.toml` 里的 scopes 判断能做什么——环境变量里的 token 优先级更高，会直接覆盖 OAuth。
- `--commit-dirty=true` 表示部署与 git 状态无关，工作区脏也能发；本仓库是 fork，本地 main 与 `origin/main` 长期分叉，**推不推 GitHub 都不影响线上**。
- **部署命令返回后先等一两分钟再打开站点。** 头几秒新文件还没同步到所有节点，缺的脚本会被 Pages 默认的单页应用兜底回成网页，浏览器又按 `/assets/*` 的 `immutable` 记住，之后刷新仍报 `Failed to fetch dynamically imported module`。先用 curl 确认 `web/dist/assets` 里的文件在线上都不是 `text/html`，再开浏览器；已经中招的浏览器要清缓存，或对报错的地址执行 `fetch(url, { cache: "reload" })`。
- 代码备份在私有仓库 `createrive/lehua-canvas`（remote 名 `private`）；`origin` 是上游 `basketikun/infinite-canvas`，本地改动不往那里推。提交后用 `git push private main --tags` 备份。
- 验证是否发布成功：门禁开启后未登录 curl 拿到的是登录页，**比对产物 hash 那招已经失效**。改用 `curl -s https://canvas.lehua.chat/ | grep -o "<title>[^<]*</title>"`，出现 `登录 · 乐画` 说明新版本和门禁都上去了；要确认具体是哪次部署，查 Pages API 的 `latest_deployment.id`。

## 登录门禁

线上站点用 Pages Functions 中间件做访问门禁：名单里的人才能打开 `canvas.lehua.chat`，API Key 等配置仍然只存在各自浏览器里；服务端只保存生图工作台的生成记录（见「生图记录多端同步」）。

代码位置：

| 文件 | 作用 |
| --- | --- |
| `functions/_middleware.js` | 拦所有非静态请求，无有效会话就直接返回登录页 |
| `functions/api/auth/*` | 登录、登出、当前会话 |
| `functions/api/admin/users*` | 管理员的名单增删改（仅 admin 角色） |
| `functions-shared/*` | 会话签名、PBKDF2 口令哈希、D1 读写；**故意放在 `functions/` 外**，否则会被 Pages 当成路由 |
| `web/public/_routes.json` | 把 `/assets/*`、`/icons/*`、`/logo.svg` 排除在 Functions 之外 |
| `web/src/pages/admin` | 管理员的用户管理页（`/admin`） |

线上已配好（2026-09-05）：D1 库 `lehua-canvas-auth`，UUID `<D1 库 ID>`，APAC 区域，在 Pages 生产环境绑成 `DB`；`AUTH_SESSION_SECRET`、`ROOT_ADMIN_USER`、`ROOT_ADMIN_PASSWORD` 三个 Secret 都在生产环境。**preview 环境什么都没配**，所以非 main 分支发出来的 preview URL 是不设防的。

**开关就是 `AUTH_SESSION_SECRET`**：没配这个变量，中间件直接放行，本地 `bun run dev`、Docker、Render 都保持原样。

一次性配置（Cloudflare Dashboard）：

```bash
npx wrangler d1 create lehua-canvas-auth --location=apac
```

1. Pages 项目 → Settings → Bindings → D1 database，变量名必须是 `DB`，指向上面这个库；`users` 表首次访问时自动建，不用手动迁移。
2. Pages 项目 → Settings → Variables and Secrets，加 `AUTH_SESSION_SECRET`（随机串，建议 `openssl rand -base64 32`，存成 Secret）、`ROOT_ADMIN_USER`、`ROOT_ADMIN_PASSWORD`（应急管理员，存成 Secret）。可选 `AUTH_PBKDF2_ITERATIONS`。
3. **重新部署一次**，绑定和变量才会生效。这一步只在改绑定/改环境变量时需要；之后加人删人都在 `/admin` 页面点，即时生效，不用再发版。

注意事项：

- **应急管理员不进数据库**，界面上删不掉也停不了，专门用来防止把自己锁在外面；换它只能改环境变量并重新部署。
- 停用、改密、删除都是**下一个请求立刻生效**：中间件每次都回查 D1，改密时用 `password_changed_at` 作废更早签发的会话。时间戳统一用毫秒，秒级精度会漏掉"同一秒内改密"的旧会话。
- `_routes.json` 把静态资源排除在门禁外，是为了省 Functions 调用；代价是未登录也能下到 JS bundle（本项目本来就开源），但进不了站、拿不到任何数据。
- 登录防暴力破解：15 分钟内同一用户名错 5 次、或同一 IP（`CF-Connecting-IP`）错 20 次，返回 429 锁到窗口结束；先查锁再验密码。计数存 D1 `login_failures` 表（`id` 为 `user:<用户名>` / `ip:<IP>`、`count`、`window_start`，和 `users` 一起按需自建），登录成功只清用户名那一项。应急管理员同样计数，被人故意输错锁住时等 15 分钟即可。
- 口令哈希默认 PBKDF2-SHA256 **10000 轮**，是为了卡在 Workers 免费版 10ms CPU 预算内。升到付费版可以把 `AUTH_PBKDF2_ITERATIONS` 调高，哈希串自带轮数，老口令照样能验。
- 门禁只保护 Pages 这条线，Docker / Render / 本地 dev 都不经过 Functions，别把那几个入口开到公网。

本地调试（会用本地 D1，不碰线上数据）：

```bash
cd web && npm run build
```

```bash
npx wrangler pages dev web/dist --d1 DB=local-auth-db --binding AUTH_SESSION_SECRET=dev-secret ROOT_ADMIN_USER=root ROOT_ADMIN_PASSWORD=rootpass123 --port 8788
```

## 参考图图床（R2）

渠道的统一图像契约要求 `images[]` / `mask` 是公网 HTTPS 链接，gpt-image-2.5 起强制。本站的图只存在浏览器 IndexedDB 里，所以发请求前先把这一张写进 R2，换一个渠道服务端能匿名抓取的地址。

| 文件 | 作用 |
| --- | --- |
| `functions/api/uploads.js` | POST 原始二进制，按 SHA-256 内容寻址写入 R2，返回 `{ url }`；**要登录**，不是开放图床 |
| `functions/api/uploads/[key].js` | GET 读回图片，**免门禁**（渠道匿名抓取带不了 cookie），走 `caches.default` 边缘缓存 |
| `web/src/services/image-host.ts` | 前端 `toHostedImageUrl`，进程内按内容哈希缓存，失败一律回退 data URI |

一次性配置（Cloudflare Dashboard）：

1. 建 R2 桶 `lehua-canvas-uploads`，加一条生命周期规则：对象创建 **7 天**后删除。这些链接只是给渠道临时抓取用的，画布里的图始终以本地 IndexedDB 为准，过期不影响任何已有作品。
2. Pages 项目 → Settings → Bindings → R2 bucket，变量名 `UPLOADS` 指向该桶，生产和 preview 都加。
3. 重新部署一次才生效。

注意事项：

- **没绑 `UPLOADS` 就返回 501**，前端自动回退成 data URI，本地 dev、Docker、别人 fork 的静态部署都保持原样。也因此 **HTTPS 链接这条路径在本地跑不出来**（既没有 R2，`localhost` 渠道也抓不到），只能部署后在 `canvas.lehua.chat` 上验证。
- 可选 `R2_PUBLIC_BASE`：将来给桶挂了自定义域（如 `https://img.lehua.chat`）就填上，返回的链接自动改用它、不再经过 Function，代码不用动。
- key 是 SHA-256 所以猜不出来，但**拿到链接的人就能看到那张图**——这是"让渠道能抓取"的必要代价，配合 7 天清理接受它。

## 生图记录多端同步（D1 + R2）

同一账号在不同设备登录，生图工作台的生成记录自动互通。**只同步生图工作台**；画布、我的素材、视频记录和所有配置（含 API Key）都不同步。

| 文件 | 作用 |
| --- | --- |
| `functions/api/sync/image-logs.js` | 记录的增量拉取（GET，游标是 `updated_at` + `id`）和推送 / 删除（POST），存 D1 `image_logs` 表 |
| `functions/api/sync/[kind]/[key].js` | 原图（`img`）、预览图（`preview`，长边 2560）和缩略图（`thumb`，长边 512）的读写，存 R2；**要登录**，对象路径里的用户名一律取自会话 |
| `web/src/pages/image/image-log-sync.ts` | 推送队列、断点补传、增量拉取、缩略图生成、本机原图 / 云端缩略图的解析 |
| `web/src/services/api/image-sync.ts` | 上面两个接口的请求封装 |

数据流：

- 生成设备：出图、显示、存本机 IndexedDB 和以前完全一样，本机显示从不依赖 R2。记录进入"成功 / 失败"后，后台依次上传缩略图（长边 512px WebP，直接用本机 `image_thumbs` 里列表小图那份）、预览图（长边 2560px WebP）、原图、记录，图全部传完才写记录。"生成中"的记录不推，否则别的设备会用自己的渠道去轮询这个任务。
- 上传中断（关页面、断网）的记录在 IndexedDB `image_log_sync` 里留 `log:<id>` 标记，下次打开页面补传；删除同理用 `delete:<id>`。
- 其他设备：打开生图工作台、切回标签页、点「记录」按钮时增量拉取，没有定时轮询。记录列表小图和参考图托盘用缩略图；结果网格和点开的大图 3 天内用预览图，之后退到缩略图；只有下载、加入参考图、添加到素材才取原图，取回后存进本机 IndexedDB。用同步来的记录再次生成时，参考图在发请求前换回原图。
- 删除全端生效：D1 只打 `deleted` 标记不删行，已删除的记录不会被补传复活；拉到删除标记的设备会连本机原图一起删。
- 只同步功能上线之后新产生的记录，旧记录不回传。

D1 表 `image_logs`（首次访问时自动建表，和 `users` 同一个库）：

| 字段 | 说明 |
| --- | --- |
| `username` + `id` | 联合主键，`id` 就是前端生成记录的 id |
| `data` | 记录 JSON（`serializeLog` 之后的，不含图片本身）；删除后清空 |
| `deleted` | 1 表示已删除 |
| `updated_at` | 服务端写入时间（毫秒），既是拉取游标，也是前端推算云端原图 / 缩略图是否过期的起点 |

线上已配好：桶 `lehua-canvas-sync`（APAC），生命周期规则 `img-3d` / `preview-3d` / `thumb-30d`，Pages 生产环境已绑 `SYNC`；Pages 的 preview 环境没绑，preview URL 上同步不开启。

一次性配置（Dashboard 或用带 R2 权限的 API Token 调 R2 / Pages API 均可）：

1. 建 R2 桶 `lehua-canvas-sync`，加三条按前缀的生命周期规则：`img/`、`preview/` 对象创建 **3 天**后删除，`thumb/` **30 天**后删除。用 API 改规则是整体覆盖（PUT），要先读出现有规则再追加。**不要和 `UPLOADS` 共用桶**：那个桶整桶 7 天过期，读接口还免登录。
2. Pages 项目 → Settings → Bindings → R2 bucket，变量名 `SYNC` 指向该桶（生产环境；D1 的 `DB` 已经绑过）。
3. 重新部署一次才生效。

注意事项：

- 开关是登录门禁 + `DB` + `SYNC`：`/api/auth/session` 返回 `sync: true` 前端才启用。本地 dev、Docker、未绑 `SYNC` 的部署行为和以前一样，也因此这条链路只能部署后在 `canvas.lehua.chat` 上验证。
- 前端的 3 天 / 30 天写在 `image-log-sync.ts` 的 `ORIGINAL_TTL_MS`（原图和预览图共用）/ `THUMB_TTL_MS`。**改桶上的生命周期规则时必须同步改这两个常量**，否则界面上的"原图已过期"和实际不符。
- 管理员在 R2 / D1 后台能看到所有人的记录和图。`/admin` 删除用户不会清掉他的 `image_logs`，之后再建同名用户会继承这些记录（图片到期后自然清空）。

## 体验账号（作品演示）

给演示用的免配置入口：打开体验链接 `/demo/<口令>` 自动登录，渠道和模型就是管理员本机的配置，**Key 不进浏览器**，所有 AI 请求由本站代发。

| 文件 | 作用 |
| --- | --- |
| `functions/demo/[token].js` | 体验链接：口令对上就签 `role: "demo"` 的会话并跳到首页，带 `?to=case` 跳到案例页；中间件对 `/demo/*` 放行 |
| `functions/api/relay/[[path]].js` | 代发：只认体验会话，`/api/relay/<中转站域名><原路径>` 转发到该域名，把请求头里的占位 Key（渠道 id）换成真 Key |
| `functions/api/admin/demo.js` | 管理员读取 / 保存 / 换链接 / 停用；GET 不回传 Key |
| `functions/api/auth/session.js` | 体验会话返回 `demo`：Base URL 换成 `/api/relay/...`、Key 换成渠道 id，`sync: false` |
| `web/src/pages/admin/components/demo-account-card.tsx` | `/admin` 里的「体验账号」：照搬本机渠道和模型选择，每条渠道可填体验专用 Key |
| `functions/api/sync/demo-logs.js` | 体验示例记录：GET 体验会话和管理员可读，PUT（设为示例）/ DELETE（取消）只认管理员 |
| `functions/api/sync/[kind]/[key].js` | 体验会话只能读 `demo/<kind>/<key>`；管理员带 `?demo=1` 写入这一份 |
| `functions/api/sync/demo-canvas.js` | 体验示例画布：GET 体验会话和管理员可读，PUT（设为 / 更新）/ DELETE（取消）只认管理员；JSON 原样存取不解析 |
| `web/src/lib/canvas/demo-canvas.ts` | 示例画布的发布（压图、上传、写 JSON）和访客导入；画布菜单入口在 `pages/canvas/use-demo-canvas-menu.tsx` |

D1 表 `demo_account`（和 `users` 同库，按需自建）只有一行：`token`（体验链接口令）、`config`（渠道 JSON，含真 Key，以及各类模型的可选列表和当前选择）、`token_changed_at`（换链接时间，早于它签发的体验会话作废）、`updated_at`。

体验示例：管理员在生图工作台点开自己的一条记录，结果区右上角「设为体验示例 / 取消体验示例」（只有开了同步的管理员看得到），列表里示例记录带「示例」标签。设为示例时从本机 IndexedDB 把结果图和参考图的原图、预览图（长边 2560）、缩略图（长边 512）传到 `SYNC` 桶的 `demo/img/`、`demo/preview/`、`demo/thumb/`，再写记录；别的设备同步来、本机没原图的，先从云端 `img/` 取回，已过 3 天就报错，到生成它的设备上设。体验会话打开生图工作台时取全量示例并进记录列表，结果网格是预览图、不显示「原图已过期」，下载、加入参考图、再次生成时取 `demo/img/` 原图。

D1 表 `demo_logs`（和 `users` 同库，按需自建）：`id`（就是管理员那条记录的 id，主键）、`data`（记录 JSON，`serializeLog` 之后的，不含图片）、`updated_at`（毫秒，前端当作 `syncedAt` 用）。取消示例直接删行，不打删除标记。

示例画布：管理员在画布左上角菜单里点「设为体验示例画布」（只有开了同步的管理员看得到；已是示例的画布显示「更新 / 取消体验示例画布」），同一时间只有一份，设别的画布就是替换。发布时把画布引用的图逐张压到长边 2560（webp，和示例记录的预览图同一尺寸、同一路径）传到 `SYNC` 桶的 `demo/preview/`，确认框先报张数和总大小；图传完再写 `demo/canvas.json`：`sourceId`（管理员本机画布 id）、`title`、`updatedAt`（前端写的毫秒，当版本号）、`bytes`、`images`（storageKey 列表）、`project`（只有节点、连线、视口、背景、图片信息开关，**不含 chatSessions**）。体验链接一律落首页（首页是访客看到的第一屏）；体验会话点首页「开始创作」进 `/canvas?mode=demo`，画布库把示例导入成「示例：<标题>」再打开，没有示例画布就留在画布库；直接打开画布库 `/canvas` 也会导入，但不跳走，示例只出现在列表里，访客随时能回到画布库。`/admin` 体验账号卡片显示示例画布名称、大小、更新时间，也能取消。

注意事项（示例画布）：

- **导入时本机已有的图不覆盖**：管理员在自己浏览器里打开体验链接，副本和原画布共用同一批 storageKey，原画布的原图不会被换成压缩版；副本是新 id，改它不动原画布。
- 本机 localforage 仓库 `demo_canvas` 的 `imported` 记着导入过的 `{ version, projectId }`：同一版本、副本还在就直接打开，不重复导入；管理员更新后版本变了，删掉旧副本、导入新版本（访客在旧副本上的改动丢弃），再清一次没人用的图。访客自己删了副本，下次进画布库或点「开始创作」会重新导入。
- 只发布图片，视频、音频不带过去（`[kind]/[key].js` 只收图片），确认框会提示数量。
- 访客在示例画布上接着生成：节点里的模型值是 `渠道id::模型名`，体验配置沿用管理员的渠道 id，请求照常走 `/api/relay`。管理员删了重建过渠道（id 变了）的话，要先在画布里重选模型、点「更新渠道」，再更新示例画布。
- 取消只删 `demo/canvas.json`，`demo/preview/` 下的图留着（可能被示例记录共用）。

注意事项：

- **代发路径里保留中转站域名是故意的**：前端按 `baseUrl.includes("cangyuansuanli.cn")` / `eaheng.com` 分流，模型下拉的分家标签也从 `/api/relay/<域名>` 取域名（`model-picker.tsx` 的 `baseUrlHost`）。新增按域名判断的逻辑时要让代发地址也能认出来。
- 代发只发往该渠道自己的域名（路径里的域名必须等于渠道 Base URL 的域名），防止被改路径把真 Key 带到别的地址。请求和响应原样流过、不解析，不占 Workers CPU。
- 前端的体验配置**只放内存不落盘**（`use-config-store.ts` 的 `persistPaused`）：在自己电脑上点体验链接，本机原来的渠道和 Key 不会被覆盖；退出体验账号刷新后恢复。
- 体验账号不同步生图记录：会话返回 `sync: false`，`/api/sync/image-logs` 拒绝体验会话，图片接口也只让它读 `demo/` 下的示例图，否则所有访客共用一份记录、谁都能删光。访客自己生成的记录照旧只存本机。
- 体验示例**不写进本机 IndexedDB 记录库**，每次打开页面从服务端取（只有几条）：管理员在自己浏览器里打开体验链接时，示例不会覆盖或混进本机同 id 的记录。访客删除示例只在本机 `image_log_sync` 里记 `hidden:<id>`，换个浏览器或无痕窗口照样能看到。
- **`demo/` 前缀故意不在桶的生命周期规则里**，示例图不过期；前端按 `demo` 标记跳过 `ORIGINAL_TTL_MS` / `THUMB_TTL_MS` 的过期判断。改生命周期规则时不要加一条覆盖整桶的规则。取消示例不删 R2 里的图（同一张图可能被别的示例当参考图用），留着也只有几张；要清理就到 R2 后台删 `demo/` 下的对象。
- 管理员删除一条已是示例的记录时，示例一并取消，免得留下界面上再也管不到的示例。
- 每日额度在中转站后台给体验 Key 设置，本站不另外计数。保存时没填体验 Key 的新渠道会用管理员本机的 Key，那条渠道就不受额度限制。
- 管理员本机的渠道或模型改了之后，要在 `/admin` 点「更新渠道」，体验账号才会看到；体验浏览器刷新一次即生效。

## 科研汇报案例（`/case`）

案例页：把一份真实的硕士课题开题汇报做成五页带图的幻灯片，演示汇报配图怎么做，面向第一次来的访客。入口是右上角使用指南左边的图标，或者体验链接加 `?to=case`。

| 文件 | 作用 |
| --- | --- |
| `web/src/pages/case/index.tsx` | 页面文案、改稿记录、目录锚点（`#start`、`#legend`、`#page-1` 到 `#page-5`、`#method`、`#canvas`） |
| `web/src/pages/case/slides.tsx` | 五页幻灯片，用 HTML 排版，尺寸全用 `cqw`，放大缩小版式不变；幻灯片是「纸」，颜色写死、不跟主题走 |
| `web/src/pages/case/prompts.ts` | 每张图真正用过的画面描述 |
| `web/src/pages/case/images/` | 压缩后的 webp，原图不进仓库 |

注意事项：

- **课题还没发表，页面和示例画布都是公开的**：只讲概念，不写未公开的研究内容。要加内容先问用户，具体边界见本机的 `AGENTS.local.md`。
- **改稿记录必须是真的**：画面描述、模型、第几版、为什么不用，都照实际出图过程写；重新出过图就一起改。
- 图上的文字、箭头、曲线都是 HTML / SVG 画的，不是 AI 画的；示意图标「示意」，研究假设标「待检验」，界面原型标「示例数据」。
- 案例页写了示例画布的名字「示例：创新联合体韧性汇报」。画布改名、换成别的画布或取消示例时，案例页 `#canvas` 那一段要一起改；画布里的文案和画面描述要和 `index.tsx`、`prompts.ts` 一致。
- 「打开示例画布」只对体验账号和管理员显示，普通成员取不到示例画布；本地 dev 没有会话接口，这个按钮进的是画布库。

## 项目注意事项

- 站点品牌名是「乐画」（英文 Lehua），口号「把想法画出来」。界面、分享卡片（`web/index.html` 和 `functions-shared/login-page.js` 两处要一起改）、分享图（`scripts/build-og-image.py` 生成 `web/public/og.png`）、首页宣传片（`pages/home/promo/`）里不要再出现「无限画布」/ Infinite Canvas 当名字用；「画布」只当功能名。`infinite-canvas` 作为 localforage 库名、存储键、导出文件的 `app` 标识保留不改，改了会读不到本机已有数据。
- 当前画布项目和“我的素材”主要保存在浏览器本地，不要在文档中误写成已支持云同步。
- 当前 AI API Key 存在浏览器本地，并由前端直接请求 OpenAI 兼容接口；涉及安全说明时要写清楚。例外有两个：体验账号的 Key 存在服务端 D1，请求经 `/api/relay` 代发；龙虾（`api.longxiadev.store`）不放行浏览器跨域，所有人的龙虾请求都经 `/api/relay` 转发，Key 随请求经过本站、不保存。
- 再遇到不放行浏览器跨域的渠道（`OPTIONS` 预检 403、没有 `Access-Control-Allow-Origin`）时，要同时改三处：`use-config-store.ts` 的 `buildApiUrl` 地址改写、`functions/api/relay/[[path]].js` 的 `PASS_THROUGH_HOSTS`、`web/vite.config.ts` 的 dev proxy。对方开了跨域就把这三处删掉，改回直连。
- 登录门禁只决定谁能进站，不保存任何用户设置；跟着账号走的只有生图工作台的生成记录，文档里不要写成"账号系统"或暗示配置、画布、素材会跟着账号走。体验账号的渠道配置是管理员统一设置的，不是用户设置。
- Docker 静态资源路径目前仍是待办项，文档中不要过度承诺生产部署已经完全验证。
