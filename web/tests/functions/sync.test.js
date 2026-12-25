import { beforeEach, describe, expect, it, vi } from "vitest";

import { onRequestGet as readImage, onRequestPut as writeImage } from "../../../functions/api/sync/[kind]/[key].js";
import { onRequestGet as pullLogs, onRequestPost as pushLogs } from "../../../functions/api/sync/image-logs.js";
import { onRequestPost as upload } from "../../../functions/api/uploads.js";
import { createSessionToken, createUser, hashPassword, SESSION_COOKIE } from "../../../functions-shared/auth.js";
import { call, createBucket, createEnv } from "./helpers.js";

const PNG = new Uint8Array([137, 80, 78, 71]);

let env;
let alice;
let bob;

beforeEach(async () => {
    env = createEnv({ SYNC: createBucket(), UPLOADS: createBucket() });
    [alice, bob] = await Promise.all(
        ["alice", "bob"].map(async (username) => {
            await createUser(env, { username, password: await hashPassword("password", env), role: "user" });
            return `${SESSION_COOKIE}=${await createSessionToken(env, { username, role: "user" })}`;
        }),
    );
});

const push = (cookie, body) => call(pushLogs, env, "/api/sync/image-logs", { method: "POST", cookie, body });
const pull = async (cookie, query = "") => (await (await call(pullLogs, env, `/api/sync/image-logs${query}`, { cookie })).json()).logs;

describe("生图记录同步", () => {
    it("推上去的记录只有本人能拉到", async () => {
        await push(alice, { logs: [{ id: "a1", data: { prompt: "山" } }] });
        expect((await pull(alice)).map((log) => [log.id, JSON.parse(log.data)])).toEqual([["a1", { prompt: "山" }]]);
        expect(await pull(bob)).toEqual([]);
    });

    it("删掉的记录不会因为别的设备补传又回来", async () => {
        await push(alice, { logs: [{ id: "a1", data: {} }] });
        await push(alice, { deletedIds: ["a1"] });
        await push(alice, { logs: [{ id: "a1", data: { prompt: "旧设备补传" } }] });
        expect(await pull(alice)).toMatchObject([{ id: "a1", data: "", deleted: 1 }]);
    });

    it("同一毫秒写入的多条记录，按游标翻页不重不漏", async () => {
        vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
        await push(alice, { logs: ["a1", "a2", "a3"].map((id) => ({ id, data: {} })) });
        vi.restoreAllMocks();
        const [, second] = await pull(alice);
        expect((await pull(alice, `?t=${second.updatedAt}&id=${second.id}`)).map((log) => log.id)).toEqual(["a3"]);
    });
});

describe("图片存储", () => {
    it("同步的图片存在各自的目录下，别人取不到", async () => {
        const image = { params: { kind: "img", key: "k1" } };
        await call(writeImage, env, "/api/sync/img/k1", { ...image, method: "PUT", cookie: alice, body: PNG, headers: { "content-type": "image/png" } });
        expect([...env.SYNC.objects.keys()]).toEqual(["img/alice/k1"]);
        expect((await call(readImage, env, "/api/sync/img/k1", { ...image, cookie: alice })).status).toBe(200);
        expect((await call(readImage, env, "/api/sync/img/k1", { ...image, cookie: bob })).status).toBe(404);
    });

    it("参考图按内容命名，同一张只存一份，不收图片以外的文件", async () => {
        const send = (type) => call(upload, env, "/api/uploads", { method: "POST", cookie: alice, body: PNG, headers: { "content-type": type } });
        const urls = await Promise.all([send("image/png"), send("image/png")].map(async (item) => (await (await item).json()).url));
        expect(urls[0]).toMatch(/^https:\/\/canvas\.example\.com\/api\/uploads\/[0-9a-f]{64}\.png$/);
        expect(urls[1]).toBe(urls[0]);
        expect(env.UPLOADS.objects.size).toBe(1);
        expect((await send("text/html")).status).toBe(415);
    });
});
