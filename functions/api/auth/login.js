import {
    clearLoginFailures,
    createSessionToken,
    findUser,
    getRootAdmin,
    isGateEnabled,
    json,
    loginLimitKeys,
    loginLockRemaining,
    recordLoginFailure,
    sessionCookie,
    timingSafeEqual,
    verifyPassword,
} from "../../../functions-shared/auth.js";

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

    // 有 D1 才计数，应急管理员也算在内；先查锁再验密码，被锁的请求不再白耗一次 PBKDF2。
    // 计数表读写出错时放行，不能因为它把所有人挡在门外。
    const limitKeys = env.DB ? loginLimitKeys(request, username) : [];
    const lockedMs = limitKeys.length ? await loginLockRemaining(env, limitKeys).catch(() => 0) : 0;
    if (lockedMs > 0) return json({ error: `尝试次数过多，请 ${Math.ceil(lockedMs / 60000)} 分钟后再试` }, 429);
    const reject = async () => {
        if (limitKeys.length) await recordLoginFailure(env, limitKeys).catch(() => undefined);
        return json({ error: "用户名或密码错误" }, 401);
    };

    const root = getRootAdmin(env);
    if (root && username === root.username) {
        if (!timingSafeEqual(password, root.password)) return reject();
        return issue(env, request, { username: root.username, role: "admin" }, limitKeys);
    }

    if (!env.DB) return json({ error: "服务端未绑定用户数据库" }, 500);

    let record;
    try {
        record = await findUser(env, username);
    } catch {
        return json({ error: "服务端未绑定用户数据库" }, 500);
    }
    if (!record || !(await verifyPassword(password, record.password))) return reject();
    if (record.status !== "active") return json({ error: "该账号已被停用，请联系管理员" }, 403);

    return issue(env, request, { username: record.username, role: record.role === "admin" ? "admin" : "user" }, limitKeys);
}

async function issue(env, request, user, limitKeys) {
    if (limitKeys.length) await clearLoginFailures(env, limitKeys).catch(() => undefined);
    const token = await createSessionToken(env, user);
    return json({ username: user.username, role: user.role }, 200, { "set-cookie": sessionCookie(token, request) });
}
