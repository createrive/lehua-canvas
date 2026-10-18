import { json } from "../../../functions-shared/auth.js";

// 体验账号的 AI 请求都从这里代发：浏览器里的 Key 只是渠道 id，这里换成服务端保存的真 Key。
// 只发往该渠道自己的域名，防止有人改路径把 Key 带去别的地址。请求和响应都原样流过，不解析。
export async function onRequest({ request, data }) {
    const demo = data?.session?.demo;
    if (!demo) return json({ error: "只有体验账号可以使用代发" }, 403);

    const url = new URL(request.url);
    const [host, ...path] = url.pathname.slice("/api/relay/".length).split("/");
    const geminiKey = request.headers.get("x-goog-api-key");
    const channelId = geminiKey || (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const channel = demo.channels.find((item) => item.id === channelId);
    const upstream = channel ? new URL(channel.baseUrl) : null;
    if (!upstream || upstream.host !== host) return json({ error: "体验渠道不存在，请刷新页面后重试" }, 400);

    const headers = new Headers({ [geminiKey ? "x-goog-api-key" : "authorization"]: geminiKey ? channel.apiKey : `Bearer ${channel.apiKey}` });
    for (const name of ["content-type", "accept"]) {
        const value = request.headers.get(name);
        if (value) headers.set(name, value);
    }
    const response = await fetch(`${upstream.protocol}//${host}/${path.join("/")}${url.search}`, {
        method: request.method,
        headers,
        body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    });
    const proxied = new Response(response.body, response);
    proxied.headers.delete("set-cookie");
    return proxied;
}
