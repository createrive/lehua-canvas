import { afterEach, describe, expect, it, vi } from "vitest";

import { onRequest as middleware } from "../../../functions/_middleware.js";
import { onRequestGet as readSession } from "../../../functions/api/auth/session.js";
import { onRequestPost as login } from "../../../functions/api/auth/login.js";
import { onRequestGet as listUsers, onRequestPost as createUser } from "../../../functions/api/admin/users.js";
import { onRequestDelete as deleteUser, onRequestPatch as updateUser } from "../../../functions/api/admin/users/[username].js";
import { hashPassword, verifyPassword } from "../../../functions-shared/auth.js";
import { call, cookieOf, createEnv, request, ROOT } from "./helpers.js";

const MEMBER = { username: "member", password: "member-password" };

const signIn = (env, user, headers) => call(login, env, "/api/auth/login", { method: "POST", body: user, headers });

async function withMember() {
    const env = createEnv();
    const admin = cookieOf(await signIn(env, ROOT));
    expect((await call(createUser, env, "/api/admin/users", { method: "POST", cookie: admin, body: MEMBER })).status).toBe(201);
    const member = cookieOf(await signIn(env, MEMBER));
    const patch = (body) => call(updateUser, env, `/api/admin/users/${MEMBER.username}`, { method: "PATCH", cookie: admin, body, params: { username: MEMBER.username } });
    const memberStatus = async (cookie = member) => (await call(readSession, env, "/api/auth/session", { cookie })).status;
    return { env, admin, member, patch, memberStatus };
}

afterEach(() => vi.useRealTimers());

describe("登录门禁", () => {
    it("没配 AUTH_SESSION_SECRET 时直接放行", async () => {
        const response = await middleware({ request: request("/canvas"), env: {}, data: {}, next: () => new Response("app") });
        expect(await response.text()).toBe("app");
    });

    it("未登录时页面返回登录页，接口返回 401", async () => {
        const next = vi.fn();
        const page = await middleware({ request: request("/canvas"), env: createEnv(), data: {}, next });
        const api = await middleware({ request: request("/api/auth/session"), env: createEnv(), data: {}, next });
        expect(await page.text()).toContain("登录");
        expect(api.status).toBe(401);
        expect(next).not.toHaveBeenCalled();
    });

    it("参考图只有读取免登录，上传仍要登录", async () => {
        const next = vi.fn(() => new Response("ok"));
        await middleware({ request: request("/api/uploads/abc.png"), env: createEnv(), data: {}, next });
        expect(next).toHaveBeenCalledTimes(1);
        const upload = await middleware({ request: request("/api/uploads", { method: "POST" }), env: createEnv(), data: {}, next });
        expect(upload.status).toBe(401);
        expect(next).toHaveBeenCalledTimes(1);
    });

    it("登录后拿到会话，改动过或过期的会话无效", async () => {
        const { member, memberStatus } = await withMember();
        expect(await memberStatus()).toBe(200);
        expect(await memberStatus(`${member}x`)).toBe(401);
        vi.useFakeTimers({ now: Date.now() + 31 * 24 * 60 * 60 * 1000 });
        expect(await memberStatus()).toBe(401);
    });
});

describe("用户管理", () => {
    it("普通用户不能访问管理接口", async () => {
        const { env, member } = await withMember();
        expect((await call(listUsers, env, "/api/admin/users", { cookie: member })).status).toBe(403);
    });

    it("停用后原来的会话立刻失效，也不能再登录", async () => {
        const { env, patch, memberStatus } = await withMember();
        await patch({ status: "suspended" });
        expect(await memberStatus()).toBe(401);
        expect((await signIn(env, MEMBER)).status).toBe(403);
    });

    it("改密后旧会话作废，新密码可以登录", async () => {
        const { env, patch, memberStatus } = await withMember();
        vi.useFakeTimers({ now: Date.now() + 1000 });
        await patch({ password: "new-password" });
        expect(await memberStatus()).toBe(401);
        expect((await signIn(env, MEMBER)).status).toBe(401);
        expect((await signIn(env, { ...MEMBER, password: "new-password" })).status).toBe(200);
    });

    it("应急管理员改不了也删不掉", async () => {
        const { env, admin } = await withMember();
        const target = { cookie: admin, params: { username: ROOT.username } };
        expect((await call(updateUser, env, "/api/admin/users/root", { ...target, method: "PATCH", body: { status: "suspended" } })).status).toBe(403);
        expect((await call(deleteUser, env, "/api/admin/users/root", { ...target, method: "DELETE" })).status).toBe(403);
    });
});

describe("登录防暴力破解", () => {
    const wrong = { ...ROOT, password: "wrong" };

    it("同一用户名输错 5 次后锁定，15 分钟后恢复", async () => {
        const env = createEnv();
        for (let i = 0; i < 5; i += 1) expect((await signIn(env, wrong)).status).toBe(401);
        expect((await signIn(env, ROOT)).status).toBe(429);
        vi.useFakeTimers({ now: Date.now() + 15 * 60 * 1000 + 1 });
        expect((await signIn(env, ROOT)).status).toBe(200);
    });

    it("同一 IP 换着用户名试 20 次后锁定，其他 IP 不受影响", async () => {
        const env = createEnv();
        for (let i = 0; i < 20; i += 1) await signIn(env, { username: `guess${i}`, password: "wrong" }, { "cf-connecting-ip": "203.0.113.1" });
        expect((await signIn(env, ROOT, { "cf-connecting-ip": "203.0.113.1" })).status).toBe(429);
        expect((await signIn(env, ROOT, { "cf-connecting-ip": "203.0.113.2" })).status).toBe(200);
    });
});

describe("口令哈希", () => {
    it("每次加不同的盐，只有原口令能通过", async () => {
        const [first, second] = await Promise.all([hashPassword("secret", {}), hashPassword("secret", {})]);
        expect(first).not.toBe(second);
        expect(await verifyPassword("secret", first)).toBe(true);
        expect(await verifyPassword("Secret", first)).toBe(false);
    });
});
