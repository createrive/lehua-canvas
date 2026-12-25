# 文档站

用 Next.js 和 [Fumadocs](https://fumadocs.dev) 搭建，正文在 `content/docs/`，更新日志直接读仓库根目录的 `CHANGELOG.md`。

```bash
cd docs
npm install
npm run dev
```

构建并启动：

```bash
npm run build
npm start
```

也可以用 Docker，启动后访问 3001 端口：

```bash
docker compose up -d --build
```
