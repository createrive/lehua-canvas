import { json } from "../../../functions-shared/auth.js";

// 走到这里说明已经过了中间件，会话必定有效；前端用它决定是否显示账号菜单、是否开启生图记录同步。
export function onRequestGet({ data, env, request }) {
    const session = data?.session;
    if (!session) return json({ enabled: false }, 200);
    if (session.role === "demo") return json({ enabled: true, username: session.username, role: "demo", isRoot: false, sync: false, demo: demoClientConfig(session.demo, new URL(request.url).origin) }, 200);
    return json({ enabled: true, username: session.username, role: session.role, isRoot: Boolean(session.isRoot), sync: Boolean(env.DB && env.SYNC) }, 200);
}

// 体验账号拿到的渠道：Base URL 换成本站 /api/relay/<中转站域名><原路径>，Key 换成渠道 id。
// 域名留在路径里，前端按域名分流的判断照样成立；真 Key 由 /api/relay 在服务端换上。
function demoClientConfig(config, origin) {
    return {
        ...config,
        channels: config.channels.map(({ apiKey: _apiKey, ...channel }) => {
            const url = new URL(channel.baseUrl);
            return { ...channel, apiKey: channel.id, baseUrl: `${origin}/api/relay/${url.host}${url.pathname.replace(/\/+$/, "")}` };
        }),
    };
}
