import { json } from "../../../../functions-shared/auth.js";

// 生图记录里的原图、预览图（长边 2560）和缩略图（长边 512），只给生成设备以外的设备取用。
// 用户名一律取自会话，不信任路径；桶上按前缀配过期：img/ 和 preview/ 3 天，thumb/ 30 天。
// 体验示例的图在 demo/ 下，所有体验会话共用一份：体验会话只能读它，管理员带 ?demo 写它；这个前缀不在生命周期规则里，不过期。
const KINDS = new Set(["img", "preview", "thumb"]);
const KEY_PATTERN = /^[\w-]{1,64}$/;
const MAX_BYTES = 50 * 1024 * 1024;

function objectKey({ env, params, data, request }, write = false) {
    const kind = String(params.kind);
    const key = String(params.key);
    const role = data.session?.role;
    if (!env.SYNC || !role || (write && role === "demo") || !KINDS.has(kind) || !KEY_PATTERN.test(key)) return "";
    if (role === "demo" || (role === "admin" && new URL(request.url).searchParams.has("demo"))) return `demo/${kind}/${key}`;
    return `${kind}/${data.session.username}/${key}`;
}

export async function onRequestGet(context) {
    const key = objectKey(context);
    if (!key) return json({ error: "未开启云端同步" }, 404);
    const object = await context.env.SYNC.get(key);
    if (!object) return json({ error: "原图已过期，仅保留在生成设备上" }, 404);
    // 同一个 key 的内容永远不变，浏览器可以放心长期缓存；private 防止被共享缓存留存。
    return new Response(object.body, {
        headers: { "content-type": object.httpMetadata?.contentType || "application/octet-stream", "cache-control": "private, max-age=31536000, immutable" },
    });
}

export async function onRequestPut(context) {
    const { request, env } = context;
    const key = objectKey(context, true);
    if (!key) return json({ error: "未开启云端同步" }, 404);
    const contentType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!contentType.startsWith("image/")) return json({ error: "只支持图片" }, 415);

    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength) return json({ error: "上传内容为空" }, 400);
    if (bytes.byteLength > MAX_BYTES) return json({ error: "图片超过 50MB" }, 413);
    await env.SYNC.put(key, bytes, { httpMetadata: { contentType } });
    return json({ ok: true });
}
