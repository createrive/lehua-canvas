// 中转站的统一图像契约要求 images[] / mask 是公网 HTTPS 链接（gpt-image-2.5 起强制）。
// 本站的图只存在浏览器 IndexedDB 里，所以发请求前把这一张 POST 到 /api/uploads 写进 R2，换回链接。

// 进程内缓存，键是内容哈希：同一张参考图在重试、连续多轮生成里只上传一次。
// 不做持久化，免得和 R2 的 7 天清理规则产生失效窗口。
const hostedUrls = new Map<string, string>();

async function contentHash(blob: Blob) {
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
}

/**
 * 把一张 data URI 换成公网 HTTPS 链接。已经是链接的原样返回。
 *
 * 任何一步失败都回退成原来的 data URI：没配 R2 的部署（501）、纯静态托管（没有 Functions）、
 * 本地 dev 都走这条，行为退回改动前。静态托管下 /api/uploads 会落到 SPA fallback 返回 200 的
 * index.html，所以响应必须连 content-type 一起校验，不能只看 response.ok。
 */
export async function toHostedImageUrl(dataUrl: string): Promise<string> {
    if (!dataUrl.startsWith("data:")) return dataUrl;
    try {
        const blob = await (await fetch(dataUrl)).blob();
        const hash = await contentHash(blob);
        const cached = hostedUrls.get(hash);
        if (cached) return cached;
        const response = await fetch("/api/uploads", { method: "POST", body: blob, headers: { "content-type": blob.type } });
        if (!response.ok) return dataUrl;
        if (!(response.headers.get("content-type") || "").includes("application/json")) return dataUrl;
        const { url } = (await response.json()) as { url?: unknown };
        if (typeof url !== "string" || !url.startsWith("http")) return dataUrl;
        hostedUrls.set(hash, url);
        return url;
    } catch {
        return dataUrl;
    }
}
