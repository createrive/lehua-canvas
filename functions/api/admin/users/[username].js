import { deleteUser, findUser, hashPassword, json, updateUserPassword, updateUserRole, updateUserStatus } from "../../../../functions-shared/auth.js";
import { failed, guardAdmin, isRootUsername, MIN_PASSWORD_LENGTH } from "../../../../functions-shared/admin.js";

export async function onRequestPatch(context) {
    const guard = guardAdmin(context);
    if (guard.error) return guard.error;
    const { env, params, request } = context;

    const username = decodeURIComponent(params.username || "");
    const blocked = blockProtected(env, guard.session, username);
    if (blocked) return blocked;

    let body;
    try {
        body = await request.json();
    } catch {
        return json({ error: "请求格式错误" }, 400);
    }

    const password = typeof body?.password === "string" ? body.password : undefined;
    const status = body?.status;
    const role = body?.role;

    if (password !== undefined && password.length < MIN_PASSWORD_LENGTH) return json({ error: `密码至少 ${MIN_PASSWORD_LENGTH} 位` }, 400);
    if (status !== undefined && status !== "active" && status !== "suspended") return json({ error: "状态取值不合法" }, 400);
    if (role !== undefined && role !== "admin" && role !== "user") return json({ error: "角色取值不合法" }, 400);
    // 停用或降权自己会立刻把自己关在门外，直接拦掉；改自己的密码是允许的。
    if (username === guard.session.username && (status !== undefined || role !== undefined)) {
        return json({ error: "不能修改自己的状态或角色" }, 400);
    }

    try {
        if (!(await findUser(env, username))) return json({ error: "用户不存在" }, 404);
        if (password !== undefined) await updateUserPassword(env, username, await hashPassword(password, env));
        if (status !== undefined) await updateUserStatus(env, username, status);
        if (role !== undefined) await updateUserRole(env, username, role);
    } catch (error) {
        return failed(error);
    }
    return json({ ok: true });
}

export async function onRequestDelete(context) {
    const guard = guardAdmin(context);
    if (guard.error) return guard.error;
    const { env, params } = context;

    const username = decodeURIComponent(params.username || "");
    const blocked = blockProtected(env, guard.session, username);
    if (blocked) return blocked;
    if (username === guard.session.username) return json({ error: "不能删除自己" }, 400);

    try {
        const result = await deleteUser(env, username);
        if (!result?.meta?.changes) return json({ error: "用户不存在" }, 404);
    } catch (error) {
        return failed(error);
    }
    return json({ ok: true });
}

function blockProtected(env, session, username) {
    if (!username) return json({ error: "缺少用户名" }, 400);
    if (isRootUsername(env, username)) return json({ error: "应急管理员只能通过环境变量修改" }, 403);
    return null;
}
