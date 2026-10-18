import type { DemoConfig, ModelChannel } from "@/stores/use-config-store";

export type SessionRole = "admin" | "user";
export type UserStatus = "active" | "suspended";

export type SessionInfo = {
    enabled: boolean;
    username?: string;
    role?: SessionRole | "demo";
    isRoot?: boolean;
    /** 服务端绑了 D1 和 R2，生图记录可以多端同步。 */
    sync?: boolean;
    /** 只有体验账号有：渠道走本站 /api/relay 代发，Key 是渠道 id。 */
    demo?: DemoConfig;
};

export type DemoSettings = {
    token: string;
    updatedAt: number;
    channels: Array<Omit<ModelChannel, "apiKey"> & { hasKey: boolean }>;
};

export type ManagedUser = {
    username: string;
    role: SessionRole;
    status: UserStatus;
    created_at: number;
};

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
    const response = await fetch(input, {
        ...init,
        headers: { accept: "application/json", ...(init?.body ? { "content-type": "application/json" } : {}), ...init?.headers },
        cache: "no-store",
    });
    const payload = await response.json().catch(() => ({}) as Record<string, unknown>);
    if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : `请求失败（${response.status}）`);
    return payload as T;
}

// 门禁没开启时（本地 dev、Docker）这个接口并不存在，会被 SPA 兜底成 index.html，
// 所以要连 content-type 一起判断，不能只看状态码。
export async function fetchSession(): Promise<SessionInfo> {
    try {
        const response = await fetch("/api/auth/session", { headers: { accept: "application/json" }, cache: "no-store" });
        if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return { enabled: false };
        return (await response.json()) as SessionInfo;
    } catch {
        return { enabled: false };
    }
}

export async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
}

export async function fetchManagedUsers() {
    const { users } = await requestJson<{ users: ManagedUser[] }>("/api/admin/users");
    return users;
}

export function createManagedUser(payload: { username: string; password: string; role: SessionRole }) {
    return requestJson("/api/admin/users", { method: "POST", body: JSON.stringify(payload) });
}

export function updateManagedUser(username: string, payload: { password?: string; status?: UserStatus; role?: SessionRole }) {
    return requestJson(`/api/admin/users/${encodeURIComponent(username)}`, { method: "PATCH", body: JSON.stringify(payload) });
}

export function deleteManagedUser(username: string) {
    return requestJson(`/api/admin/users/${encodeURIComponent(username)}`, { method: "DELETE" });
}

export async function fetchDemoSettings() {
    const { demo } = await requestJson<{ demo: DemoSettings | null }>("/api/admin/demo");
    return demo;
}

export function saveDemoSettings(payload: { config?: DemoConfig; rotate?: boolean }) {
    return requestJson("/api/admin/demo", { method: "PUT", body: JSON.stringify(payload) });
}

export function deleteDemoSettings() {
    return requestJson("/api/admin/demo", { method: "DELETE" });
}
