# 乐画

[![CI](https://github.com/createrive/lehua-canvas/actions/workflows/ci.yml/badge.svg)](https://github.com/createrive/lehua-canvas/actions/workflows/ci.yml)

AI 生图工作台。写一句描述就能出图，再把结果摆上画布，对比方案、局部修改、接着迭代。

![乐画的画布](docs/public/canvas.webp)

## 功能

- **生图工作台**：文生图、图生图，可选模型、宽高比、分辨率、画质和透明背景，自动保存生成记录
- **画布**：文本、图片、视频、音频和生成配置都是节点，连起来就是一条出图流程
- **局部编辑**：涂出要改的地方，写一句要求，没涂的部分保持原样
- **多模型、多渠道**：支持 OpenAI 兼容格式和 Gemini 格式的接口，可以同时配置多个渠道
- **视频创作台**：用文字、参考图或参考视频生成视频
- **提示词库和素材**：查找现成的提示词，把常用的文字和图片存进「我的素材」，生成时直接选用
- **本地 Agent**：让本机的 Codex 或 Claude Code 操作画布
- **数据在本地**：API Key、画布和素材默认只存在浏览器里，可以用 WebDAV 同步画布和素材

## 环境要求

- Node.js 22.13 以上
- 图像模型接口的 Base URL 和 API Key（OpenAI 兼容格式或 Gemini 格式）。没有 Key 也能启动，只是不能生成

## 安装和启动

```bash
git clone https://github.com/createrive/lehua-canvas.git
cd lehua-canvas/web
npm install
npm run dev
```

启动后打开 <http://localhost:3000>。端口被占用时会自动换一个，以终端里显示的地址为准。

## 使用

### 1. 配置模型

1. 点右上角的「配置」，在「渠道」里填 Base URL 和 API Key。
2. 点「拉取模型」，读取这个渠道的模型列表。
3. 切到「模型」，在可选项里选上要用的模型，设好默认生图模型，点「完成」。

![配置渠道](docs/public/config.webp)

### 2. 生成图片

打开「生图工作台」，写提示词，按需上传参考图，选好模型、宽高比和分辨率，点「开始生成」。

### 3. 在画布里继续改

打开「我的画布」，新建一个画布：

- 双击空白处添加节点，或者直接把图片拖进来。
- 在文本节点里写好描述，点「生图」，右侧会自动建好生成配置并开始出图。
- 鼠标移到图片上，点「局部编辑」，涂出要改的地方，写修改要求，点「AI 修改」。

![局部编辑](docs/public/mask-edit.webp)

每个模型的参数怎么选，看站内的使用指南（右上角的书本图标）。

## 部署

### 静态站点

```bash
cd web
npm run build
```

产物在 `web/dist`，可以放到任何静态托管上。这是单页应用，要把找不到的路径都指向 `index.html`。

### Docker

在仓库根目录运行，启动后访问 3000 端口：

```bash
docker compose up -d --build
```

### Cloudflare Pages

登录、多端同步和体验账号要用到 `functions/` 里的接口，需要部署到 Cloudflare Pages。先构建前端，再在仓库根目录运行：

```bash
npx wrangler pages deploy web/dist --project-name <项目名>
```

这些功能靠下面的变量和绑定开启，都是可选的：

| 名称 | 类型 | 作用 |
| --- | --- | --- |
| `AUTH_SESSION_SECRET` | 密钥 | 随机字符串，设置后访问站点需要登录 |
| `ROOT_ADMIN_USER`、`ROOT_ADMIN_PASSWORD` | 密钥 | 管理员账号，登录后在 `/admin` 添加用户 |
| `DB` | D1 数据库 | 存用户和生成记录，数据表自动创建 |
| `UPLOADS` | R2 存储桶 | 临时存放参考图，供模型接口读取 |
| `SYNC` | R2 存储桶 | 多端同步生图记录 |

详细配置步骤见 [AGENTS.md](AGENTS.md#登录门禁)。

## 常见问题

**生成时提示跨域（CORS）错误**

请求由浏览器直接发给模型接口，接口必须允许跨域访问。遇到这个错误，换一个允许跨域的渠道。

**换了浏览器或电脑，画布不见了**

画布和素材存在原来那个浏览器里。可以在「配置」的「WebDAV」里设置同步，或者把画布导出成文件，再到新的浏览器里导入。

## 项目结构

```text
web/                前端，Vite + React + TypeScript；测试在 web/tests/
functions/          Cloudflare Pages Functions：登录、图床、同步、请求转发
functions-shared/   Functions 共用的代码
canvas-agent/       本地 Agent
docs/               文档站
scripts/            首页图片、分享图和宣传片的制作脚本
```

## 开发

在 `web` 目录运行：

```bash
npm test                # 跑测试
npm run format:check    # 检查格式
npm run lint            # 静态检查
npm run build           # 检查类型并构建
```

提交代码前先看[参与开发](CONTRIBUTING.md)。

## 文档

- [功能介绍](docs/content/docs/overview/features.mdx)
- [画布操作手册](docs/content/docs/canvas/canvas-node-manual.mdx)
- [画布快捷键](docs/content/docs/canvas/canvas-shortcuts.mdx)
- [本地 Agent](canvas-agent/README.md)
- [更新日志](CHANGELOG.md)

## 许可证

基于 basketikun 的 infinite-canvas 二次开发（2026 年 7 月起，改动见[更新日志](CHANGELOG.md)），遵循 [AGPL-3.0](LICENSE)。
