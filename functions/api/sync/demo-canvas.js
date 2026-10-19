import { json } from "../../../functions-shared/auth.js";

// 体验示例画布：管理员把本机的一个画布发给所有体验会话，同一时间只有一份，再设一次就是覆盖。
// 存成 SYNC 桶里不过期的 demo/canvas.json（节点、连线、视口、背景，不含画布助手的对话），图在 demo/preview/ 下，见 [kind]/[key].js。
// 版本号 updatedAt 由前端写进 JSON，这里原样存取、不解析，免得大画布吃满 Workers 的 CPU 预算。
const OBJECT_KEY = "demo/canvas.json";

function guard({ env, data }, roles) {
    if (!env.SYNC || !roles.includes(data.session?.role)) return json({ error: "未开启体验示例" }, 403);
    return null;
}

export async function onRequestGet(context) {
    const blocked = guard(context, ["demo", "admin"]);
    if (blocked) return blocked;
    const object = await context.env.SYNC.get(OBJECT_KEY);
    if (!object) return json(null);
    return new Response(object.body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

export async function onRequestPut(context) {
    const blocked = guard(context, ["admin"]);
    if (blocked) return blocked;
    const { env, request } = context;
    if (!(request.headers.get("content-type") || "").includes("application/json")) return json({ error: "画布数据不合法" }, 415);
    await env.SYNC.put(OBJECT_KEY, await request.arrayBuffer(), { httpMetadata: { contentType: "application/json" } });
    return json({ ok: true });
}

// 取消只删画布 JSON，不删 demo/preview/ 下的图：同一张图可能还被体验示例记录用着。
export async function onRequestDelete(context) {
    const blocked = guard(context, ["admin"]);
    if (blocked) return blocked;
    await context.env.SYNC.delete(OBJECT_KEY);
    return json({ ok: true });
}
