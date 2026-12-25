import { createSessionToken, findDemo, isGateEnabled, sessionCookie, timingSafeEqual } from "../../functions-shared/auth.js";

// 体验链接：口令对上就签一个体验会话，直接进站，不用输账号密码。默认进首页，带 ?to=case 直接打开科研汇报案例。
export async function onRequestGet({ request, env, params }) {
    const demo = isGateEnabled(env) && env.DB ? await findDemo(env).catch(() => null) : null;
    if (!demo || !timingSafeEqual(String(params.token), demo.token)) {
        return new Response("体验链接已失效，请向作者索取新的链接。", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    }
    const token = await createSessionToken(env, { username: "demo", role: "demo" });
    const location = new URL(request.url).searchParams.get("to") === "case" ? "/case" : "/";
    return new Response(null, { status: 302, headers: { location, "cache-control": "no-store", "set-cookie": sessionCookie(token, request) } });
}
