import localforage from "localforage";

import { STORAGE_NAME } from "@/constant/env";
import { collectStorageKeys } from "@/lib/canvas/canvas-export";
import { resizeImage } from "@/lib/image-utils";
import { downloadSyncImage, fetchDemoCanvas, putDemoCanvas, uploadSyncImage } from "@/services/api/image-sync";
import { getImageBlob, setImageBlob } from "@/services/image-storage";
import { useCanvasStore, type CanvasProject } from "@/stores/canvas/use-canvas-store";
import { useAssetStore } from "@/stores/use-asset-store";

export const demoCanvasQueryKey = ["admin", "demo", "canvas"];
// 和生图记录的预览图同一尺寸：同一张图在 demo/preview/ 下只存一份，体验示例记录和示例画布共用。
const PREVIEW_SIZE = 2560;
// 本机导入过哪一版示例画布、导成了哪个画布：同一版只导入一次。
const importedStore = localforage.createInstance({ name: STORAGE_NAME, storeName: "demo_canvas" });

/**
 * 发布前先把画布里的图压到长边 2560，算出访客要下载多少：访客可能在手机上打开，不传原图。
 * 逐张压、不并发，几十张 4K 图同时解码会把内存撑爆。本机已经没有的图跳过，视频、音频不发布。
 */
export async function prepareDemoCanvas(project: CanvasProject) {
    const keys = collectStorageKeys(project.nodes);
    const images: { key: string; blob: Blob }[] = [];
    for (const key of keys.filter((item) => item.startsWith("image:"))) {
        const blob = await getImageBlob(key);
        if (blob) images.push({ key, blob: await resizeImage(blob, PREVIEW_SIZE) });
    }
    return { images, bytes: images.reduce((sum, item) => sum + item.blob.size, 0), skippedMedia: keys.filter((key) => !key.startsWith("image:")).length };
}

/** 图全部传完再写画布，访客拿到的画布不会引用还没传上去的图。不带 chatSessions：画布助手的对话不给访客看。 */
export async function publishDemoCanvas(project: CanvasProject, { images, bytes }: Awaited<ReturnType<typeof prepareDemoCanvas>>) {
    for (const { key, blob } of images) await uploadSyncImage("preview", key, blob, true);
    const { nodes, connections, viewport, backgroundMode, showImageInfo } = project;
    await putDemoCanvas({ sourceId: project.id, title: project.title, updatedAt: Date.now(), bytes, images: images.map((item) => item.key), project: { nodes, connections, viewport, backgroundMode, showImageInfo } });
}

/**
 * 体验会话打开示例画布：这一版没导入过，就把图取回本机、导入成一个新画布，返回它的 id；没有示例画布返回空串。
 * 本机已有的图不覆盖：管理员在自己浏览器里打开体验链接时，原画布用的原图不会被换成压缩版，原画布本身也不动。
 * 管理员更新了示例，就换掉上一版导入的副本，访客在旧副本上的改动随之丢弃。
 */
export async function importDemoCanvas() {
    const canvas = await fetchDemoCanvas();
    if (!canvas) return "";
    const imported = await importedStore.getItem<{ version: number; projectId: string }>("imported");
    const { projects, importProject, deleteProjects } = useCanvasStore.getState();
    if (imported?.version === canvas.updatedAt && projects.some((project) => project.id === imported.projectId)) return imported.projectId;
    await Promise.all(canvas.images.map(async (key) => (await getImageBlob(key)) || setImageBlob(key, await downloadSyncImage(key, "preview"))));
    if (imported) deleteProjects([imported.projectId]);
    const projectId = importProject({ ...canvas.project, title: `示例：${canvas.title}` });
    await importedStore.setItem("imported", { version: canvas.updatedAt, projectId });
    if (imported) useAssetStore.getState().cleanupImages();
    return projectId;
}
