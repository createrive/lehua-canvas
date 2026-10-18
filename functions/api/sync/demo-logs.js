import { json } from "../../../functions-shared/auth.js";

// 体验示例：管理员从自己的生图记录里挑几条，所有体验会话只读共用这一份。图在 SYNC 桶的 demo/ 下，见 [kind]/[key].js。
// 只有几条，取消就直接删行，前端每次取全量，不需要删除标记。
const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS demo_logs (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    updated_at INTEGER NOT NULL
)`;
const MAX_LOG_BYTES = 256 * 1024;
const ID_PATTERN = /^[\w-]{1,64}$/;

// 表按需自建，和 image_logs 同一个套路。
async function withTable(env, run) {
    try {
        return await run();
    } catch (error) {
        if (!/no such table/i.test(String(error?.message || error))) throw error;
        await env.DB.prepare(CREATE_TABLE).run();
        return run();
    }
}

function guard({ env, data }, roles) {
    if (!env.DB || !env.SYNC || !roles.includes(data.session?.role)) return json({ error: "未开启体验示例" }, 403);
    return null;
}

export async function onRequestGet(context) {
    const blocked = guard(context, ["demo", "admin"]);
    if (blocked) return blocked;
    const { env } = context;
    const result = await withTable(env, () => env.DB.prepare("SELECT id, data, updated_at AS updatedAt FROM demo_logs").all());
    return json({ logs: result.results || [] });
}

export async function onRequestPut(context) {
    const blocked = guard(context, ["admin"]);
    if (blocked) return blocked;
    const { env, request } = context;
    const body = await request.json().catch(() => null);
    if (typeof body?.id !== "string" || !ID_PATTERN.test(body.id)) return json({ error: "记录 ID 不合法" }, 400);
    const text = JSON.stringify(body.data ?? null);
    if (text.length > MAX_LOG_BYTES) return json({ error: "单条记录过大" }, 413);
    await withTable(env, () =>
        env.DB.prepare("INSERT INTO demo_logs (id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at").bind(body.id, text, Date.now()).run(),
    );
    return json({ ok: true });
}

export async function onRequestDelete(context) {
    const blocked = guard(context, ["admin"]);
    if (blocked) return blocked;
    const { env, request } = context;
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!ID_PATTERN.test(id)) return json({ error: "记录 ID 不合法" }, 400);
    await withTable(env, () => env.DB.prepare("DELETE FROM demo_logs WHERE id = ?").bind(id).run());
    return json({ ok: true });
}
