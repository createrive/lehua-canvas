// 未登录时由中间件直接返回的登录页。前端 bundle 此时还没被放行，
// 所以这里是一份不依赖任何外部资源的自包含 HTML。

export function loginPage() {
    return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>登录 · 无限画布</title>
<link rel="icon" href="/logo.svg" />
<meta name="robots" content="noindex" />
<!-- 门禁会用这一页替掉 index.html，社交平台抓到的也是它，所以分享卡片的元信息必须写在这里。 -->
<meta property="og:type" content="website" />
<meta property="og:site_name" content="无限画布" />
<meta property="og:url" content="https://canvas.lehua.chat/" />
<meta property="og:title" content="无限画布 · 让想象力突破边界" />
<meta property="og:description" content="开源 AI 图片创作工作台：在无限画布中生成、连接和重组图片、文字与图形，让创作从单次生成变成连续推演。" />
<meta property="og:image" content="https://canvas.lehua.chat/og.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:locale" content="zh_CN" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="无限画布 · 让想象力突破边界" />
<meta name="twitter:description" content="开源 AI 图片创作工作台：在无限画布中生成、连接和重组图片、文字与图形，让创作从单次生成变成连续推演。" />
<meta name="twitter:image" content="https://canvas.lehua.chat/og.png" />
<style>
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
body {
    margin: 0; min-height: 100dvh; display: flex; align-items: center; justify-content: center; padding: 24px;
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
    background: #fafaf9; color: #1c1917;
    background-image: radial-gradient(#e5e7eb 1px, transparent 1px); background-size: 16px 16px;
}
.card { width: 100%; max-width: 360px; }
.brand { display: flex; align-items: center; gap: 8px; margin-bottom: 28px; font-size: 16px; font-weight: 500; }
.brand span.mark { width: 20px; height: 20px; background: currentColor; -webkit-mask: url(/logo.svg) center / contain no-repeat; mask: url(/logo.svg) center / contain no-repeat; }
h1 { margin: 0 0 6px; font-size: 22px; font-weight: 600; letter-spacing: -0.01em; }
p.hint { margin: 0 0 24px; font-size: 13px; line-height: 1.6; color: #78716c; }
label { display: block; margin-bottom: 6px; font-size: 13px; color: #57534e; }
input {
    width: 100%; height: 40px; padding: 0 12px; margin-bottom: 16px; font-size: 14px; font-family: inherit;
    color: inherit; background: #fff; border: 1px solid #e7e5e4; border-radius: 8px; outline: none; transition: border-color .15s;
}
input:focus { border-color: #1c1917; }
button {
    width: 100%; height: 40px; font-size: 14px; font-weight: 500; font-family: inherit; color: #fff; background: #1c1917;
    border: 0; border-radius: 8px; cursor: pointer; transition: background .15s;
}
button:hover:not(:disabled) { background: #44403c; }
button:disabled { opacity: .6; cursor: default; }
.error { min-height: 20px; margin: 12px 0 0; font-size: 13px; color: #dc2626; text-align: center; }
@media (prefers-color-scheme: dark) {
    body { background: #0c0a09; color: #f5f5f4; background-image: radial-gradient(rgba(245,245,244,.16) 1px, transparent 1px); }
    p.hint { color: #a8a29e; }
    label { color: #a8a29e; }
    input { background: #1c1917; border-color: #292524; }
    input:focus { border-color: #d6d3d1; }
    button { background: #f5f5f4; color: #1c1917; }
    button:hover:not(:disabled) { background: #d6d3d1; }
    .error { color: #f87171; }
}
</style>
</head>
<body>
<main class="card">
    <div class="brand"><span class="mark"></span>无限画布</div>
    <h1>登录</h1>
    <p class="hint">这是一个受邀访问的站点，请使用管理员分配的账号登录。API Key 等配置仍保存在你自己的浏览器里。</p>
    <form id="form" autocomplete="off">
        <label for="username">用户名</label>
        <input id="username" name="username" type="text" autocapitalize="none" autocorrect="off" spellcheck="false" required />
        <label for="password">密码</label>
        <input id="password" name="password" type="password" required />
        <button id="submit" type="submit">登录</button>
        <p class="error" id="error"></p>
    </form>
</main>
<script>
const form = document.getElementById("form");
const submit = document.getElementById("submit");
const error = document.getElementById("error");
form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    submit.disabled = true;
    submit.textContent = "登录中…";
    try {
        const response = await fetch("/api/auth/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                username: document.getElementById("username").value.trim(),
                password: document.getElementById("password").value,
            }),
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok) {
            window.location.reload();
            return;
        }
        error.textContent = result.error || "登录失败，请重试";
    } catch {
        error.textContent = "网络异常，请重试";
    }
    submit.disabled = false;
    submit.textContent = "登录";
});
</script>
</body>
</html>`;
}
