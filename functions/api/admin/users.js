import { createUser, hashPassword, isValidUsername, json, listUsers } from "../../../functions-shared/auth.js";
import { failed, guardAdmin, isRootUsername, MIN_PASSWORD_LENGTH } from "../../../functions-shared/admin.js";

export async function onRequestGet(context) {
    const guard = guardAdmin(context);
    if (guard.error) return guard.error;

    try {
        return json({ users: await listUsers(context.env) });
    } catch (error) {
        return failed(error);
    }
}

export async function onRequestPost(context) {
    const guard = guardAdmin(context);
    if (guard.error) return guard.error;
    const { env, request } = context;

    let body;
    try {
        body = await request.json();
    } catch {
        return json({ error: "请求格式错误" }, 400);
    }

    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const role = body?.role === "admin" ? "admin" : "user";

    if (!isValidUsername(username)) return json({ error: "用户名只能是 2-32 位的字母、数字或 _ . @ -" }, 400);
    if (password.length < MIN_PASSWORD_LENGTH) return json({ error: `密码至少 ${MIN_PASSWORD_LENGTH} 位` }, 400);
    if (isRootUsername(env, username)) return json({ error: "该用户名被应急管理员占用" }, 409);

    try {
        await createUser(env, { username, password: await hashPassword(password, env), role });
    } catch (error) {
        if (/UNIQUE|PRIMARY KEY/i.test(String(error?.message || error))) return json({ error: "用户名已存在" }, 409);
        return failed(error);
    }
    return json({ ok: true }, 201);
}
