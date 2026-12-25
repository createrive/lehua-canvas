import { DatabaseSync } from "node:sqlite";

import { onRequest as middleware } from "../../../functions/_middleware.js";

export const ORIGIN = "https://canvas.example.com";
export const ROOT = { username: "root", password: "root-password" };

/** 用内存 SQLite 代替 D1，只实现项目用到的方法，这样跑的是真正的 SQL。 */
export function createD1() {
    const db = new DatabaseSync(":memory:");
    const statement = (sql, args = []) => ({
        bind: (...next) => statement(sql, next),
        first: async () => db.prepare(sql).get(...args) ?? null,
        all: async () => ({ results: db.prepare(sql).all(...args) }),
        run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    });
    return {
        prepare: (sql) => statement(sql),
        batch: async (statements) => {
            const results = [];
            for (const item of statements) results.push(await item.run());
            return results;
        },
    };
}

/** 用 Map 代替 R2 存储桶。 */
export function createBucket() {
    const objects = new Map();
    return {
        objects,
        head: async (key) => objects.get(key) ?? null,
        get: async (key) => objects.get(key) ?? null,
        put: async (key, body, options) => void objects.set(key, { body, ...options }),
        delete: async (key) => void objects.delete(key),
    };
}

export function createEnv(extra = {}) {
    return { AUTH_SESSION_SECRET: "test-secret", ROOT_ADMIN_USER: ROOT.username, ROOT_ADMIN_PASSWORD: ROOT.password, DB: createD1(), ...extra };
}

export function request(path, { method = "GET", cookie, body, headers = {} } = {}) {
    const isJson = body !== undefined && !(body instanceof Uint8Array);
    return new Request(ORIGIN + path, {
        method,
        headers: { ...(cookie ? { cookie } : {}), ...(isJson ? { "content-type": "application/json" } : {}), ...headers },
        body: isJson ? JSON.stringify(body) : body,
    });
}

/** 和线上一样先过中间件，再进具体接口。 */
export function call(handler, env, path, options = {}) {
    const data = {};
    const req = request(path, options);
    return middleware({ request: req, env, data, next: () => handler({ request: req, env, data, params: options.params || {} }) });
}

export function cookieOf(response) {
    return response.headers.get("set-cookie")?.split(";")[0];
}
