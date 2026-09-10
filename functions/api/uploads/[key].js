// 中转站是匿名抓取，带不了会话 cookie，所以这条 GET 在 _middleware 里免门禁。
// key 是 SHA-256，猜不出来；桶上另配了 7 天生命周期规则自动清理。
export async function onRequestGet(context) {
    const { request, env, params } = context;
    if (!env.UPLOADS) return new Response("Not found", { status: 404 });

    const cache = caches.default;
    const cacheKey = new Request(request.url, { method: "GET" });
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const object = await env.UPLOADS.get(String(params.key));
    if (!object) return new Response("Not found", { status: 404 });

    const response = new Response(object.body, {
        headers: {
            "access-control-allow-origin": "*",
            "cache-control": "public, max-age=31536000, immutable",
            "content-type": object.httpMetadata?.contentType || "application/octet-stream",
        },
    });
    context.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
}
