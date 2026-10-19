import { createSessionToken, findDemo, isGateEnabled, sessionCookie, timingSafeEqual } from "../../functions-shared/auth.js";

// 体验链接：口令对上就签一个体验会话，直接进站，不用输账号密码。
// 管理员设了示例画布就直接进画布：前端把它导入到访客自己的浏览器再打开，见 web/src/lib/canvas/demo-canvas.ts。
export async function onRequestGet({ request, env, params }) {
    const demo = isGateEnabled(env) && env.DB ? await findDemo(env).catch(() => null) : null;
    if (!demo || !timingSafeEqual(String(params.token), demo.token)) {
        return new Response("体验链接已失效，请向作者索取新的链接。", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    }
    const token = await createSessionToken(env, { username: "demo", role: "demo" });
    const canvas = await env.SYNC?.head("demo/canvas.json").catch(() => null);
    return new Response(null, { status: 302, headers: { location: canvas ? "/canvas?mode=demo" : "/", "cache-control": "no-store", "set-cookie": sessionCookie(token, request) } });
}
