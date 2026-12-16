import { json } from "../../../functions-shared/auth.js";

// 不放行浏览器跨域的渠道，普通会话也从这里转发：Key 用请求自带的，原样带过去、不保存。前端的地址改写在 buildApiUrl。
const PASS_THROUGH_HOSTS = ["api.longxiadev.store"];

// 体验账号的 AI 请求都从这里代发：浏览器里的 Key 只是渠道 id，这里换成服务端保存的真 Key。
// 只发往该渠道自己的域名，防止有人改路径把 Key 带去别的地址。请求和响应都原样流过，不解析。
export async function onRequest({ request, data }) {
    const demo = data?.session?.demo;
    const url = new URL(request.url);
    const [host, ...path] = url.pathname.slice("/api/relay/".length).split("/");
    let upstream;
    let headers;
    if (demo) {
        const geminiKey = request.headers.get("x-goog-api-key");
        const channelId = geminiKey || (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
        const channel = demo.channels.find((item) => item.id === channelId);
        upstream = channel ? new URL(channel.baseUrl) : null;
        if (!upstream || upstream.host !== host) return json({ error: "体验渠道不存在，请刷新页面后重试" }, 400);
        headers = new Headers({ [geminiKey ? "x-goog-api-key" : "authorization"]: geminiKey ? channel.apiKey : `Bearer ${channel.apiKey}` });
    } else if (PASS_THROUGH_HOSTS.includes(host)) {
        upstream = new URL(`https://${host}`);
        headers = new Headers({ authorization: request.headers.get("authorization") || "" });
    } else {
        return json({ error: "只有体验账号可以使用代发" }, 403);
    }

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
