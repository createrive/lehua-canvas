import { createSessionToken, findUser, getRootAdmin, isGateEnabled, json, sessionCookie, timingSafeEqual, verifyPassword } from "../../../functions-shared/auth.js";

export async function onRequestPost(context) {
    const { request, env } = context;
    if (!isGateEnabled(env)) return json({ error: "站点未启用登录门禁" }, 404);

    let body;
    try {
        body = await request.json();
    } catch {
        return json({ error: "请求格式错误" }, 400);
    }

    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!username || !password) return json({ error: "请填写用户名和密码" }, 400);

    const root = getRootAdmin(env);
    if (root && username === root.username) {
        if (!timingSafeEqual(password, root.password)) return json({ error: "用户名或密码错误" }, 401);
        return issue(env, request, { username: root.username, role: "admin" });
    }

    if (!env.DB) return json({ error: "服务端未绑定用户数据库" }, 500);

    let record;
    try {
        record = await findUser(env, username);
    } catch {
        return json({ error: "服务端未绑定用户数据库" }, 500);
    }
    if (!record || !(await verifyPassword(password, record.password))) return json({ error: "用户名或密码错误" }, 401);
    if (record.status !== "active") return json({ error: "该账号已被停用，请联系管理员" }, 403);

    return issue(env, request, { username: record.username, role: record.role === "admin" ? "admin" : "user" });
}

async function issue(env, request, user) {
    const token = await createSessionToken(env, user);
    return json({ username: user.username, role: user.role }, 200, { "set-cookie": sessionCookie(token, request) });
}
