import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { onRequestDelete as closeDemo, onRequestGet as readDemo, onRequestPut as saveDemo } from "../../../functions/api/admin/demo.js";
import { onRequestPost as login } from "../../../functions/api/auth/login.js";
import { onRequestGet as readSession } from "../../../functions/api/auth/session.js";
import { onRequest as relay } from "../../../functions/api/relay/[[path]].js";
import { onRequestGet as openDemo } from "../../../functions/demo/[token].js";
import { call, cookieOf, createEnv, ROOT } from "./helpers.js";

const REAL_KEY = "sk-real-key";
const CONFIG = {
    channels: [{ id: "c1", name: "渠道一", baseUrl: "https://api.provider.example/v1", apiKey: REAL_KEY, apiFormat: "openai", models: ["gpt-image-2"] }],
    model: "c1::gpt-image-2",
    imageModel: "c1::gpt-image-2",
    imageModels: ["c1::gpt-image-2", "removed::old-model"],
};

let env;
let admin;
let token;
let demo;

const open = (value, query = "") => call(openDemo, env, `/demo/${value}${query}`, { params: { token: value } });
const save = (body) => call(saveDemo, env, "/api/admin/demo", { method: "PUT", cookie: admin, body });
const session = (cookie = demo) => call(readSession, env, "/api/auth/session", { cookie });

beforeEach(async () => {
    env = createEnv();
    admin = cookieOf(await call(login, env, "/api/auth/login", { method: "POST", body: ROOT }));
    await save({ config: CONFIG });
    token = (await (await call(readDemo, env, "/api/admin/demo", { cookie: admin })).json()).demo.token;
    demo = cookieOf(await open(token));
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("体验链接", () => {
    it("口令正确才放行，跳转只认首页和案例页", async () => {
        expect((await open("0".repeat(token.length))).status).toBe(404);
        expect((await open(token)).headers.get("location")).toBe("/");
        expect((await open(token, "?to=case")).headers.get("location")).toBe("/case");
        expect((await open(token, "?to=https://evil.example")).headers.get("location")).toBe("/");
    });

    it("换链接后，旧链接和已登录的体验会话一起失效", async () => {
        vi.useFakeTimers({ now: Date.now() + 1000 });
        await save({ rotate: true });
        expect((await open(token)).status).toBe(404);
        expect((await session()).status).toBe(401);
    });

    it("停用后体验会话立刻失效", async () => {
        await call(closeDemo, env, "/api/admin/demo", { method: "DELETE", cookie: admin });
        expect((await session()).status).toBe(401);
    });
});

describe("体验账号的 Key", () => {
    it("不会下发到浏览器，也不回显给管理员", async () => {
        const body = await (await session()).text();
        expect(body).not.toContain(REAL_KEY);
        const { demo: config, sync } = JSON.parse(body);
        expect(config.channels[0]).toMatchObject({ apiKey: "c1", baseUrl: "https://canvas.example.com/api/relay/api.provider.example/v1" });
        expect(config.imageModels).toEqual(["c1::gpt-image-2"]);
        expect(sync).toBe(false);
        expect(await (await call(readDemo, env, "/api/admin/demo", { cookie: admin })).text()).not.toContain(REAL_KEY);
    });

    it("代发时换成真 Key，只带必要的请求头", async () => {
        const upstream = vi.fn(async () => new Response("{}", { headers: { "set-cookie": "a=1" } }));
        vi.stubGlobal("fetch", upstream);
        const response = await call(relay, env, "/api/relay/api.provider.example/v1/models?limit=1", { cookie: demo, headers: { authorization: "Bearer c1", "x-extra": "1" } });
        const [url, init] = upstream.mock.calls[0];
        expect(url).toBe("https://api.provider.example/v1/models?limit=1");
        expect(Object.fromEntries(init.headers)).toEqual({ authorization: `Bearer ${REAL_KEY}` });
        expect(response.headers.get("set-cookie")).toBeNull();
    });

    it("改路径里的域名不能把 Key 带到别处", async () => {
        const upstream = vi.fn();
        vi.stubGlobal("fetch", upstream);
        const response = await call(relay, env, "/api/relay/evil.example/v1/models", { cookie: demo, headers: { authorization: "Bearer c1" } });
        expect(response.status).toBe(400);
        expect(upstream).not.toHaveBeenCalled();
    });

    it("普通账号不能用代发访问任意网站", async () => {
        const upstream = vi.fn();
        vi.stubGlobal("fetch", upstream);
        expect((await call(relay, env, "/api/relay/api.provider.example/v1/models", { cookie: admin })).status).toBe(403);
        expect(upstream).not.toHaveBeenCalled();
    });
});
