# 参与开发

欢迎提 Issue 和 Pull Request。安全漏洞请不要公开提，见 [SECURITY.md](SECURITY.md)。

## 本地开发

需要 Node.js 22.13 以上。

```bash
cd web
npm install
npm run dev
```

| 命令 | 作用 |
| --- | --- |
| `npm test` | 跑测试 |
| `npm run format` | 统一代码格式 |
| `npm run lint` | 静态检查 |
| `npm run build` | 检查类型并构建 |

`npm run dev` 只启动前端。要连着登录、同步这些接口一起调，先构建，再按 [AGENTS.md](AGENTS.md#登录门禁) 里的命令用 wrangler 启动。

## 提交代码

1. 从 `main` 拉一个分支，一个 PR 只做一件事。
2. 目录划分和写法见 [AGENTS.md](AGENTS.md)。
3. 改了接口或发给模型的请求参数，要补上对应的测试；改了功能，在 `CHANGELOG.md` 的 `Unreleased` 里加一条。
4. 提交说明用 `类型(范围): 改了什么` 的格式，例如 `fix(canvas): keep everything outside the mask untouched`。
5. 推送前先跑 `npm run format:check`、`npm run lint`、`npm test` 和 `npm run build`，CI 会再跑一遍。

提交的代码按 [AGPL-3.0](LICENSE) 发布。
