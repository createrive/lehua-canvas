import type { CanvasProject } from "@/stores/canvas/use-canvas-store";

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

/** demo 为真时写进体验示例那一份（只有管理员能写）。 */
export async function uploadSyncImage(kind: SyncImageKind, storageKey: string, blob: Blob, demo = false) {
    await syncFetch(`${syncImageUrl(kind, storageKey)}${demo ? "?demo=1" : ""}`, { method: "PUT", headers: { "content-type": blob.type.startsWith("image/") ? blob.type : "image/png" }, body: blob });
}

export async function downloadSyncImage(storageKey: string, kind: SyncImageKind = "img") {
    return (await syncFetch(syncImageUrl(kind, storageKey))).blob();
}

export async function fetchDemoImageLogs() {
    const response = await syncFetch("/api/sync/demo-logs", { cache: "no-store" });
    return ((await response.json()) as { logs: Omit<SyncedImageLogRow, "deleted">[] }).logs;
}

export async function putDemoImageLog(log: { id: string }) {
    await syncFetch("/api/sync/demo-logs", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: log.id, data: log }) });
}

export async function deleteDemoImageLog(id: string) {
    await syncFetch(`/api/sync/demo-logs?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** 体验示例画布：updatedAt 是版本号，访客按它判断要不要重新导入；images 是要从 demo/preview/ 取回的图。 */
export type DemoCanvas = {
    sourceId: string;
    title: string;
    updatedAt: number;
    bytes: number;
    images: string[];
    project: Pick<CanvasProject, "nodes" | "connections" | "viewport" | "backgroundMode" | "showImageInfo">;
};

export async function fetchDemoCanvas() {
    return (await (await syncFetch("/api/sync/demo-canvas", { cache: "no-store" })).json()) as DemoCanvas | null;
}

export async function putDemoCanvas(canvas: DemoCanvas) {
    await syncFetch("/api/sync/demo-canvas", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(canvas) });
}

export async function deleteDemoCanvas() {
    await syncFetch("/api/sync/demo-canvas", { method: "DELETE" });
}
