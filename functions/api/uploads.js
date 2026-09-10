import { json } from "../../functions-shared/auth.js";

// 中转站的统一契约里 images[] / mask 的正式形式是公网 HTTPS 链接，gpt-image-2.5 起只认链接。
// 本站的图都在浏览器 IndexedDB 里，所以发请求前先把这一张写进 R2，换一个中转站能匿名抓取的地址。
// 这条 POST 不在门禁白名单里，只有登录用户能写，避免变成开放图床。
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const EXTENSIONS = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

export async function onRequestPost(context) {
    const { request, env } = context;
    if (!env.UPLOADS) return json({ error: "未配置 R2 图片存储" }, 501);

    const contentType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!EXTENSIONS[contentType]) return json({ error: "只支持 png / jpeg / webp / gif 图片" }, 415);

    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength) return json({ error: "上传内容为空" }, 400);
    if (bytes.byteLength > MAX_UPLOAD_BYTES) return json({ error: "图片超过 10MB" }, 413);

    // 内容寻址：同一张图只存一份，key 又不可枚举。
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const hash = Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
    const key = `${hash}.${EXTENSIONS[contentType]}`;

    if (!(await env.UPLOADS.head(key))) {
        await env.UPLOADS.put(key, bytes, { httpMetadata: { contentType, cacheControl: "public, max-age=31536000, immutable" } });
    }

    const base = typeof env.R2_PUBLIC_BASE === "string" ? env.R2_PUBLIC_BASE.replace(/\/+$/, "") : "";
    return json({ url: base ? `${base}/${key}` : new URL(`/api/uploads/${key}`, request.url).toString() });
}
