const BLOCKED_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const EDGE_CACHE_SECONDS = 60 * 60 * 24 * 7;

export async function onRequestGet(context) {
    const { request } = context;
    const requestUrl = new URL(request.url);
    const target = requestUrl.searchParams.get("url");
    if (!target) return new Response("Missing url", { status: 400 });

    let parsed;
    try {
        parsed = new URL(target);
    } catch {
        return new Response("Invalid url", { status: 400 });
    }

    if (!["https:", "http:"].includes(parsed.protocol)) return new Response("Unsupported protocol", { status: 400 });
    if (BLOCKED_HOSTS.has(parsed.hostname)) return new Response("Blocked host", { status: 400 });

    const cache = caches.default;
    const cacheKey = new Request(request.url, { method: "GET" });
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const upstream = await fetch(parsed.toString(), {
        headers: {
            Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
            "User-Agent": "Mozilla/5.0",
        },
        cf: { cacheEverything: true, cacheTtl: EDGE_CACHE_SECONDS },
    });

    if (!upstream.ok) return new Response("Image fetch failed", { status: upstream.status });

    const contentType = upstream.headers.get("content-type") || "application/octet-stream";
    if (!contentType.startsWith("image/") && contentType !== "application/octet-stream") {
        return new Response("Unsupported content type", { status: 415 });
    }

    const response = new Response(upstream.body, {
        headers: {
            "access-control-allow-origin": "*",
            "cache-control": `public, max-age=86400, s-maxage=${EDGE_CACHE_SECONDS}, stale-while-revalidate=2592000`,
            "content-type": contentType,
        },
    });
    context.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
}
