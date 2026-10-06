export type SyncedImageLogRow = { id: string; data: string; deleted: number; updatedAt: number };
export type SyncImageKind = "img" | "preview" | "thumb";

async function syncFetch(input: string, init?: RequestInit) {
    const response = await fetch(input, init);
    if (response.ok) return response;
    const payload = (await response.json().catch(() => ({}))) as { error?: unknown };
    throw new Error(typeof payload.error === "string" ? payload.error : `同步请求失败（${response.status}）`);
}

export async function fetchSyncedImageLogs(since: { t: number; id: string }) {
    const response = await syncFetch(`/api/sync/image-logs?t=${since.t}&id=${encodeURIComponent(since.id)}`, { cache: "no-store" });
    return (await response.json()) as { logs: SyncedImageLogRow[]; pageSize: number };
}

export async function pushSyncedImageLogs(payload: { logs?: { id: string; data: unknown }[]; deletedIds?: string[] }) {
    await syncFetch("/api/sync/image-logs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
}

/** storageKey 形如 image:xxxx，路径里只放冒号后面那段。 */
export function syncImageUrl(kind: SyncImageKind, storageKey: string) {
    return `/api/sync/${kind}/${storageKey.replace(/^image:/, "")}`;
}

export function isSyncImageUrl(url: string) {
    return url.startsWith("/api/sync/");
}

export async function uploadSyncImage(kind: SyncImageKind, storageKey: string, blob: Blob) {
    await syncFetch(syncImageUrl(kind, storageKey), { method: "PUT", headers: { "content-type": blob.type.startsWith("image/") ? blob.type : "image/png" }, body: blob });
}

export async function downloadSyncImage(storageKey: string) {
    return (await syncFetch(syncImageUrl("img", storageKey))).blob();
}
