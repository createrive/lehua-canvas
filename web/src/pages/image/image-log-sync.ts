import localforage from "localforage";

import { downloadSyncImage, fetchSyncedImageLogs, isSyncImageUrl, pushSyncedImageLogs, syncImageUrl, uploadSyncImage } from "@/services/api/image-sync";
import { resizeImage } from "@/lib/image-utils";
import { deleteStoredImages, getImageBlob, getImageThumbBlob, resolveImageThumbUrl, resolveImageUrl, setImageBlob } from "@/services/image-storage";

/** 同步只关心记录里这几个字段，完整类型留在页面里。 */
type SyncLog = { id: string; images?: { storageKey?: string }[]; references?: { storageKey?: string }[]; syncedAt?: number };

const DAY_MS = 24 * 60 * 60 * 1000;
// 和 R2 桶上按前缀配的生命周期规则保持一致：原图和预览图 3 天、缩略图 30 天。
const ORIGINAL_TTL_MS = 3 * DAY_MS;
const THUMB_TTL_MS = 30 * DAY_MS;
// 预览图给结果网格和点开的大图用，手机全屏后还能放大约两倍；缩略图（512px）直接用本机列表小图那份。
const PREVIEW_SIZE = 2560;
// 拉取时往回多取一分钟，兜住边缘节点之间的时钟差和写入先后；重复取到的记录按 id 覆盖，没有副作用。
const PULL_OVERLAP_MS = 60 * 1000;

const logStore = localforage.createInstance({ name: "infinite-canvas", storeName: "image_generation_logs" });
// 待补传的记录是 log:<id>，待推送的删除是 delete:<id>，各占一个键，免得并发读改写把别的 id 冲掉。
const stateStore = localforage.createInstance({ name: "infinite-canvas", storeName: "image_log_sync" });
const uploadedKeys = new Set<string>();
let queue: Promise<unknown> = Promise.resolve();

/** 推送、补传、拉取排成一队：上传不和下一次生成抢带宽，删除也一定排在同一条记录的上传之后。 */
function enqueue<T>(task: () => Promise<T>) {
    const next = queue.then(task);
    queue = next.catch(() => undefined);
    return next;
}

/** 生成结束后调用。先传图、图都传完才写记录，别的设备看到记录时原图一定已在云端；传失败的下次打开页面补传。 */
export function pushImageLog(log: SyncLog) {
    const marked = stateStore.setItem(`log:${log.id}`, true);
    return enqueue(async () => {
        await marked;
        await uploadLog(log);
    }).catch(() => undefined);
}

export function pushImageLogDeletes(ids: string[]) {
    const marked = Promise.all(ids.map((id) => stateStore.setItem(`delete:${id}`, true)));
    return enqueue(async () => {
        await marked;
        await sendDeletes(ids);
    }).catch(() => undefined);
}

/** 打开页面、切回页面、打开记录面板时调用：先补传上次没传完的，再拉别的设备的变化。返回本地记录有没有变。 */
export function syncImageLogs() {
    return enqueue(async () => {
        await flushPending().catch(() => undefined);
        return pull();
    }).catch(() => false);
}

/**
 * 本机有原图就大图、小图都用本机的。没有的（别的设备同步来的）：dataUrl 3 天内是云端预览图，之后退到缩略图；
 * thumbUrl 是云端缩略图，超过 30 天两者都没了。originalExpired 标出云端原图是否已过 3 天，界面据此置灰下载等按钮。
 */
export async function resolveSyncedImage(item: { dataUrl: string; storageKey?: string }, syncedAt?: number) {
    const dataUrl = await resolveImageUrl(item.storageKey, item.dataUrl);
    if (dataUrl || !item.storageKey || !syncedAt) return { dataUrl, thumbUrl: dataUrl, originalExpired: false };
    const age = Date.now() - syncedAt;
    const thumbUrl = age < THUMB_TTL_MS ? syncImageUrl("thumb", item.storageKey) : "";
    const originalExpired = age >= ORIGINAL_TTL_MS;
    return { dataUrl: originalExpired ? thumbUrl : syncImageUrl("preview", item.storageKey), thumbUrl, originalExpired };
}

/** 记录列表小图：本机有原图就用本机 512px 缩略图（第一次用到时生成），否则退到云端缩略图或记录里存的地址。 */
export async function resolveLogThumbUrl(item: { dataUrl: string; storageKey?: string }, syncedAt?: number) {
    return (item.storageKey && (await resolveImageThumbUrl(item.storageKey))) || (await resolveSyncedImage(item, syncedAt)).thumbUrl;
}

/** 云端预览图 / 缩略图换成本机原图：本机已有就直接用，否则从云端取回存进本机，之后不再依赖云端。 */
export async function ensureLocalImage(dataUrl: string, storageKey?: string) {
    if (!storageKey || !isSyncImageUrl(dataUrl)) return dataUrl;
    return (await resolveImageUrl(storageKey)) || setImageBlob(storageKey, await downloadSyncImage(storageKey));
}

async function uploadLog(log: SyncLog) {
    const keys = new Set([...(log.images || []), ...(log.references || [])].map((item) => item.storageKey).filter((key): key is string => Boolean(key)));
    for (const key of keys) {
        const blob = uploadedKeys.has(key) ? null : await getImageBlob(key);
        if (!blob) continue;
        // 缩略图、预览图生成失败不该卡住整条记录，别的设备那边只是少一张小图。
        const thumb = await getImageThumbBlob(key).catch(() => null);
        if (thumb) await uploadSyncImage("thumb", key, thumb);
        const preview = await resizeImage(blob, PREVIEW_SIZE).catch(() => null);
        if (preview) await uploadSyncImage("preview", key, preview);
        await uploadSyncImage("img", key, blob);
        uploadedKeys.add(key);
    }
    await pushSyncedImageLogs({ logs: [{ id: log.id, data: log }] });
    await stateStore.removeItem(`log:${log.id}`);
}

async function sendDeletes(ids: string[]) {
    for (let index = 0; index < ids.length; index += 100) {
        const chunk = ids.slice(index, index + 100);
        await pushSyncedImageLogs({ deletedIds: chunk });
        await Promise.all(chunk.map((id) => stateStore.removeItem(`delete:${id}`)));
    }
}

async function flushPending() {
    const keys = await stateStore.keys();
    const deletedIds = keys.filter((key) => key.startsWith("delete:")).map((key) => key.slice("delete:".length));
    if (deletedIds.length) await sendDeletes(deletedIds);
    for (const key of keys.filter((item) => item.startsWith("log:"))) {
        const log = await logStore.getItem<SyncLog>(key.slice("log:".length));
        if (log) await uploadLog(log);
        else await stateStore.removeItem(key);
    }
}

async function pull() {
    let cursor = (await stateStore.getItem<number>("cursor")) || 0;
    let since = { t: Math.max(0, cursor - PULL_OVERLAP_MS), id: "" };
    let changed = false;
    for (;;) {
        const { logs, pageSize } = await fetchSyncedImageLogs(since);
        for (const row of logs) {
            cursor = Math.max(cursor, row.updatedAt);
            const local = await logStore.getItem<SyncLog>(row.id);
            if (row.deleted) {
                if (!local) continue;
                await deleteStoredImages((local.images || []).map((image) => image.storageKey).filter((key): key is string => Boolean(key)));
                await logStore.removeItem(row.id);
                changed = true;
            } else if (local?.syncedAt !== row.updatedAt && !(await stateStore.getItem(`delete:${row.id}`))) {
                await logStore.setItem(row.id, { ...(JSON.parse(row.data) as SyncLog), syncedAt: row.updatedAt });
                changed = true;
            }
        }
        if (logs.length < pageSize) break;
        const last = logs[logs.length - 1];
        since = { t: last.updatedAt, id: last.id };
    }
    await stateStore.setItem("cursor", cursor);
    return changed;
}
