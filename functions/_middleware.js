import { clearedSessionCookie, isGateEnabled, json, resolveSession } from "../functions-shared/auth.js";
import { loginPage } from "../functions-shared/login-page.js";

// 登录本身不能被门禁挡住，其余路径一律要有效会话。
const PUBLIC_PATHS = new Set(["/api/auth/login", "/api/auth/logout"]);

export async function onRequest(context) {
    const { request, env, next, data } = context;
    if (!isGateEnabled(env)) return next();

    const { pathname } = new URL(request.url);
    // 体验链接本身就是登录入口，口令对不对由 functions/demo/[token].js 判断。
    if (PUBLIC_PATHS.has(pathname) || pathname.startsWith("/demo/")) return next();
    // 参考图要交给中转站服务端匿名抓取，读取必须免门禁；写入的 /api/uploads 没有尾斜杠，仍要登录。
    if (request.method === "GET" && pathname.startsWith("/api/uploads/")) return next();

    const session = await resolveSession(request, env);
    if (session) {
        data.session = session;
        return next();
    }

    // 会话失效时顺手清掉旧 cookie，避免浏览器一直带着无效凭证。
    if (pathname.startsWith("/api/")) {
        return json({ error: "未登录或登录已失效" }, 401, { "set-cookie": clearedSessionCookie(request) });
    }
    return new Response(loginPage(), {
        status: 200,
        headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
            "set-cookie": clearedSessionCookie(request),
        },
    });
}
