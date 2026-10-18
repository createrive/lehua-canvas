// 站点访问门禁的共享实现：会话签名、口令哈希、名单读写。
// 放在 functions/ 之外，避免被 Pages 当成一个路由文件。

export const SESSION_COOKIE = "ic_session";
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

// 迭代次数默认压在 Workers 免费版 10ms CPU 预算内；哈希串自带迭代数，
// 升到付费版后调高 AUTH_PBKDF2_ITERATIONS 即可，旧口令仍然可校验。
const DEFAULT_PBKDF2_ITERATIONS = 10000;
const MAX_PBKDF2_ITERATIONS = 600000;
const USERNAME_PATTERN = /^[a-zA-Z0-9_.@-]{2,32}$/;
const CREATE_TABLES = [
    `CREATE TABLE IF NOT EXISTS users (
    username TEXT PRIMARY KEY,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    status TEXT NOT NULL DEFAULT 'active',
    created_at INTEGER NOT NULL,
    password_changed_at INTEGER NOT NULL
)`,
    // 登录失败计数：id 是 user:<用户名> 或 ip:<IP>，窗口过期后的下一次失败重新从 1 计。
    `CREATE TABLE IF NOT EXISTS login_failures (
    id TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    window_start INTEGER NOT NULL
)`,
    // 体验账号只有一行：体验链接的口令、演示渠道（含真 Key，只在服务端用）、换口令的时间。
    `CREATE TABLE IF NOT EXISTS demo_account (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    token TEXT NOT NULL,
    config TEXT NOT NULL,
    token_changed_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
)`,
];
export const DEMO_USERNAME = "体验账号";
// 防暴力猜密码：15 分钟内同一用户名错 5 次、或同一 IP 错 20 次，就锁到这个窗口结束。
// 按用户名锁意味着别人能故意输错把某个账号锁 15 分钟，小名单站点接受这个代价。
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LIMITS = { user: 5, ip: 20 };

const encoder = new TextEncoder();

export function json(data, status = 200, headers = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
    });
}

// 没配 AUTH_SESSION_SECRET 就完全不开门禁：本地 dev、Docker、别人 fork 的部署都保持原样。
export function isGateEnabled(env) {
    return typeof env?.AUTH_SESSION_SECRET === "string" && env.AUTH_SESSION_SECRET.length > 0;
}

// 环境变量里的应急管理员，不进数据库，删不掉也停不了，用来兜底防止把自己锁在外面。
export function getRootAdmin(env) {
    const username = (env?.ROOT_ADMIN_USER || "").trim();
    const password = env?.ROOT_ADMIN_PASSWORD || "";
    if (!username || !password) return null;
    return { username, password };
}

export function isValidUsername(username) {
    return typeof username === "string" && USERNAME_PATTERN.test(username);
}

// 全部时间戳都用毫秒：会话签发时间要能和改密时间精确比较，
// 秒级精度会让"同一秒内改密"漏掉一个旧会话。
export function now() {
    return Date.now();
}

function toBase64Url(bytes) {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value) {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

export function timingSafeEqual(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

async function sign(secret, message) {
    const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
    return toBase64Url(new Uint8Array(signature));
}

export async function createSessionToken(env, { username, role }) {
    const issuedAt = now();
    const payload = toBase64Url(encoder.encode(JSON.stringify({ u: username, r: role, iat: issuedAt, exp: issuedAt + SESSION_TTL_SECONDS * 1000 })));
    return `v1.${payload}.${await sign(env.AUTH_SESSION_SECRET, payload)}`;
}

async function readSessionToken(env, token) {
    if (typeof token !== "string") return null;
    const [version, payload, signature] = token.split(".");
    if (version !== "v1" || !payload || !signature) return null;
    if (!timingSafeEqual(signature, await sign(env.AUTH_SESSION_SECRET, payload))) return null;

    let claims;
    try {
        claims = JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
    } catch {
        return null;
    }
    if (!claims?.u || typeof claims.exp !== "number" || claims.exp <= now()) return null;
    return { username: claims.u, role: claims.r === "admin" || claims.r === "demo" ? claims.r : "user", issuedAt: claims.iat || 0 };
}

function readCookie(request, name) {
    const header = request.headers.get("cookie");
    if (!header) return null;
    for (const part of header.split(";")) {
        const [key, ...rest] = part.trim().split("=");
        if (key === name) return rest.join("=");
    }
    return null;
}

// Secure 只在 https 下加：线上必然带上，本地 wrangler pages dev 走 http 时才存得住 cookie。
function cookieFlags(request) {
    const secure = !request || new URL(request.url).protocol === "https:" ? "; Secure" : "";
    return `Path=/; HttpOnly${secure}; SameSite=Lax`;
}

export function sessionCookie(token, request) {
    return `${SESSION_COOKIE}=${token}; ${cookieFlags(request)}; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearedSessionCookie(request) {
    return `${SESSION_COOKIE}=; ${cookieFlags(request)}; Max-Age=0`;
}

function readIterations(env) {
    const configured = Number(env?.AUTH_PBKDF2_ITERATIONS);
    if (!Number.isFinite(configured) || configured < 1000) return DEFAULT_PBKDF2_ITERATIONS;
    return Math.min(Math.floor(configured), MAX_PBKDF2_ITERATIONS);
}

export async function hashPassword(password, env) {
    const iterations = readIterations(env);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256);
    return `pbkdf2$${iterations}$${toBase64Url(salt)}$${toBase64Url(new Uint8Array(bits))}`;
}

export async function verifyPassword(password, stored) {
    if (typeof stored !== "string") return false;
    const [scheme, iterations, salt, digest] = stored.split("$");
    if (scheme !== "pbkdf2" || !iterations || !salt || !digest) return false;
    if (!(Number(iterations) > 0) || Number(iterations) > MAX_PBKDF2_ITERATIONS) return false;
    const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: fromBase64Url(salt), iterations: Number(iterations), hash: "SHA-256" }, key, 256);
    return timingSafeEqual(toBase64Url(new Uint8Array(bits)), digest);
}

// 名单表和登录失败计数表按需自建，省掉一次手动迁移；表已存在时这些语句本身就是空操作。
async function withAuthTables(env, run) {
    if (!env?.DB) throw new Error("D1 binding `DB` is missing");
    try {
        return await run();
    } catch (error) {
        if (!/no such table/i.test(String(error?.message || error))) throw error;
        await env.DB.batch(CREATE_TABLES.map((sql) => env.DB.prepare(sql)));
        return run();
    }
}

export function listUsers(env) {
    return withAuthTables(env, async () => {
        const result = await env.DB.prepare("SELECT username, role, status, created_at FROM users ORDER BY created_at DESC").all();
        return result.results || [];
    });
}

export function findUser(env, username) {
    return withAuthTables(env, () =>
        env.DB.prepare("SELECT username, password, role, status, password_changed_at FROM users WHERE username = ?").bind(username).first(),
    );
}

export function createUser(env, { username, password, role }) {
    const timestamp = now();
    return withAuthTables(env, () =>
        env.DB.prepare("INSERT INTO users (username, password, role, status, created_at, password_changed_at) VALUES (?, ?, ?, 'active', ?, ?)")
            .bind(username, password, role, timestamp, timestamp)
            .run(),
    );
}

export function updateUserPassword(env, username, password) {
    return withAuthTables(env, () => env.DB.prepare("UPDATE users SET password = ?, password_changed_at = ? WHERE username = ?").bind(password, now(), username).run());
}

export function updateUserStatus(env, username, status) {
    return withAuthTables(env, () => env.DB.prepare("UPDATE users SET status = ? WHERE username = ?").bind(status, username).run());
}

export function updateUserRole(env, username, role) {
    return withAuthTables(env, () => env.DB.prepare("UPDATE users SET role = ? WHERE username = ?").bind(role, username).run());
}

export function deleteUser(env, username) {
    return withAuthTables(env, () => env.DB.prepare("DELETE FROM users WHERE username = ?").bind(username).run());
}

export function loginLimitKeys(request, username) {
    return [`user:${username}`, `ip:${request.headers.get("cf-connecting-ip") || "unknown"}`];
}

/** 还要锁多少毫秒，0 表示可以继续尝试。 */
export async function loginLockRemaining(env, keys) {
    const since = now() - LOGIN_WINDOW_MS;
    const result = await withAuthTables(env, () =>
        env.DB.prepare(`SELECT id, count, window_start FROM login_failures WHERE id IN (${keys.map(() => "?").join(", ")}) AND window_start > ?`)
            .bind(...keys, since)
            .all(),
    );
    const locked = (result.results || []).filter((row) => row.count >= LOGIN_LIMITS[row.id.split(":")[0]]);
    return locked.length ? Math.max(...locked.map((row) => row.window_start + LOGIN_WINDOW_MS)) - now() : 0;
}

// SET 里的两个 CASE 读到的都是更新前的旧值，所以窗口过期时计数和窗口起点会一起重置。
export function recordLoginFailure(env, keys) {
    const timestamp = now();
    const since = timestamp - LOGIN_WINDOW_MS;
    return withAuthTables(env, () =>
        env.DB.batch(
            keys.map((key) =>
                env.DB.prepare(
                    "INSERT INTO login_failures (id, count, window_start) VALUES (?, 1, ?) ON CONFLICT (id) DO UPDATE SET count = CASE WHEN window_start > ? THEN count + 1 ELSE 1 END, window_start = CASE WHEN window_start > ? THEN window_start ELSE excluded.window_start END",
                ).bind(key, timestamp, since, since),
            ),
        ),
    );
}

// 只清用户名这一项：要是登录成功也清 IP 计数，持有一个合法账号的人就能借它无限重置自己 IP 的计数。
export function clearLoginFailures(env, keys) {
    return withAuthTables(env, () => env.DB.prepare("DELETE FROM login_failures WHERE id = ?").bind(keys[0]).run());
}

export function findDemo(env) {
    return withAuthTables(env, async () => {
        const row = await env.DB.prepare("SELECT token, config, token_changed_at, updated_at FROM demo_account WHERE id = 1").first();
        return row ? { token: row.token, config: JSON.parse(row.config), tokenChangedAt: row.token_changed_at, updatedAt: row.updated_at } : null;
    });
}

export function saveDemo(env, { token, config, tokenChangedAt }) {
    return withAuthTables(env, () =>
        env.DB.prepare(
            "INSERT INTO demo_account (id, token, config, token_changed_at, updated_at) VALUES (1, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET token = excluded.token, config = excluded.config, token_changed_at = excluded.token_changed_at, updated_at = excluded.updated_at",
        )
            .bind(token, JSON.stringify(config), tokenChangedAt, now())
            .run(),
    );
}

export function deleteDemo(env) {
    return withAuthTables(env, () => env.DB.prepare("DELETE FROM demo_account WHERE id = 1").run());
}

// 每个受控请求都回查一次名单：停用、改密、删除都是下一个请求立刻生效。
export async function resolveSession(request, env) {
    const claims = await readSessionToken(env, readCookie(request, SESSION_COOKIE));
    if (!claims) return null;

    // 体验账号不在名单里：停用或换了体验链接，之前签发的体验会话一律作废。
    if (claims.role === "demo") {
        const demo = env?.DB ? await findDemo(env).catch(() => null) : null;
        if (!demo || demo.tokenChangedAt > claims.issuedAt) return null;
        return { username: DEMO_USERNAME, role: "demo", isRoot: false, demo: demo.config };
    }

    const root = getRootAdmin(env);
    if (root && claims.username === root.username) return { username: root.username, role: "admin", isRoot: true };
    if (!env?.DB) return null;

    let record;
    try {
        record = await findUser(env, claims.username);
    } catch {
        return null;
    }
    if (!record || record.status !== "active") return null;
    if ((record.password_changed_at || 0) > claims.issuedAt) return null;
    return { username: record.username, role: record.role === "admin" ? "admin" : "user", isRoot: false };
}
