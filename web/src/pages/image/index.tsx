import { ArrowLeft, ArrowRight, BookOpen, CheckSquare, ClipboardPaste, Download, FolderPlus, History, ImagePlus, LoaderCircle, PenLine, Plus, SlidersHorizontal, Sparkles, Star, Trash2, TriangleAlert, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { App, Button, Checkbox, Drawer, Empty, Image, Modal, Tag, Tooltip, Typography } from "antd";
import localforage from "localforage";
import { saveAs } from "file-saver";

import { ImageReferenceMentionTextarea, type ImageReferenceMentionHandle } from "@/components/image-reference-mention-textarea";
import { ImageSettingsPanel } from "@/components/image-settings-panel";
import { ModelPicker } from "@/components/model-picker";
import { PromptSelectDialog } from "@/components/prompts/prompt-select-dialog";
import { AssetPickerModal, type InsertAssetPayload } from "@/components/canvas/asset-picker-modal";
import { useFileDrop } from "@/hooks/use-file-drop";
import { useSession } from "@/hooks/use-session";
import { canvasThemes } from "@/lib/canvas-theme";
import { checkerboardStyle, imageHasAlpha } from "@/lib/image-alpha";
import { remapImageReferenceMentions } from "@/lib/image-reference-mentions";
import { imageReferenceLabel } from "@/lib/image-reference-prompt";
import { modelOptionLabel, useConfigStore, useEffectiveConfig, type AiConfig } from "@/stores/use-config-store";
import { useThemeStore } from "@/stores/use-theme-store";
import { nanoid } from "nanoid";
import { formatBytes, formatDuration } from "@/lib/image-utils";
import { createEditTask, createGenerationTask, hidesUnusedImageSlots, imageRequestBatches, imageResultSlotCount, imageTaskTimeoutMessage, pollImageTask, supportsImageBackground, type GeneratedImageItem, type ImageGenerationTask } from "@/services/api/image";
import { useUnloadGuard } from "@/hooks/use-unload-guard";
import { deleteDemoImageLog } from "@/services/api/image-sync";
import { deleteStoredImages, fetchImageBlob, getImageBlob, storeGeneratedImage, uploadImage } from "@/services/image-storage";
import { useAssetStore } from "@/stores/use-asset-store";
import type { ReferenceImage } from "@/types/image";
import { ensureLocalImage, fetchDemoLogs, hideDemoLogs, publishDemoLog, pushImageLog, pushImageLogDeletes, resolveLogThumbUrl, resolveSyncedImage, syncImageLogs } from "./image-log-sync";

type GeneratedImage = {
    id: string;
    dataUrl: string;
    storageKey?: string;
    durationMs: number;
    width: number;
    height: number;
    bytes: number;
    mimeType?: string;
    /** Background mode this image was requested with, so the card can flag a cutout that never happened. */
    requestedBackground?: string;
    /** 别的设备同步来、云端原图又已过 3 天：本机只剩缩略图可看。 */
    originalExpired?: boolean;
    /** 同步来的图的云端 512px 缩略图，预览图加载不到时兜底；本机的图就是原图本身。 */
    thumbUrl?: string;
};

type GenerationResult = {
    id: string;
    /** hidden：nano-banana-3 拆图按最多层数预留、最后没交付的位置，不显示也不算失败。 */
    status: "pending" | "success" | "failed" | "hidden";
    image?: GeneratedImage;
    error?: string;
};

/** 一次提交对应一组结果位：Midjourney 一次出四张，四个位置共用一个任务。 */
type GenerationLogTask = { task: ImageGenerationTask; slotIndexes: number[] };

type GenerationLog = {
    id: string;
    createdAt: number;
    title: string;
    prompt: string;
    time: string;
    model: string;
    config: GenerationLogConfig;
    references: ReferenceImage[];
    durationMs: number;
    successCount: number;
    failCount: number;
    imageCount: number;
    size: string;
    quality: string;
    status: "生成中" | "成功" | "失败";
    /** 还没取回结果的上游任务。存下来，刷新后才追得回这次已经付过钱的生成。 */
    tasks?: GenerationLogTask[];
    images: GeneratedImage[];
    /** 从云端拉下来的记录才有：服务端写入时间，用来推算云端原图和缩略图还在不在。 */
    syncedAt?: number;
    /** 管理员挑的体验示例：图在不过期的 demo/ 下，记录每次从服务端取，不进本机记录库。 */
    demo?: boolean;
};

type GenerationLogConfig = Pick<AiConfig, "model" | "imageModel" | "quality" | "imageBackground" | "imageReference" | "imageResolution" | "imageSeries" | "imageLayers" | "size" | "count">;

type UpdateAiConfig = <K extends keyof AiConfig>(key: K, value: AiConfig[K]) => void;

const LOG_STORE_KEY = "infinite-canvas:image_generation_logs";
// 记录列表一次只渲染这么多条，每天上百条记录全铺出来，光列表小图就够卡。
const LOG_PAGE_SIZE = 50;
const RESULT_ACTION_BUTTON_CLASS = "min-w-0 px-1.5 [&_.ant-btn-icon]:shrink-0 [&>span:last-child]:min-w-0 [&>span:last-child]:truncate";
const logStore = localforage.createInstance({ name: "infinite-canvas", storeName: "image_generation_logs" });

export default function ImagePage() {
    const { message } = App.useApp();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const activeLogIdsRef = useRef<Set<string>>(new Set());
    const pollControllersRef = useRef<Set<AbortController>>(new Set());
    const resumedRef = useRef(false);
    const config = useConfigStore((state) => state.config);
    const effectiveConfig = useEffectiveConfig();
    const configHydrated = useConfigStore((state) => state.hydrated);
    const updateConfig = useConfigStore((state) => state.updateConfig);
    const isAiConfigReady = useConfigStore((state) => state.isAiConfigReady);
    const openConfigDialog = useConfigStore((state) => state.openConfigDialog);
    const addAsset = useAssetStore((state) => state.addAsset);
    const session = useSession().data;
    const syncEnabled = Boolean(session?.sync);
    const isDemo = session?.role === "demo";
    // 设体验示例要把图传上云端，所以只给开了同步的管理员。
    const canPickDemo = session?.role === "admin" && syncEnabled;
    const [prompt, setPrompt] = useState("");
    const [references, setReferences] = useState<ReferenceImage[]>([]);
    const promptRef = useRef<ImageReferenceMentionHandle>(null);
    const mentionReferences = useMemo(() => references.map((item, index) => ({ id: item.id, label: imageReferenceLabel(index), previewUrl: item.dataUrl, name: item.name })), [references]);
    // 编号跟着位置走，所以托盘一排序/删除，正文里的编号必须同一时刻改掉，否则它就指向别人了。
    // 追加参考图不会挪动已有下标，那几处仍然直接 setReferences。
    const reorderReferences = (next: ReferenceImage[]) => {
        const remapped = remapImageReferenceMentions(
            prompt,
            references.map((item) => item.id),
            next.map((item) => item.id),
        );
        if (remapped.value !== prompt) setPrompt(remapped.value);
        if (remapped.broken) message.warning(`提示词里有 ${remapped.broken} 处引用的参考图已被移除，请检查`);
        setReferences(next);
    };
    const [results, setResults] = useState<GenerationResult[]>([]);
    const [logs, setLogs] = useState<GenerationLog[]>([]);
    const [running, setRunning] = useState(false);
    const [logsOpen, setLogsOpen] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [promptDialogOpen, setPromptDialogOpen] = useState(false);
    const [assetPickerOpen, setAssetPickerOpen] = useState(false);
    const [startedAt, setStartedAt] = useState(0);
    const [elapsedMs, setElapsedMs] = useState(0);
    const [selectedLogIds, setSelectedLogIds] = useState<string[]>([]);
    const [previewLog, setPreviewLog] = useState<GenerationLog | null>(null);
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [demoLogs, setDemoLogs] = useState<GenerationLog[]>([]);
    const [demoSaving, setDemoSaving] = useState(false);
    const demoLogIds = useMemo(() => new Set(demoLogs.map((log) => log.id)), [demoLogs]);
    // 体验会话把示例并进记录列表；本机已有同一条时（管理员在自己浏览器里打开体验链接）用本机那条。
    const visibleLogs = useMemo(() => (isDemo ? [...logs, ...demoLogs.filter((demo) => !logs.some((log) => log.id === demo.id))].sort((a, b) => b.createdAt - a.createdAt) : logs), [isDemo, logs, demoLogs]);

    const model = effectiveConfig.imageModel || effectiveConfig.model;
    const canGenerate = Boolean(prompt.trim());
    const generationCount = Math.max(1, Math.min(10, Number(config.count) || 1));
    // Midjourney counts submissions, and each one fills four slots (a layered nano-banana-3 one per layer, plus one); every other model counts images.
    const resultSlotCount = imageResultSlotCount(generationCount, model, effectiveConfig.imageLayers);

    useEffect(() => {
        if (!running || !startedAt) return;
        const timer = window.setInterval(() => setElapsedMs(performance.now() - startedAt), 1000);
        return () => window.clearInterval(timer);
    }, [running, startedAt]);

    useEffect(() => {
        void refreshLogs();
    }, []);

    // 多端同步：打开本页、切回本页时自动拉取别的设备的新记录，顺带补传上次没传完的。
    useEffect(() => {
        if (!syncEnabled) return;
        const syncWhenVisible = () => {
            if (document.visibilityState === "visible") syncLogs();
        };
        syncLogs();
        document.addEventListener("visibilitychange", syncWhenVisible);
        return () => document.removeEventListener("visibilitychange", syncWhenVisible);
    }, [syncEnabled]);

    useEffect(() => {
        void loadDemoLogs();
    }, [isDemo, canPickDemo]);

    // 离开本页时把在跑的轮询停掉。不停的话，这些请求会脱离组件继续跑，而再回到本页时
    // activeLogIdsRef 是全新的，同一条记录又会另起一路——两路都跑完，同一张图会被存两份。
    useEffect(
        () => () => {
            pollControllersRef.current.forEach((controller) => controller.abort());
            pollControllersRef.current.clear();
        },
        [],
    );

    /**
     * 恢复只做一次，而且必须等配置从 IndexedDB 读出来——读完之前 effectiveConfig 还是默认值
     * （api.openai.com + 空 Key），这时候恢复只会把任务拿到 OpenAI 去查，收一串 CORS 失败。
     * 也别挂进 refreshLogs：那样刚存下的"生成中"记录会立刻又被当成待恢复任务捡起来，结果位被重置一遍。
     */
    useEffect(() => {
        if (!configHydrated || resumedRef.current) return;
        resumedRef.current = true;
        void refreshLogs().then(resumePendingLogs);
    }, [configHydrated]);

    // 生成中别让用户一不小心刷掉：同步渠道和 Gemini 拿不到任务句柄，刷新就是白花钱。
    useUnloadGuard(() => running);

    const addReferences = async (files?: FileList | File[] | null) => {
        const selectedFiles = Array.from(files || []);
        const imageFiles = selectedFiles.filter((file) => file.type.startsWith("image/"));
        // 拖进来的东西不挑：截图、文档、压缩包都可能落在这里，全被过滤掉时要说一声，
        // 否则只是没反应，用户不知道是没接住还是不支持。
        if (!imageFiles.length) {
            if (selectedFiles.length) message.error("只能添加图片文件");
            return;
        }
        const nextReferences = await Promise.all(
            imageFiles.map(async (file) => {
                const image = await uploadImage(file);
                return { id: nanoid(), name: file.name, type: image.mimeType, dataUrl: image.url, storageKey: image.storageKey };
            }),
        );
        setReferences((value) => [...value, ...nextReferences]);
    };

    // 整张左栏都接拖拽，落点只高亮参考图那一格——拖到一半松手落空是这类功能最常见的抱怨。
    const { dragging, dropHandlers } = useFileDrop((files) => void addReferences(files));

    const addReferencesFromClipboard = async () => {
        try {
            const items = await navigator.clipboard.read();
            const blobs = await Promise.all(items.flatMap((item) => item.types.filter((type) => type.startsWith("image/")).map((type) => item.getType(type))));
            if (!blobs.length) {
                message.error("剪切板里没有可读取的图片");
                return;
            }
            const nextReferences = await Promise.all(
                blobs.map(async (blob, index) => {
                    const image = await uploadImage(blob);
                    return { id: nanoid(), name: `clipboard-${index + 1}.png`, type: image.mimeType, dataUrl: image.url, storageKey: image.storageKey };
                }),
            );
            setReferences((value) => [...value, ...nextReferences]);
            message.success(`已读取 ${nextReferences.length} 张参考图`);
        } catch {
            message.error("剪切板里没有可读取的图片");
        }
    };

    const generate = async () => {
        const text = prompt.trim();
        if (!text) {
            message.error("请输入生图提示词");
            return;
        }
        if (!isAiConfigReady(effectiveConfig, model)) {
            message.warning("请先完成配置");
            openConfigDialog(true);
            return;
        }

        const snapshot = await buildRequestSnapshot();
        if (!snapshot) return;

        setElapsedMs(0);
        setRunning(true);
        setPreviewLog(null);
        setResults(Array.from({ length: resultSlotCount }, () => ({ id: nanoid(), status: "pending" })));
        const batchStartedAt = performance.now();
        setStartedAt(batchStartedAt);

        const batches = imageRequestBatches(resultSlotCount, model, snapshot.config.imageLayers);
        const created = await Promise.allSettled(
            batches.map(() => (snapshot.references.length ? createEditTask(snapshot.config, snapshot.text, snapshot.references) : createGenerationTask(snapshot.config, snapshot.text))),
        );

        const tasks: GenerationLogTask[] = [];
        const readyImages: GeneratedImage[] = [];
        let hiddenSlots = 0;
        let firstError = "";
        for (const [index, outcome] of created.entries()) {
            const slotIndexes = batches[index];
            if (outcome.status === "rejected") {
                const errorText = outcome.reason instanceof Error ? outcome.reason.message : "生成失败";
                firstError ||= errorText;
                failSlots(slotIndexes, errorText);
                continue;
            }
            // 同步渠道和 Gemini 当场就把图给了，没有任务 ID——这类请求天生不可恢复。
            if ("task" in outcome.value) tasks.push({ task: outcome.value.task, slotIndexes });
            else {
                const filled = await fillSlots(outcome.value.images, slotIndexes, snapshot, performance.now() - batchStartedAt);
                readyImages.push(...filled.images);
                hiddenSlots += filled.hidden;
            }
        }

        const log = buildLog({
            prompt: text,
            model,
            config: { ...snapshot.config, count: String(generationCount) },
            references: snapshot.references,
            durationMs: performance.now() - batchStartedAt,
            successCount: readyImages.length,
            failCount: resultSlotCount - hiddenSlots - readyImages.length - tasks.reduce((total, entry) => total + entry.slotIndexes.length, 0),
            // The "N 张" tag counts images, while config.count stays the panel's own unit —
            // for Midjourney a count of submissions — so it can be restored on replay as-is.
            requestedImageCount: resultSlotCount - hiddenSlots,
            status: tasks.length ? "生成中" : readyImages.length ? "成功" : "失败",
            images: readyImages,
            tasks,
        });
        // 先存再轮询：这一刻之后，就算刷新或断网，结果也追得回来。存不下也要继续轮询，但得说一声，
        // 因为这时候刷新就真的丢了。
        await saveLog(log).catch(() => message.error("生成记录保存失败，此时刷新页面可能拿不回结果"));
        if (!tasks.length) {
            readyImages.length ? message.success("图片已生成") : message.error(firstError || "生成失败");
            setRunning(false);
            return;
        }
        void settleGenerationLog(log, snapshot.config);
    };

    const failSlots = (slotIndexes: number[], error: string) => {
        setResults((value) => slotIndexes.reduce((results, slotIndex) => updateResultAt(results, slotIndex, { status: "failed", error }), value));
    };

    /** 把一次提交返回的图铺进它那一组结果位。返回真正存下来的图，和隐藏掉的位置数。 */
    const fillSlots = async (result: GeneratedImageItem[], slotIndexes: number[], snapshot: { config: AiConfig }, durationMs: number) => {
        // nano-banana-3 拆图按最多层数 +1 预留了位置，没交付的层直接隐藏，不算失败。
        const hideMissing = hidesUnusedImageSlots(snapshot.config.model, slotIndexes.length);
        const images = await Promise.all(
            slotIndexes.map(async (slotIndex, offset) => {
                const image = result[offset];
                // A submission that came back with fewer images than the group expects leaves the
                // trailing slots empty; report those rather than showing them as stuck pending.
                if (!image) {
                    setResults((value) => updateResultAt(value, slotIndex, hideMissing ? { status: "hidden" } : { status: "failed", error: "接口没有返回图片" }));
                    return null;
                }
                const stored = await storeGeneratedImage(image.dataUrl);
                const nextImage: GeneratedImage = { id: image.id, dataUrl: stored.url, storageKey: stored.storageKey, durationMs, width: stored.width, height: stored.height, bytes: stored.bytes, mimeType: stored.mimeType, requestedBackground: supportsImageBackground(snapshot.config) ? snapshot.config.imageBackground : undefined };
                setResults((value) => updateResultAt(value, slotIndex, { status: "success", image: nextImage }));
                return nextImage;
            }),
        );
        const stored = images.filter((image): image is GeneratedImage => Boolean(image));
        return { images: stored, hidden: hideMissing ? slotIndexes.length - stored.length : 0 };
    };

    /**
     * 轮询这条记录里还没结束的任务，把图铺回结果位并写终局状态。
     * 首次生成和刷新后的恢复共用这一份；activeLogIdsRef 挡住重复轮询。
     */
    const settleGenerationLog = async (log: GenerationLog, configOverride?: AiConfig) => {
        if (!log.tasks?.length || activeLogIdsRef.current.has(log.id)) return;
        const taskConfig = configOverride || { ...effectiveConfig, ...log.config, model: log.model, count: "1" };
        // 渠道可能在两次打开之间被删掉或改了，这时会悄悄回退到默认渠道，把任务拿到 api.openai.com 去查。
        // 宁可直说，也不要对着错的地址轮询十分钟。
        if (!log.tasks.every((entry) => isAiConfigReady(taskConfig, entry.task.model))) {
            failSlots(
                log.tasks.flatMap((entry) => entry.slotIndexes),
                "生成所用的渠道配置已变更，无法继续获取这次的结果",
            );
            await saveLog({ ...log, tasks: undefined, status: log.images.length ? "成功" : "失败" });
            return;
        }
        activeLogIdsRef.current.add(log.id);
        const controller = new AbortController();
        pollControllersRef.current.add(controller);
        setRunning(true);
        setStartedAt((value) => value || performance.now());
        const images = [...log.images];
        const stillPending: GenerationLogTask[] = [];
        let hiddenSlots = 0;
        let canceled = false;
        try {
            await Promise.all(
                log.tasks.map(async (entry) => {
                    try {
                        const outcome = await pollImageTask(taskConfig, entry.task, { signal: controller.signal });
                        if (outcome.status === "deadline") {
                            // 上游没报错，只是比我们愿意等的时间慢：句柄留着，重进页面会接着取。
                            stillPending.push(entry);
                            failSlots(entry.slotIndexes, `${imageTaskTimeoutMessage(outcome.detail)}（重新打开本页会继续获取结果）`);
                            return;
                        }
                        const filled = await fillSlots(outcome.result, entry.slotIndexes, { config: taskConfig }, Date.now() - log.createdAt);
                        images.push(...filled.images);
                        hiddenSlots += filled.hidden;
                    } catch (error) {
                        if (isCanceledError(error)) {
                            canceled = true;
                            return;
                        }
                        failSlots(entry.slotIndexes, error instanceof Error ? error.message : "生成失败");
                    }
                }),
            );
            // 离开本页导致的中止：记录还是"生成中"、句柄也还在，什么都不写，下次进来原样接着取。
            if (canceled) return;
            const pendingSlots = stillPending.reduce((total, entry) => total + entry.slotIndexes.length, 0);
            await saveLog({
                ...log,
                tasks: stillPending.length ? stillPending : undefined,
                status: stillPending.length ? "生成中" : images.length ? "成功" : "失败",
                images,
                successCount: images.length,
                imageCount: log.imageCount - hiddenSlots,
                failCount: Math.max(0, log.imageCount - hiddenSlots - images.length - pendingSlots),
                durationMs: Date.now() - log.createdAt,
            });
            if (!stillPending.length) images.length ? message.success("图片已生成") : message.error("生成失败");
        } finally {
            pollControllersRef.current.delete(controller);
            activeLogIdsRef.current.delete(log.id);
            if (!activeLogIdsRef.current.size) {
                setRunning(false);
                setStartedAt(0);
            }
        }
    };

    const resumePendingLogs = async (items: GenerationLog[]) => {
        let restoredResults = false;
        for (const pending of items) {
            if (pending.status !== "生成中" || !pending.tasks?.length || activeLogIdsRef.current.has(pending.id)) continue;
            const log = await resolveLogImages(pending);
            // items 是按时间倒序的，所以画面上铺的是最近那一条；更早的记录照样在后台取回结果。
            if (!restoredResults) {
                restoredResults = true;
                setResults(Array.from({ length: log.imageCount || log.images.length }, (_, index) => (log.images[index] ? { id: log.images[index].id, status: "success" as const, image: log.images[index] } : { id: nanoid(), status: "pending" as const })));
            }
            void settleGenerationLog(log);
        }
    };

    const downloadImage = async (image: GeneratedImage, index: number) => {
        const fileName = `image-${index + 1}.${imageExtension(image)}`;
        try {
            if (image.storageKey) {
                const blob = await getImageBlob(image.storageKey);
                if (blob) {
                    saveAs(blob, fileName);
                    return;
                }
            }
            if (image.dataUrl.startsWith("http")) {
                const blob = await fetchImageBlob(image.dataUrl);
                saveAs(blob, fileName);
                return;
            }
            saveAs(image.dataUrl, fileName);
        } catch {
            message.error("下载失败，请稍后重试");
        }
    };

    const addResultToReferences = async (image: GeneratedImage, index: number) => {
        const stored = await uploadImage(image.dataUrl);
        setReferences((value) => [...value, { id: nanoid(), name: `result-${index + 1}.png`, type: stored.mimeType, dataUrl: stored.url, storageKey: stored.storageKey }]);
        message.success("已加入参考图");
    };

    const saveResultToAssets = async (image: GeneratedImage, index: number) => {
        const stored = await uploadImage(image.dataUrl);
        addAsset({
            kind: "image",
            title: `生成结果 ${index + 1}`,
            coverUrl: stored.url,
            tags: [],
            source: "生图工作台",
            data: { dataUrl: stored.url, storageKey: stored.storageKey, width: stored.width, height: stored.height, bytes: stored.bytes, mimeType: stored.mimeType },
            metadata: { source: "image-page", prompt },
        });
        message.success("已加入我的素材");
    };

    const insertPickedAsset = async (payload: InsertAssetPayload) => {
        if (payload.kind === "text") {
            setPrompt(payload.content);
        } else if (payload.kind === "image") {
            const stored = await uploadImage(payload.dataUrl);
            setReferences((value) => [...value, { id: nanoid(), name: payload.title, type: stored.mimeType, dataUrl: stored.url, storageKey: stored.storageKey }]);
        } else {
            message.warning("生图工作台只能使用文本或图片素材");
        }
        setAssetPickerOpen(false);
    };

    const createSession = () => {
        setPrompt("");
        setReferences([]);
        setResults([]);
        setElapsedMs(0);
        setStartedAt(0);
        setSelectedLogIds([]);
        setPreviewLog(null);
    };

    const deleteSelectedLogs = () => {
        const imageKeys = logs.filter((log) => selectedLogIds.includes(log.id)).flatMap((log) => log.images.map((image) => image.storageKey).filter((key): key is string => Boolean(key)));
        void Promise.all([deleteStoredImages(imageKeys), ...selectedLogIds.map((id) => logStore.removeItem(id))]).then(refreshLogs);
        if (syncEnabled) void pushImageLogDeletes(selectedLogIds);
        // 体验示例：访客删掉只在本机藏起来；管理员删掉自己的记录时对应的示例一起取消，免得留下再也管不到的示例。
        const demoIds = selectedLogIds.filter((id) => demoLogIds.has(id));
        if (demoIds.length) {
            setDemoLogs((value) => value.filter((log) => !demoIds.includes(log.id)));
            if (isDemo) void hideDemoLogs(demoIds);
            else void Promise.all(demoIds.map(deleteDemoImageLog)).catch((error) => message.error(`体验示例取消失败：${error instanceof Error ? error.message : "请稍后重试"}`));
        }
        if (previewLog && selectedLogIds.includes(previewLog.id)) {
            setPreviewLog(null);
            setResults([]);
        }
        setSelectedLogIds([]);
        setDeleteConfirmOpen(false);
    };

    const saveLog = async (log: GenerationLog) => {
        const stored = serializeLog(log);
        await logStore.setItem(log.id, stored);
        await refreshLogs();
        // 只推出了结果的记录：生成中的推过去，别的设备会拿它自己的渠道配置接着轮询这个任务。
        if (syncEnabled && log.status !== "生成中") void pushImageLog(stored);
    };

    const syncLogs = () => {
        if (!syncEnabled) return;
        void syncImageLogs().then((changed) => {
            if (changed) void refreshLogs();
        });
    };

    const refreshLogs = async () => {
        const nextLogs = await readStoredLogs();
        setLogs(nextLogs);
        return nextLogs;
    };

    // 体验会话取要显示的示例；管理员只需要知道哪些记录已是示例。
    const loadDemoLogs = async () => {
        if (!isDemo && !canPickDemo) return;
        const items = await fetchDemoLogs<Partial<GenerationLog>>(canPickDemo).catch(() => null);
        if (items) setDemoLogs(await Promise.all(items.map(normalizeLog)));
    };

    const toggleDemoLog = async (log: GenerationLog) => {
        const picked = demoLogIds.has(log.id);
        setDemoSaving(true);
        try {
            await (picked ? deleteDemoImageLog(log.id) : publishDemoLog(log.id));
            await loadDemoLogs();
            message.success(picked ? "已取消体验示例" : "已设为体验示例");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "操作失败，请稍后重试");
        } finally {
            setDemoSaving(false);
        }
    };

    const previewGenerationLog = async (target: GenerationLog) => {
        const log = await resolveLogImages(target);
        setPreviewLog(log);
        setLogsOpen(false);
        setPrompt(log.prompt);
        // 本机和云端都已没有这张参考图时（同步来的记录超过 30 天），留在托盘里只会是一格空白。
        setReferences((log.references || []).filter((item) => item.dataUrl));
        if (log.config.imageModel || log.model) updateConfig("imageModel", log.config.imageModel || log.model);
        if (log.config.quality) updateConfig("quality", log.config.quality);
        if (log.config.imageBackground) updateConfig("imageBackground", log.config.imageBackground);
        if (log.config.imageReference) updateConfig("imageReference", log.config.imageReference);
        if (log.config.imageResolution) updateConfig("imageResolution", log.config.imageResolution);
        if (log.config.imageSeries) updateConfig("imageSeries", log.config.imageSeries);
        if (log.config.imageLayers) updateConfig("imageLayers", log.config.imageLayers);
        if (log.config.size) updateConfig("size", log.config.size);
        if (log.config.count) updateConfig("count", log.config.count);
        const images: GenerationResult[] = log.images.map((image) => ({ id: image.id, status: "success", image: { ...image, requestedBackground: image.requestedBackground || (supportsImageBackground(config, log.config.imageModel || log.model) ? log.config.imageBackground : undefined) } }));
        // 还在生成中的记录：把没回来的位置留成转圈，轮询结束时会自己填上。
        setResults(log.status === "生成中" ? [...images, ...Array.from({ length: Math.max(0, log.imageCount - images.length) }, () => ({ id: nanoid(), status: "pending" as const }))] : images);
    };

    const buildRequestSnapshot = async () => {
        const text = prompt.trim();
        if (!text) {
            message.error("请输入生图提示词");
            return null;
        }
        if (!isAiConfigReady(effectiveConfig, model)) {
            message.warning("请先完成配置");
            openConfigDialog(true);
            return null;
        }
        try {
            // 别的设备同步来的记录，托盘里放的是云端缩略图，发请求前换回原图。
            const resolved = await Promise.all(references.map(async (item) => ({ ...item, dataUrl: await ensureLocalImage(item.dataUrl, item.storageKey) })));
            return { text, config: { ...effectiveConfig, model, count: "1" }, references: resolved };
        } catch (error) {
            message.error(`参考图读取失败：${error instanceof Error ? error.message : "请移除后重试"}`);
            return null;
        }
    };

    /**
     * 重试单个结果位：单独发一次新请求，和整批生成一样先存句柄再轮询。
     * Midjourney 一次出四张，但重试只补这一个位置，所以多出来的图会被丢掉——和以前一致。
     */
    const retryResult = async (index: number) => {
        const snapshot = await buildRequestSnapshot();
        if (!snapshot) return;
        setPreviewLog(null);
        setResults((value) => updateResultAt(value, index, { status: "pending", error: undefined, image: undefined }));
        const controller = new AbortController();
        pollControllersRef.current.add(controller);
        try {
            const created = snapshot.references.length
                ? await createEditTask(snapshot.config, snapshot.text, snapshot.references, undefined, { signal: controller.signal })
                : await createGenerationTask(snapshot.config, snapshot.text, { signal: controller.signal });
            if ("images" in created) {
                await fillSlots(created.images, [index], snapshot, 0);
                return;
            }
            const startedAtMs = performance.now();
            const outcome = await pollImageTask(snapshot.config, created.task, { signal: controller.signal });
            if (outcome.status === "deadline") {
                failSlots([index], imageTaskTimeoutMessage(outcome.detail));
                return;
            }
            await fillSlots(outcome.result, [index], snapshot, performance.now() - startedAtMs);
        } catch (error) {
            if (isCanceledError(error)) return;
            failSlots([index], error instanceof Error ? error.message : "生成失败");
        } finally {
            pollControllersRef.current.delete(controller);
        }
    };

    return (
        <div className="flex h-full flex-col overflow-hidden bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
            <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 lg:grid-cols-[300px_minmax(0,1fr)] lg:overflow-hidden xl:grid-cols-[320px_minmax(0,1fr)]">
                <aside className="thin-scrollbar hidden min-h-0 overflow-y-auto rounded-lg border border-stone-200 bg-card p-4 shadow-sm dark:border-stone-800 lg:block">
                    <LogPanel
                        logs={visibleLogs}
                        demoLogIds={demoLogIds}
                        selectedLogIds={selectedLogIds}
                        activeLogId={previewLog?.id}
                        onSelectedLogIdsChange={setSelectedLogIds}
                        onCreateSession={createSession}
                        onDeleteSelected={() => setDeleteConfirmOpen(true)}
                        onPreviewLog={(log) => void previewGenerationLog(log)}
                    />
                </aside>

                <section className="grid gap-3 lg:min-h-0 lg:overflow-hidden xl:grid-cols-[420px_minmax(0,1fr)]">
                    <div className="thin-scrollbar flex flex-col rounded-lg border border-stone-200 bg-card p-4 shadow-sm dark:border-stone-800 lg:min-h-0 lg:overflow-y-auto" {...dropHandlers}>
                        <div>
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h1 className="text-2xl font-semibold text-stone-950 dark:text-stone-100">生图工作台</h1>
                                </div>
                                <div className="flex shrink-0 gap-2 lg:hidden">
                                    <Button
                                        icon={<History className="size-4" />}
                                        onClick={() => {
                                            setLogsOpen(true);
                                            syncLogs();
                                        }}
                                    >
                                        记录
                                    </Button>
                                    <Button icon={<SlidersHorizontal className="size-4" />} onClick={() => setSettingsOpen(true)}>
                                        参数
                                    </Button>
                                </div>
                            </div>
                        </div>

                        <div className="mt-6 space-y-5">
                            <div>
                                <div className="mb-2 flex items-center justify-between gap-3">
                                    <span className="text-base font-semibold">提示词</span>
                                    <div className="flex gap-2">
                                        <Button size="small" icon={<BookOpen className="size-3.5" />} onClick={() => setPromptDialogOpen(true)}>
                                            查看提示词库
                                        </Button>
                                        <Button size="small" icon={<FolderPlus className="size-3.5" />} onClick={() => setAssetPickerOpen(true)}>
                                            查看我的素材
                                        </Button>
                                    </div>
                                </div>
                                <ImageReferenceMentionTextarea
                                    ref={promptRef}
                                    value={prompt}
                                    references={mentionReferences}
                                    onChange={setPrompt}
                                    rows={7}
                                    placeholder={references.length ? "描述画面主体、风格、构图、光线和用途，输入 @ 引用参考图" : "描述画面主体、风格、构图、光线和用途"}
                                />
                            </div>

                            <div className="min-w-0">
                                <div className="mb-2 flex items-center justify-between gap-3">
                                    <span className="text-base font-semibold">参考图</span>
                                    <div className="flex gap-2">
                                        <Button size="small" icon={<ClipboardPaste className="size-3.5" />} onClick={() => void addReferencesFromClipboard()}>
                                            剪切板
                                        </Button>
                                        <Button size="small" icon={<Upload className="size-3.5" />} onClick={() => fileInputRef.current?.click()}>
                                            上传
                                        </Button>
                                    </div>
                                </div>
                                <div
                                    className={`hover-scrollbar hover-scrollbar-hint flex min-h-24 w-full min-w-0 max-w-full gap-2 overflow-x-scroll overflow-y-hidden rounded-lg border border-dashed p-2 pb-3 transition-colors overscroll-x-contain ${dragging ? "border-stone-900 bg-stone-100 dark:border-stone-200 dark:bg-stone-900" : "border-stone-300 dark:border-stone-700"}`}
                                    onWheel={(event) => {
                                        if (event.currentTarget.scrollWidth <= event.currentTarget.clientWidth) return;
                                        event.preventDefault();
                                        event.currentTarget.scrollLeft += event.deltaY;
                                    }}
                                >
                                    {references.map((item, index) => (
                                        <div key={item.id} className="group relative size-20 shrink-0 overflow-hidden rounded-md border border-stone-200 dark:border-stone-800">
                                            <button type="button" className="block size-full cursor-pointer" onClick={() => promptRef.current?.insertLabel(imageReferenceLabel(index))} title={`在提示词里引用 ${imageReferenceLabel(index)}`}>
                                                <img src={item.dataUrl} alt={item.name} className="size-full object-cover" />
                                            </button>
                                            <span className="pointer-events-none absolute left-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">{imageReferenceLabel(index)}</span>
                                            <ReferenceOrderButtons index={index} total={references.length} onMove={(offset) => reorderReferences(moveListItem(references, index, offset))} />
                                            <button
                                                type="button"
                                                className="absolute right-1 top-1 hidden size-6 items-center justify-center rounded bg-black/60 text-white group-hover:flex"
                                                onClick={() => reorderReferences(references.filter((ref) => ref.id !== item.id))}
                                                aria-label="移除参考图"
                                            >
                                                <Trash2 className="size-3.5" />
                                            </button>
                                        </div>
                                    ))}
                                    {!references.length ? <div className="flex min-w-full items-center justify-center text-sm text-stone-500">{dragging ? "松开即可添加参考图" : "暂无参考图，可直接把图片拖进来"}</div> : null}
                                </div>
                            </div>

                            <div className="flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm dark:border-stone-800 dark:bg-stone-900 sm:hidden">
                                <span className="truncate text-stone-500 dark:text-stone-400">
                                    {modelOptionLabel(effectiveConfig, model)} · {effectiveConfig.size}
                                </span>
                                <Button size="small" type="text" icon={<SlidersHorizontal className="size-4" />} onClick={() => setSettingsOpen(true)}>
                                    调整
                                </Button>
                            </div>

                            <div className="hidden gap-4 sm:grid sm:grid-cols-2">
                                <GenerationSettings config={effectiveConfig} model={model} updateConfig={updateConfig} openConfigDialog={openConfigDialog} hasReferences={references.length > 0} />
                            </div>
                        </div>

                        <div className="mt-auto pt-6">
                            <Button type="primary" size="large" block icon={<Sparkles className="size-4" />} loading={running} disabled={!canGenerate || running} onClick={() => void generate()}>
                                开始生成
                            </Button>
                        </div>
                    </div>

                    <div className="thin-scrollbar rounded-lg border border-stone-200 bg-card p-4 shadow-sm dark:border-stone-800 lg:min-h-0 lg:overflow-y-auto lg:p-5">
                        <div className="mb-4 flex items-center justify-between gap-3">
                            <div>
                                <h2 className="text-xl font-semibold">生成结果</h2>
                            </div>
                            <div className="flex items-center gap-2">
                                {canPickDemo && previewLog && previewLog.status !== "生成中" ? (
                                    <Button size="small" icon={<Star className="size-3.5" />} loading={demoSaving} onClick={() => void toggleDemoLog(previewLog)}>
                                        {demoLogIds.has(previewLog.id) ? "取消体验示例" : "设为体验示例"}
                                    </Button>
                                ) : null}
                                {running ? <Tag className="m-0 px-2 py-1">等待 {formatDuration(elapsedMs)}</Tag> : null}
                            </div>
                        </div>
                        {results.length ? (
                            <div className="grid items-start gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                                {results.map((result, index) =>
                                    result.status === "hidden" ? null : result.status === "success" && result.image ? (
                                        <ResultImageCard key={result.id} image={result.image} index={index} onEdit={addResultToReferences} onDownload={downloadImage} onSaveAsset={saveResultToAssets} />
                                    ) : result.status === "failed" ? (
                                        <FailedImageCard key={result.id} error={result.error || "生成失败"} onRetry={() => retryResult(index)} />
                                    ) : (
                                        <PendingImageCard key={result.id} />
                                    ),
                                )}
                            </div>
                        ) : (
                            <div className="flex min-h-[320px] flex-col items-center justify-center rounded-lg border border-dashed border-stone-300 text-center dark:border-stone-700 lg:min-h-[560px]">
                                <ImagePlus className="mb-4 size-11 text-stone-400" />
                                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有生成图片" />
                            </div>
                        )}
                    </div>
                </section>
            </main>
            <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(event) => {
                    void addReferences(event.target.files);
                    event.target.value = "";
                }}
            />
            <Drawer title="生成记录" placement="bottom" size="large" open={logsOpen} onClose={() => setLogsOpen(false)}>
                <LogPanel
                    logs={visibleLogs}
                    demoLogIds={demoLogIds}
                    selectedLogIds={selectedLogIds}
                    activeLogId={previewLog?.id}
                    onSelectedLogIdsChange={setSelectedLogIds}
                    onCreateSession={createSession}
                    onDeleteSelected={() => setDeleteConfirmOpen(true)}
                    onPreviewLog={(log) => void previewGenerationLog(log)}
                />
            </Drawer>
            <Drawer title="参数" placement="bottom" size="82vh" open={settingsOpen} onClose={() => setSettingsOpen(false)}>
                <div className="grid grid-cols-2 gap-3 pb-4">
                    <GenerationSettings config={effectiveConfig} model={model} updateConfig={updateConfig} openConfigDialog={openConfigDialog} hasReferences={references.length > 0} />
                </div>
            </Drawer>
            <PromptSelectDialog open={promptDialogOpen} onOpenChange={setPromptDialogOpen} onSelect={setPrompt} />
            <AssetPickerModal open={assetPickerOpen} defaultTab="my-assets" onInsert={(payload) => void insertPickedAsset(payload)} onClose={() => setAssetPickerOpen(false)} />
            <Modal title="删除生成记录" open={deleteConfirmOpen} onCancel={() => setDeleteConfirmOpen(false)} onOk={deleteSelectedLogs} okText="删除" okButtonProps={{ danger: true }} cancelText="取消">
                确定删除选中的 {selectedLogIds.length} 条生成记录吗？
                {canPickDemo && selectedLogIds.some((id) => demoLogIds.has(id)) ? "其中的体验示例会一并取消。" : null}
            </Modal>
        </div>
    );
}

function GenerationSettings({ config, model, updateConfig, openConfigDialog, hasReferences }: { config: AiConfig; model: string; updateConfig: UpdateAiConfig; openConfigDialog: (shouldPromptContinue?: boolean) => void; hasReferences: boolean }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];

    return (
        <>
            <label className="col-span-2 block min-w-0 sm:col-span-1">
                <span className="mb-1.5 block text-sm font-semibold sm:mb-2 sm:text-base">模型</span>
                <ModelPicker config={config} value={model} onChange={(value) => updateConfig("imageModel", value)} capability="image" fullWidth onMissingConfig={() => openConfigDialog(false)} />
            </label>
            <div className="col-span-2">
                <ImageSettingsPanel config={config} imageModel={model} onConfigChange={(key, value) => updateConfig(key, value)} theme={theme} showTitle={false} className="space-y-4" maxCount={10} hasReferences={hasReferences} />
            </div>
        </>
    );
}

function ResultImageCard({
    image,
    index,
    onEdit,
    onDownload,
    onSaveAsset,
}: {
    image: GeneratedImage;
    index: number;
    onEdit: (image: GeneratedImage, index: number) => void;
    onDownload: (image: GeneratedImage, index: number) => void | Promise<void>;
    onSaveAsset: (image: GeneratedImage, index: number) => void;
}) {
    const { message } = App.useApp();
    const themeName = useThemeStore((state) => state.theme);
    const [hasAlpha, setHasAlpha] = useState<boolean | undefined>(undefined);
    const [originalUrl, setOriginalUrl] = useState("");
    // Same best-effort caveat as the canvas: `background: transparent` is a request, not a guarantee,
    // and a failed cutout comes back as a plain RGB file with nothing in the response to say so.
    const missingTransparency = image.requestedBackground === "transparent" && hasAlpha === false;
    const aspectRatio = `${image.width || 1} / ${image.height || 1}`;

    // 别的设备同步来的图，网格和点开的大图都用云端预览图；下载、加入参考图、添加到素材时才去取原图，取回后存进本机。
    // 本机自己的图 ensureLocalImage 原样返回，行为和以前一样。
    const runWithOriginal = async (action?: (image: GeneratedImage, index: number) => void | Promise<void>) => {
        try {
            const url = await ensureLocalImage(image.dataUrl, image.storageKey);
            if (url !== image.dataUrl) setOriginalUrl(url);
            await action?.({ ...image, dataUrl: url }, index);
        } catch (error) {
            message.error(error instanceof Error ? error.message : "原图读取失败");
        }
    };

    useEffect(() => {
        let active = true;
        setHasAlpha(undefined);
        void imageHasAlpha(image.dataUrl).then((result) => {
            if (active) setHasAlpha(result);
        });
        return () => {
            active = false;
        };
    }, [image.dataUrl]);

    return (
        <div className="overflow-hidden rounded-lg border border-stone-200 bg-background dark:border-stone-800">
            <div className="relative" style={hasAlpha === true ? checkerboardStyle(themeName) : undefined}>
                {image.dataUrl ? (
                    // 宽度要强制撑满：antd 的外框最多只有图片本身那么宽，图比格子小时右边会空一块。
                    // fallback 兜住预览图上线前就同步过来、云端只有缩略图的记录。
                    // 按图片自己的宽高比显示，不再裁成正方形。
                    <Image src={originalUrl || image.dataUrl} fallback={image.thumbUrl} width="100%" alt={`生成结果 ${index + 1}`} className="object-cover" style={{ aspectRatio }} />
                ) : (
                    <div className="flex items-center justify-center text-sm text-stone-500 dark:text-stone-400" style={{ aspectRatio }}>
                        图片已过期
                    </div>
                )}
                {missingTransparency ? (
                    <Tooltip title="这次请求要求了透明背景，但返回的图片没有透明通道——模型没能把主体抠出来。换更简单的单一主体，或去掉提示词里的环境光/背景描述后重试。">
                        <div className="pointer-events-auto absolute left-2 top-2 z-10 flex h-7 items-center gap-1 rounded-full border border-stone-200 bg-white/90 px-2 text-[11px] font-medium text-stone-600 shadow-sm backdrop-blur-md dark:border-stone-700 dark:bg-stone-900/90 dark:text-stone-300">
                            <TriangleAlert className="size-3.5 shrink-0 text-amber-600" />
                            <span className="whitespace-nowrap">未抠出透明</span>
                        </div>
                    </Tooltip>
                ) : null}
            </div>
            <div className="space-y-2 border-t border-stone-200 px-3 py-2.5 dark:border-stone-800">
                <div className="flex min-w-0 gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                    <span>
                        {image.width}x{image.height}
                    </span>
                    <span>{formatBytes(image.bytes)}</span>
                    <span>{formatDuration(image.durationMs)}</span>
                    {image.originalExpired ? (
                        <Tooltip title="云端原图只保留 3 天，现在只有生成它的设备上还有原图">
                            <span className="text-amber-600 dark:text-amber-400">原图已过期</span>
                        </Tooltip>
                    ) : null}
                </div>
                <div className="grid min-w-0 grid-cols-3 gap-2">
                    <Tooltip title="添加到素材">
                        <Button className={RESULT_ACTION_BUTTON_CLASS} size="small" icon={<FolderPlus className="size-3.5" />} disabled={image.originalExpired} onClick={() => void runWithOriginal(onSaveAsset)}>
                            添加到素材
                        </Button>
                    </Tooltip>
                    <Tooltip title="加入参考图">
                        <Button className={RESULT_ACTION_BUTTON_CLASS} size="small" icon={<PenLine className="size-3.5" />} disabled={image.originalExpired} onClick={() => void runWithOriginal(onEdit)}>
                            加入参考图
                        </Button>
                    </Tooltip>
                    <Tooltip title="下载">
                        <Button className={RESULT_ACTION_BUTTON_CLASS} size="small" icon={<Download className="size-3.5" />} disabled={image.originalExpired} onClick={() => void runWithOriginal(onDownload)}>
                            下载
                        </Button>
                    </Tooltip>
                </div>
            </div>
        </div>
    );
}

function PendingImageCard() {
    return (
        <div className="relative aspect-square overflow-hidden rounded-lg border border-dashed border-stone-300 bg-stone-50 dark:border-stone-700 dark:bg-stone-900">
            <div
                className="absolute inset-0 opacity-60"
                style={{
                    backgroundImage: "radial-gradient(circle, rgba(120,113,108,0.35) 1.4px, transparent 1.6px)",
                    backgroundSize: "16px 16px",
                }}
            />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-stone-500 dark:text-stone-400">
                <LoaderCircle className="size-6 animate-spin" />
                <span>生成中</span>
            </div>
        </div>
    );
}

function FailedImageCard({ error, onRetry }: { error: string; onRetry: () => void }) {
    return (
        <div className="overflow-hidden rounded-lg border border-red-200 bg-red-50 dark:border-red-950 dark:bg-red-950/20">
            <div className="flex aspect-square flex-col items-center justify-center gap-3 p-5 text-center">
                <div className="text-sm font-medium text-red-600 dark:text-red-300">生成失败</div>
                <Typography.Paragraph ellipsis={{ rows: 4 }} className="!mb-0 !text-xs !text-red-500 dark:!text-red-300">
                    {error}
                </Typography.Paragraph>
            </div>
            <div className="flex justify-end border-t border-red-200 p-3 dark:border-red-950">
                <Button size="small" danger onClick={onRetry}>
                    重试
                </Button>
            </div>
        </div>
    );
}

/** 离开页面导致的中止，不是生成失败：文案由 readAxiosError 统一成"请求已取消"。 */
function isCanceledError(error: unknown) {
    return error instanceof Error && (error.message === "请求已取消" || error.name === "AbortError");
}

function updateResultAt(results: GenerationResult[], index: number, next: Partial<GenerationResult>) {
    return results.map((item, itemIndex) => (itemIndex === index ? { ...item, ...next } : item));
}

function LogPanel({
    logs,
    demoLogIds,
    selectedLogIds,
    activeLogId,
    onSelectedLogIdsChange,
    onCreateSession,
    onDeleteSelected,
    onPreviewLog,
}: {
    logs: GenerationLog[];
    demoLogIds: Set<string>;
    selectedLogIds: string[];
    activeLogId?: string;
    onSelectedLogIdsChange: (ids: string[]) => void;
    onCreateSession: () => void;
    onDeleteSelected: () => void;
    onPreviewLog: (log: GenerationLog) => void;
}) {
    const allSelected = Boolean(logs.length) && selectedLogIds.length === logs.length;
    const toggleAll = () => onSelectedLogIdsChange(allSelected ? [] : logs.map((log) => log.id));
    const [visibleCount, setVisibleCount] = useState(LOG_PAGE_SIZE);

    return (
        <>
            <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                    <h2 className="text-base font-semibold">生成记录</h2>
                </div>
                <Tag className="m-0">{logs.length}</Tag>
            </div>
            <div className="mb-4 flex flex-wrap gap-2">
                <Button size="small" icon={<Plus className="size-3.5" />} onClick={onCreateSession}>
                    新建
                </Button>
                <Button size="small" icon={<CheckSquare className="size-3.5" />} disabled={!logs.length} onClick={toggleAll}>
                    {allSelected ? "取消" : "全选"}
                </Button>
                <Button size="small" danger icon={<Trash2 className="size-3.5" />} disabled={!selectedLogIds.length} onClick={onDeleteSelected}>
                    删除
                </Button>
            </div>
            <div className="space-y-3">
                {logs.slice(0, visibleCount).map((log) => (
                    <LogCard
                        key={log.id}
                        log={log}
                        demo={demoLogIds.has(log.id)}
                        selected={selectedLogIds.includes(log.id)}
                        active={activeLogId === log.id}
                        onSelectedChange={(checked) => onSelectedLogIdsChange(checked ? [...selectedLogIds, log.id] : selectedLogIds.filter((id) => id !== log.id))}
                        onClick={() => onPreviewLog(log)}
                    />
                ))}
                {logs.length > visibleCount ? (
                    <Button block onClick={() => setVisibleCount((count) => count + LOG_PAGE_SIZE)}>
                        显示更多（还有 {logs.length - visibleCount} 条）
                    </Button>
                ) : null}
                {!logs.length ? <div className="flex min-h-48 items-center justify-center rounded-lg border border-dashed border-stone-300 text-center text-sm text-stone-500 dark:border-stone-700">暂无生成记录</div> : null}
            </div>
        </>
    );
}

/** 列表小图按需解析：只有渲染出来的卡片才去读缩略图，本机的第一次还要从原图生成一张。 */
function LogThumb({ image, syncedAt, demo }: { image: GeneratedImage; syncedAt?: number; demo?: boolean }) {
    const [src, setSrc] = useState("");

    useEffect(() => {
        let active = true;
        void resolveLogThumbUrl(image, syncedAt, demo).then((url) => {
            if (active) setSrc(url);
        });
        return () => {
            active = false;
        };
    }, [image.storageKey, image.dataUrl, syncedAt, demo]);

    return src ? <img src={src} alt="" loading="lazy" className="size-8 shrink-0 rounded-md object-cover" /> : <span className="size-8 shrink-0 rounded-md bg-stone-100 dark:bg-stone-800" />;
}

function LogCard({ log, demo, selected, active, onSelectedChange, onClick }: { log: GenerationLog; demo: boolean; selected: boolean; active: boolean; onSelectedChange: (checked: boolean) => void; onClick: () => void }) {
    const thumbnails = log.images.slice(0, 4);

    return (
        <button
            type="button"
            className={`block w-full rounded-lg border p-2 text-left transition ${active ? "border-stone-900 bg-blue-50 dark:border-stone-100 dark:bg-blue-950/20" : "border-stone-200 bg-background hover:bg-stone-50 dark:border-stone-800 dark:hover:bg-stone-900"}`}
            onClick={onClick}
        >
            <div className="grid grid-cols-[minmax(128px,1fr)_auto] gap-2">
                <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-2">
                    <Checkbox className="mt-0.5" checked={selected} onClick={(event) => event.stopPropagation()} onChange={(event) => onSelectedChange(event.target.checked)} />
                    <div className="min-w-0">
                        <div className="truncate text-sm font-semibold leading-5">{log.title}</div>
                        {thumbnails.length ? (
                            <div className="mt-2 flex gap-1 overflow-hidden">
                                {thumbnails.map((image, index) => (
                                    <LogThumb key={`${log.id}-${index}`} image={image} syncedAt={log.syncedAt} demo={log.demo} />
                                ))}
                            </div>
                        ) : null}
                    </div>
                </div>
                <div className="grid justify-items-end gap-2">
                    <div className="flex gap-1">
                        {demo ? (
                            <Tag className="m-0 flex h-6 items-center rounded-md px-1.5 text-xs leading-none" color="gold">
                                示例
                            </Tag>
                        ) : null}
                        {log.status === "生成中" ? (
                            <Tag className="m-0 flex h-6 items-center rounded-md px-1.5 text-xs leading-none" color="processing">
                                生成中
                            </Tag>
                        ) : null}
                        <Tag className="m-0 flex h-6 items-center rounded-md px-1.5 text-xs leading-none" color="blue">
                            成功 {log.successCount ?? log.imageCount}
                        </Tag>
                        {log.failCount ? (
                            <Tag className="m-0 flex h-6 items-center rounded-md px-1.5 text-xs leading-none" color="red">
                                失败 {log.failCount}
                            </Tag>
                        ) : null}
                    </div>
                    <div className="flex flex-wrap justify-end gap-1">
                        <Tag className="m-0 flex h-6 items-center rounded-md px-1.5 text-xs leading-none">{log.imageCount} 张</Tag>
                        <Tag className="m-0 flex h-6 items-center rounded-md px-1.5 text-xs leading-none" color="green">
                            {formatDuration(log.durationMs)}
                        </Tag>
                    </div>
                    <div className="flex justify-end">
                        <Tag className="m-0 flex h-6 items-center rounded-md px-1.5 text-xs leading-none">{log.time}</Tag>
                    </div>
                </div>
            </div>
        </button>
    );
}

async function readStoredLogs() {
    if (typeof window === "undefined") return [];
    try {
        const values: GenerationLog[] = [];
        await logStore.iterate<GenerationLog, void>((value) => {
            values.push(value);
        });
        const logs = await Promise.all(values.map(normalizeLog));
        return logs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    } catch {
        return [];
    }
}

/**
 * 读全部历史时只整理文字字段，不碰图片：每次生成完都会重读一遍，记录一多，逐张读图会越来越慢。
 * 图片在打开某条记录时由 resolveLogImages 解析，列表小图由 LogThumb 按需解析。
 */
async function normalizeLog(log: Partial<GenerationLog>): Promise<GenerationLog> {
    const references = log.references || [];
    const images = log.images || [];
    const config = normalizeLogConfig(log);
    return {
        id: log.id || nanoid(),
        createdAt: log.createdAt || Date.now(),
        title: log.title || log.model || "未命名",
        prompt: log.prompt || log.title || "",
        time: log.time || new Date().toLocaleString("zh-CN", { hour12: false }),
        model: log.model || config.imageModel || "",
        config,
        references,
        durationMs: log.durationMs || 0,
        successCount: log.successCount ?? log.imageCount ?? 0,
        failCount: log.failCount || 0,
        imageCount: log.imageCount || log.successCount || 0,
        size: log.size || config.size || "",
        quality: log.quality || config.quality || "",
        status: log.status || "成功",
        tasks: log.tasks,
        images,
        syncedAt: log.syncedAt,
        demo: log.demo,
    };
}

/** 打开记录时才解析它的图：本机有原图用原图，否则用云端预览图（参考图托盘用缩略图就够）。 */
async function resolveLogImages(log: GenerationLog): Promise<GenerationLog> {
    const [references, images] = await Promise.all([
        Promise.all(log.references.map(async (item) => ({ ...item, dataUrl: (await resolveSyncedImage(item, log.syncedAt, log.demo)).thumbUrl }))),
        Promise.all(log.images.map(async (item) => ({ ...item, ...(await resolveSyncedImage(item, log.syncedAt, log.demo)) }))),
    ]);
    return { ...log, references, images };
}

function serializeLog(log: GenerationLog): GenerationLog {
    return {
        ...log,
        references: log.references.map((item) => ({ ...item, dataUrl: item.storageKey ? "" : item.dataUrl })),
        images: log.images.map((image) => ({ ...image, dataUrl: image.storageKey ? "" : image.dataUrl })),
    };
}

function imageExtension(image: GeneratedImage) {
    const mimeType = image.mimeType || image.dataUrl.match(/^data:([^;]+)/)?.[1] || "";
    if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
    if (mimeType.includes("webp")) return "webp";
    if (mimeType.includes("gif")) return "gif";
    return "png";
}

function normalizeLogConfig(log: Partial<GenerationLog>): GenerationLogConfig {
    return {
        model: log.config?.model || log.model || "",
        imageModel: log.config?.imageModel || log.model || "",
        quality: log.config?.quality || log.quality || "",
        imageBackground: log.config?.imageBackground || "",
        imageReference: log.config?.imageReference || "",
        imageResolution: log.config?.imageResolution || "",
        imageSeries: log.config?.imageSeries || "",
        imageLayers: log.config?.imageLayers || "",
        size: log.config?.size || log.size || "",
        count: log.config?.count || String(log.imageCount || log.successCount || 1),
    };
}

function moveListItem<T>(items: T[], index: number, offset: number) {
    const targetIndex = index + offset;
    if (targetIndex < 0 || targetIndex >= items.length) return items;
    const next = [...items];
    [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
    return next;
}

function ReferenceOrderButtons({ index, total, onMove }: { index: number; total: number; onMove: (offset: number) => void }) {
    if (total <= 1) return null;
    return (
        <div className="absolute inset-x-1 bottom-1 flex justify-between">
            <Button size="small" className="!h-6 !w-6 !min-w-6 !rounded-full !bg-white/85 !p-0 !shadow-sm" icon={<ArrowLeft className="size-3" />} disabled={index <= 0} onClick={() => onMove(-1)} />
            <Button size="small" className="!h-6 !w-6 !min-w-6 !rounded-full !bg-white/85 !p-0 !shadow-sm" icon={<ArrowRight className="size-3" />} disabled={index >= total - 1} onClick={() => onMove(1)} />
        </div>
    );
}

function buildLog({
    prompt,
    model,
    config,
    references,
    durationMs,
    successCount,
    failCount,
    requestedImageCount,
    tasks,
    status,
    images,
}: {
    prompt: string;
    model: string;
    config: GenerationLogConfig;
    references: ReferenceImage[];
    durationMs: number;
    successCount: number;
    failCount: number;
    requestedImageCount: number;
    status: GenerationLog["status"];
    images: GeneratedImage[];
    tasks?: GenerationLogTask[];
}): GenerationLog {
    const logConfig = {
        model: config.model,
        imageModel: config.imageModel,
        quality: config.quality,
        imageBackground: config.imageBackground,
        imageReference: config.imageReference,
        imageResolution: config.imageResolution,
        imageSeries: config.imageSeries,
        imageLayers: config.imageLayers,
        size: config.size,
        count: config.count,
    };
    return {
        id: nanoid(),
        createdAt: Date.now(),
        title: prompt.slice(0, 12) || "未命名",
        prompt,
        time: new Date().toLocaleString("zh-CN", { hour12: false }),
        model,
        config: logConfig,
        references,
        durationMs,
        successCount,
        failCount,
        imageCount: requestedImageCount || Number(logConfig.count) || successCount,
        size: logConfig.size,
        quality: logConfig.quality,
        status,
        tasks: tasks?.length ? tasks : undefined,
        images,
    };
}
