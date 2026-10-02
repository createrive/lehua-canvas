import { json } from "../../../functions-shared/auth.js";

// 走到这里说明已经过了中间件，会话必定有效；前端用它决定是否显示账号菜单、是否开启生图记录同步。
export function onRequestGet({ data, env }) {
    const session = data?.session;
    if (!session) return json({ enabled: false }, 200);
    return json({ enabled: true, username: session.username, role: session.role, isRoot: Boolean(session.isRoot), sync: Boolean(env.DB && env.SYNC) }, 200);
}
