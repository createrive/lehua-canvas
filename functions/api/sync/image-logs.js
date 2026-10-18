import { json } from "../../../functions-shared/auth.js";

// 生图记录的多端同步：一条记录一行，按会话里的用户名隔离。
// 删除只打标记不删行，否则别的设备下次同步时会把它当成新记录再传回来。
const CREATE_TABLE = [
    `CREATE TABLE IF NOT EXISTS image_logs (
    username TEXT NOT NULL,
    id TEXT NOT NULL,
    data TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (username, id)
)`,
    "CREATE INDEX IF NOT EXISTS image_logs_updated ON image_logs (username, updated_at, id)",
];
const PAGE_SIZE = 200;
const MAX_ITEMS = 100;
const MAX_LOG_BYTES = 256 * 1024;
const ID_PATTERN = /^[\w-]{1,64}$/;

// 表按需自建，和 users 表同一个套路。
async function withTable(env, run) {
    try {
        return await run();
    } catch (error) {
        if (!/no such table/i.test(String(error?.message || error))) throw error;
        await env.DB.batch(CREATE_TABLE.map((sql) => env.DB.prepare(sql)));
        return run();
    }
}

function guard({ env, data }) {
    if (!env.DB || !env.SYNC || !data.session || data.session.role === "demo") return json({ error: "未开启云端同步" }, 501);
    return null;
}

// 游标是 (updated_at, id)：一次批量删除会让几百行共用同一个毫秒，只按时间翻页会卡住。
export async function onRequestGet(context) {
    const blocked = guard(context);
    if (blocked) return blocked;
    const { env, request, data } = context;
    const url = new URL(request.url);
    const since = Number(url.searchParams.get("t")) || 0;
    const sinceId = url.searchParams.get("id") || "";

    const result = await withTable(env, () =>
        env.DB.prepare("SELECT id, data, deleted, updated_at AS updatedAt FROM image_logs WHERE username = ? AND (updated_at > ? OR (updated_at = ? AND id > ?)) ORDER BY updated_at, id LIMIT ?")
            .bind(data.session.username, since, since, sinceId, PAGE_SIZE)
            .all(),
    );
    return json({ logs: result.results || [], pageSize: PAGE_SIZE });
}

export async function onRequestPost(context) {
    const blocked = guard(context);
    if (blocked) return blocked;
    const { env, request, data } = context;

    let body;
    try {
        body = await request.json();
    } catch {
        return json({ error: "请求格式错误" }, 400);
    }
    const logs = Array.isArray(body?.logs) ? body.logs : [];
    const deletedIds = Array.isArray(body?.deletedIds) ? body.deletedIds : [];
    if (logs.length + deletedIds.length > MAX_ITEMS) return json({ error: "单次同步条数过多" }, 413);
    if (![...logs.map((log) => log?.id), ...deletedIds].every((id) => typeof id === "string" && ID_PATTERN.test(id))) return json({ error: "记录 ID 不合法" }, 400);

    const username = data.session.username;
    const updatedAt = Date.now();
    const statements = [];
    for (const log of logs) {
        const text = JSON.stringify(log.data ?? null);
        if (text.length > MAX_LOG_BYTES) return json({ error: "单条记录过大" }, 413);
        // 已经删掉的记录不再复活：生成设备补传的旧记录可能晚于别处的删除才到。
        statements.push(
            env.DB.prepare("INSERT INTO image_logs (username, id, data, deleted, updated_at) VALUES (?, ?, ?, 0, ?) ON CONFLICT (username, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at WHERE deleted = 0").bind(
                username,
                log.id,
                text,
                updatedAt,
            ),
        );
    }
    for (const id of deletedIds) {
        statements.push(
            env.DB.prepare("INSERT INTO image_logs (username, id, data, deleted, updated_at) VALUES (?, ?, '', 1, ?) ON CONFLICT (username, id) DO UPDATE SET data = '', deleted = 1, updated_at = excluded.updated_at").bind(username, id, updatedAt),
        );
    }
    if (statements.length) await withTable(env, () => env.DB.batch(statements));
    return json({ ok: true });
}
