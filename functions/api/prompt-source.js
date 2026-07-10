const ALLOWED_HOSTS = new Set(["raw.githubusercontent.com"]);
const EDGE_CACHE_SECONDS = 60 * 60 * 24 * 7;

export async function onRequestGet(context) {
    const target = new URL(context.request.url).searchParams.get("url");
    if (!target) return new Response("Missing url", { status: 400 });

    let parsed;
    try {
        parsed = new URL(target);
    } catch {
        return new Response("Invalid url", { status: 400 });
    }
    if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.has(parsed.hostname)) return new Response("Blocked source", { status: 400 });

    const cache = caches.default;
    const cacheKey = new Request(context.request.url, { method: "GET" });
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const upstream = await fetch(parsed.toString(), {
        headers: { Accept: "text/plain,application/json;q=0.9,*/*;q=0.8", "User-Agent": "Mozilla/5.0" },
        cf: { cacheEverything: true, cacheTtl: EDGE_CACHE_SECONDS },
    });
    if (!upstream.ok) return new Response("Prompt source fetch failed", { status: upstream.status });

    const response = new Response(upstream.body, {
        headers: {
            "access-control-allow-origin": "*",
            "cache-control": `public, max-age=86400, s-maxage=${EDGE_CACHE_SECONDS}, stale-while-revalidate=2592000`,
            "content-type": upstream.headers.get("content-type") || "text/plain; charset=utf-8",
        },
    });
    context.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
}
