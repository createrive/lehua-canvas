import { getRootAdmin, json } from "./auth.js";

export const MIN_PASSWORD_LENGTH = 6;

// 管理接口的统一前置检查：必须是管理员，必须绑好数据库。
export function guardAdmin({ env, data }) {
    const session = data?.session;
    if (!session) return { error: json({ error: "未登录" }, 401) };
    if (session.role !== "admin") return { error: json({ error: "需要管理员权限" }, 403) };
    if (!env.DB) return { error: json({ error: "服务端未绑定用户数据库（D1 binding `DB`）" }, 500) };
    return { session };
}

// 应急管理员只存在于环境变量里，不接受任何接口改动。
export function isRootUsername(env, username) {
    const root = getRootAdmin(env);
    return Boolean(root && root.username === username);
}

export function failed(error) {
    return json({ error: `操作失败：${String(error?.message || error)}` }, 500);
}
