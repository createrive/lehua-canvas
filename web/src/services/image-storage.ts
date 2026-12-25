import localforage from "localforage";

import { nanoid } from "nanoid";
import { STORAGE_NAME } from "@/constant/env";
import { readImageMeta, resizeImage } from "@/lib/image-utils";

export type UploadedImage = {
    url: string;
    storageKey: string;
    width: number;
    height: number;
    bytes: number;
    mimeType: string;
};

const store = localforage.createInstance({ name: STORAGE_NAME, storeName: "image_files" });
// 原图的 512px 缩略图，键和原图相同。列表小图用它，免得为 32px 的格子把整张 4K 原图解码一遍。
const thumbStore = localforage.createInstance({ name: STORAGE_NAME, storeName: "image_thumbs" });
const objectUrls = new Map<string, string>();
const THUMB_SIZE = 512;
// 生成缩略图要解码整张原图，一屏几十张同时解码会把内存打满，所以排队一张一张来。
let thumbQueue: Promise<unknown> = Promise.resolve();

export async function uploadImage(input: string | Blob): Promise<UploadedImage> {
    const blob = typeof input === "string" ? await fetchImageBlob(input) : input;
    const storageKey = `image:${nanoid()}`;
    await store.setItem(storageKey, blob);
    const url = URL.createObjectURL(blob);
    objectUrls.set(storageKey, url);
    const meta = (await readBlobSize(blob)) || (await readImageMeta(url));
    return { url, storageKey, width: meta.width, height: meta.height, bytes: blob.size, mimeType: blob.type || "image/png" };
}

/**
 * 直接从图片数据读宽高。readImageMeta 3 秒没读出来就报 1024x1024，Midjourney 一次 4 张大 PNG 同时入库时
 * 经常超时，结果卡片和画布节点就拿到了假尺寸。这里不设超时，解码失败才退回 readImageMeta。
 */
async function readBlobSize(blob: Blob) {
    try {
        const bitmap = await createImageBitmap(blob);
        const size = { width: bitmap.width, height: bitmap.height };
        bitmap.close();
        return size;
    } catch {
        return null;
    }
}

export async function storeGeneratedImage(input: string | Blob): Promise<UploadedImage> {
    try {
        return await uploadImage(input);
    } catch (error) {
        if (typeof input !== "string") throw error;
        const meta = await readImageMeta(input);
        return { url: input, storageKey: "", width: meta.width, height: meta.height, bytes: 0, mimeType: meta.mimeType };
    }
}

export async function resolveImageUrl(storageKey?: string, fallback = "") {
    if (!storageKey) return fallback;
    const cached = objectUrls.get(storageKey);
    if (cached) return cached;
    const blob = await store.getItem<Blob>(storageKey);
    if (!blob) return fallback;
    const url = URL.createObjectURL(blob);
    objectUrls.set(storageKey, url);
    return url;
}

export async function getImageBlob(storageKey: string) {
    return store.getItem<Blob>(storageKey);
}

/** 原图的 512px 缩略图：第一次用到时从本机原图生成并存下，之后直接读。本机没有原图时返回 null。 */
export async function getImageThumbBlob(storageKey: string) {
    const cached = await thumbStore.getItem<Blob>(storageKey);
    if (cached) return cached;
    const task = thumbQueue.then(async () => {
        const existing = await thumbStore.getItem<Blob>(storageKey);
        if (existing) return existing;
        const original = await store.getItem<Blob>(storageKey);
        if (!original) return null;
        const thumb = await resizeImage(original, THUMB_SIZE);
        await thumbStore.setItem(storageKey, thumb);
        return thumb;
    });
    thumbQueue = task.catch(() => undefined);
    return task;
}

export async function resolveImageThumbUrl(storageKey: string) {
    const cacheKey = `thumb:${storageKey}`;
    const cached = objectUrls.get(cacheKey);
    if (cached) return cached;
    const blob = await getImageThumbBlob(storageKey).catch(() => null);
    if (!blob) return "";
    const url = URL.createObjectURL(blob);
    objectUrls.set(cacheKey, url);
    return url;
}

export async function setImageBlob(storageKey: string, blob: Blob) {
    await store.setItem(storageKey, blob);
    const url = URL.createObjectURL(blob);
    objectUrls.set(storageKey, url);
    return url;
}

export async function imageToDataUrl(image: { url?: string; dataUrl?: string; storageKey?: string }) {
    const url = image.dataUrl || (await resolveImageUrl(image.storageKey, image.url || ""));
    if (!url || url.startsWith("data:")) return url;
    return blobToDataUrl(await fetchImageBlob(url));
}

/**
 * A 200 is not proof of an image. A missing proxy (a dev server answering /api/* from the SPA
 * fallback) and an upstream error page both come back as HTML, and storing that yields a blob that
 * cannot decode — for which readImageMeta then reports its 1024x1024 default, so the result card
 * looks like a success and renders blank. Rejecting it here turns that into a real failure, and on
 * the proxy path lets the direct fetch below have a try.
 */
async function readImageResponse(response: Response) {
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (contentType && !contentType.startsWith("image/") && !contentType.startsWith("application/octet-stream")) {
        throw new Error("图片下载失败：返回的不是图片");
    }
    return response.blob();
}

export async function fetchImageBlob(url: string) {
    if (url.startsWith("http") && typeof window !== "undefined") {
        try {
            const response = await fetch(`/api/image-proxy?url=${encodeURIComponent(url)}`);
            if (response.ok) return await readImageResponse(response);
        } catch {
            // Fall back to direct fetch below.
        }
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error("图片下载失败");
    return readImageResponse(response);
}

export async function deleteStoredImages(keys: Iterable<string>) {
    await Promise.all(
        Array.from(new Set(keys)).map(async (key) => {
            for (const cacheKey of [key, `thumb:${key}`]) {
                const url = objectUrls.get(cacheKey);
                if (url) URL.revokeObjectURL(url);
                objectUrls.delete(cacheKey);
            }
            await Promise.all([store.removeItem(key), thumbStore.removeItem(key)]);
        }),
    );
}

export async function cleanupUnusedImages(usedData: unknown) {
    const usedKeys = collectImageStorageKeys(usedData);
    const unused: string[] = [];
    // 两个仓库都要扫：原图已经没了、只剩缩略图的键也要清掉。
    for (const target of [store, thumbStore]) {
        await target.iterate((_value, key) => {
            if (!usedKeys.has(key)) unused.push(key);
        });
    }
    await deleteStoredImages(unused);
}

export function collectImageStorageKeys(value: unknown, keys = new Set<string>()) {
    if (!value || typeof value !== "object") return keys;
    if ("storageKey" in value && typeof value.storageKey === "string" && value.storageKey.startsWith("image:")) keys.add(value.storageKey);
    Object.values(value).forEach((item) => (Array.isArray(item) ? item.forEach((child) => collectImageStorageKeys(child, keys)) : collectImageStorageKeys(item, keys)));
    return keys;
}

function blobToDataUrl(blob: Blob) {
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("读取图片失败"));
        reader.readAsDataURL(blob);
    });
}
