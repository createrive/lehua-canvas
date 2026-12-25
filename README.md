# 乐画

**把汇报里讲不清的那一页，变成听众一眼能看懂的图。**

![示例画布：每一行是一页汇报，从左到右是汇报原文、画面描述和出图](docs/public/canvas.webp)

乐画是一个 AI 生图工作台，我和同学用它做汇报插图、界面原型图和活动海报。

图像模型很少一次画对，还常常改一处、变一片。所以乐画的重点是让同一个场景能反复改，每次只动该动的地方。

## 一个例子：从汇报原文到插图

这是一份真实的硕士课题开题汇报。讲核心概念的那一页 PPT 有 324 个字，要讲清三个抽象概念，发言稿只留了 37 秒。

**1. 找出讲不清的那段原文**

> 创新联合体受到冲击时抵御功能损失、恢复合作活动、调整合作结构的能力，包括抵御、恢复和适应三个维度。

**2. 写一句听众要明白什么**

韧性不是不受伤，而是没有全垮、能接上、还能换一种结构。

**3. 把抽象词换成看得见的东西**

一座平台是一家单位，桥是合作关系，中间最大的平台是枢纽。灯亮着，说明合作在进行。

**4. 先画一张底图，后面都从它改**

| 平时 | 抵御：枢纽停了，外围还在转 |
| :-: | :-: |
| ![七座平台由桥连成一片，灯全亮着](web/src/pages/case/images/network.webp) | ![中央平台熄灯，外围六座平台仍亮着灯](web/src/pages/case/images/resist.webp) |
| **恢复：原来的成员之间新建合作** | **适应：新伙伴加入** |
| ![外围平台之间多了两座新桥](web/src/pages/case/images/recover.webp) | ![左下角和右下角各多了一座新平台](web/src/pages/case/images/adapt.webp) |

「抵御」这张是在底图上圈出中央平台和六座主桥，画面描述是：

> 中央平台停止运转：大楼熄灯，整体变成灰色。连到中央的六座桥，有五座从中间断开，断口清楚可见；只有 6 点方向的一座还在，但光带变暗。外围平台和它们之间的桥保持原样，灯光照常亮着。

**5. 画错了，先改图，再改产品**

「抵御」第五次才定稿。其中一次，我只圈了中央平台和主桥，外围却跟着熄了灯，意思正好反了：

| 没圈的外围也熄灯了 | 定稿：外围照常亮着 |
| :-: | :-: |
| <img src="web/src/pages/case/images/draft-spill.webp" width="400" alt="改坏的一版：七座平台全部熄灯"> | <img src="web/src/pages/case/images/resist.webp" width="400" alt="定稿：只有中央平台熄灯"> |

原因是模型每次都会把整张图重画一遍，圈选对它只是提示。所以我改了网站：出图后，没圈的地方自动换回原图；不支持局部编辑的模型，不再出现在列表里。

五页汇报的完整过程在案例页：每张图的原文、画面描述、所用模型和废稿都留着。按下面的步骤跑起来就能看。

## 跑起来

需要 Node.js 20.19 以上（22 系列需要 22.12 以上）。

```bash
git clone https://github.com/createrive/lehua-canvas.git
cd lehua-canvas/web
npm install
npm run dev
```

- **看案例**：打开 <http://localhost:3000/case>，不需要 API Key。
- **自己生图**：点右上角的「配置」，填 OpenAI 兼容接口的 Base URL 和 API Key，再拉取模型。Key 只存在你自己的浏览器里。
- **线上版**：<https://canvas.lehua.chat> 需要账号才能进，体验链接单独提供。

## 我做的部分

- **局部编辑只改圈过的地方**：出图后把没圈的部分换回原图，只在边缘留一圈很窄的过渡。（[代码](web/src/services/api/image.ts)）
- **多家图像模型的接入和参数适配**：接了 gpt-image、Gemini（nano-banana）和 Midjourney，分属几家渠道，同名模型的参数也不一样。面板只显示当前模型支持的比例、画质和分辨率，请求也只带它认的字段。（[代码](web/src/services/api/image.ts)）
- **刷新、断网不丢图**：生成中的任务会存下来，重新打开页面接着取，不用再出一次；一次性返回结果的渠道除外。（[代码](web/src/services/api/task-polling.ts)）
- **生图记录多端同步**：换一台设备登录也能看到自己的记录，云端原图留 3 天、缩略图留 30 天。（[代码](functions/api/sync)）
- **登录门禁和体验账号**：名单里的人才能进站；体验链接打开就能用，请求由服务端代发，Key 不进浏览器。（[门禁](functions/_middleware.js)、[代发](functions/api/relay)）
- **使用指南和汇报案例**：`/guide` 按模型讲清每个参数的含义，`/case` 是上面例子的完整版。（[指南](web/src/pages/guide)、[案例](web/src/pages/case)）

前端用 Vite、React、TypeScript、Ant Design 和 Tailwind，服务端用 Cloudflare Pages Functions、D1 和 R2。代码用 AI Coding 工具完成，给 AI 的开发约定写在 [AGENTS.md](AGENTS.md)。

更多说明：[功能介绍](docs/content/docs/overview/features.mdx)、[更新日志](CHANGELOG.md)。

## 还没做好的

- 从汇报原文到画面描述还要自己写，这是下一步最想解决的。
- 长短边超过 3:1 的图，局部编辑后没圈的地方换不回原图，要先裁剪。
- 画布和素材只存在浏览器本地，换设备要自己配置 WebDAV 同步。

## 许可证

基于 basketikun 的 infinite-canvas 二次开发（2026 年 7 月起），遵循 [AGPL-3.0](LICENSE)。
