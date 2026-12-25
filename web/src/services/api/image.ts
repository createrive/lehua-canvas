import axios from "axios";

import { buildApiUrl, resolveModelChannel, resolveModelRequestConfig, type AiConfig, type ModelChannel } from "@/stores/use-config-store";
import { nanoid } from "nanoid";
import { compressReferenceImage, dataUrlToFile, readImageMeta } from "@/lib/image-utils";
import { buildImageReferencePromptText } from "@/lib/image-reference-prompt";
import { imageToDataUrl } from "@/services/image-storage";
import { toHostedImageUrl } from "@/services/image-host";
import { isTransientRequestError, pollUntilSettled, TASK_POLL_TIMEOUT_MS, type TaskPollState } from "@/services/api/task-polling";
import type { ReferenceImage } from "@/types/image";

export type AiTextMessage = {
    role: "system" | "user" | "assistant";
    content: string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
};

export type ResponseToolCall = {
    id: string;
    type: "function";
    function: { name: string; arguments: string };
    thoughtSignature?: string;
};

export type ResponseInputMessage = AiTextMessage | { type: "function_call"; call_id: string; name: string; arguments: string; thoughtSignature?: string } | { role: "tool"; tool_call_id: string; content: string };

export type ResponseFunctionTool = {
    type: "function";
    function: {
        name: string;
        description?: string;
        parameters: Record<string, unknown>;
        strict?: boolean;
    };
};

export type ToolResponseResult = {
    content: string;
    toolCalls: ResponseToolCall[];
};

type ToolChoice = "auto" | "required" | { type: "function"; name: string };
type ResponseMessageContent = AiTextMessage["content"] | string;
type ResponseInputContent = { type: "input_text"; text: string } | { type: "input_image"; image_url: string };
type ResponseInputItem = { role: "system" | "user" | "assistant"; content: string | ResponseInputContent[] } | { type: "function_call"; call_id: string; name: string; arguments: string } | { type: "function_call_output"; call_id: string; output: string };
type ResponseApiToolDefinition = {
    type: "function";
    name: string;
    description?: string;
    parameters: Record<string, unknown>;
    strict?: boolean;
};
type ResponseApiOutputItem = { type?: "message"; content?: Array<{ type?: string; text?: string }> } | { type?: "function_call"; id?: string; call_id?: string; name?: string; arguments?: string };
type ResponseApiPayload = {
    id?: string;
    output?: ResponseApiOutputItem[];
    output_text?: string;
    error?: { message?: string };
    code?: number;
    msg?: string;
};
type ResponseStreamState = { buffer: string; text: string; payload?: ResponseApiPayload; error?: string };

type ImageApiResponse = {
    data?: Array<Record<string, unknown>>;
    id?: string;
    status?: string;
    progress?: string;
    object?: string;
    error?: { message?: string };
    code?: number;
    msg?: string;
};
type GeminiPart = {
    text?: string;
    inlineData?: { mimeType?: string; data?: string };
    inline_data?: { mime_type?: string; mimeType?: string; data?: string };
    fileData?: { mimeType?: string; fileUri?: string };
    functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
    functionResponse?: { id?: string; name?: string; response?: Record<string, unknown> };
    thoughtSignature?: string;
    thought_signature?: string;
};
type GeminiContent = { role?: "user" | "model"; parts: GeminiPart[] };
type GeminiPayload = {
    candidates?: Array<{ content?: { parts?: GeminiPart[] }; finishReason?: string }>;
    models?: Array<{ name?: string }>;
    error?: { message?: string };
    promptFeedback?: { blockReason?: string };
};
type GeminiStreamState = { buffer: string; text: string; toolCalls: ResponseToolCall[]; error?: string };
type RequestOptions = { signal?: AbortSignal };
/** 任务在 /images/{kind}/{id} 查：沧源的 Midjourney 用 tasks，其余跟着创建时的端点。 */
export type ImageTaskKind = "generations" | "edits" | "tasks";
/** outsideChanged：局部编辑的圈外没能换回原图，这张是模型直接出的。 */
export type GeneratedImageItem = { id: string; dataUrl: string; outsideChanged?: boolean };

/**
 * 一个能活过页面刷新的上游任务。
 *
 * model 存的是编码后的 `channelId::model`，因为 resolveModelRequestConfig 要靠它才能找回渠道的
 * baseUrl / apiKey——只存解码后的模型名，换个页面加载就不知道该去哪个中转站问了。
 */
export type ImageGenerationTask = { id: string; kind: ImageTaskKind; model: string };
/** 创建请求的两种结果：同步渠道 / Gemini 直接给图，异步渠道给一个可存盘的任务句柄。 */
export type ImageTaskCreation = { images: GeneratedImageItem[] } | { task: ImageGenerationTask };

const QUALITY_BASE: Record<string, number> = {
    low: 1024,
    medium: 2048,
    high: 2880,
    standard: 1024,
    hd: 2048,
};
const QUALITY_ALIASES: Record<string, string> = {
    "1k": "low",
    "2k": "medium",
    "4k": "high",
};
const DEFAULT_IMAGE_SHORT_SIDE = 1024;
const IMAGE_SIZE_STEP = 16;
const IMAGE_MIN_PIXELS = 655360;
const IMAGE_MAX_PIXELS = 8294400;
const IMAGE_MAX_EDGE = 3840;
const IMAGE_MAX_RATIO = 3;
const IMAGE_OUTPUT_FORMAT = "png";
const IMAGE_RATIO_OPTIONS = [
    { value: "1:1", width: 1, height: 1 },
    { value: "3:2", width: 3, height: 2 },
    { value: "2:3", width: 2, height: 3 },
    { value: "4:3", width: 4, height: 3 },
    { value: "3:4", width: 3, height: 4 },
    { value: "16:9", width: 16, height: 9 },
    { value: "9:16", width: 9, height: 16 },
    { value: "5:4", width: 5, height: 4 },
    { value: "4:5", width: 4, height: 5 },
];

function normalizeQuality(quality: string) {
    const value = quality.trim().toLowerCase();
    const normalized = QUALITY_ALIASES[value] || value;
    return QUALITY_BASE[normalized] ? normalized : undefined;
}

/** Map "quality + ratio" to an explicit pixel dimension like "3840x2160". */
function resolveSize(quality: string | undefined, ratio: string): string {
    const parsedRatio = parseImageRatio(ratio);
    const basePixels = quality ? QUALITY_BASE[quality] : undefined;
    const isLandscape = parsedRatio.width >= parsedRatio.height;
    const longRatio = isLandscape ? parsedRatio.width / parsedRatio.height : parsedRatio.height / parsedRatio.width;
    let longSide: number;
    let shortSide: number;

    if (basePixels) {
        const targetPixels = basePixels * basePixels;
        const longSideRaw = Math.sqrt(targetPixels * longRatio);
        longSide = Math.floor(longSideRaw / IMAGE_SIZE_STEP) * IMAGE_SIZE_STEP;
        shortSide = Math.round(longSide / longRatio / IMAGE_SIZE_STEP) * IMAGE_SIZE_STEP;
    } else {
        shortSide = DEFAULT_IMAGE_SHORT_SIDE;
        longSide = Math.round((shortSide * longRatio) / IMAGE_SIZE_STEP) * IMAGE_SIZE_STEP;
    }

    const width = isLandscape ? longSide : shortSide;
    const height = isLandscape ? shortSide : longSide;
    validateImageSize(width, height);
    return `${width}x${height}`;
}

function parseImageRatio(value: string) {
    const parts = value.split(":");
    if (parts.length !== 2) throw new Error("图像尺寸格式不支持，请使用 auto、9:16 或 1024x1024");
    const w = Number(parts[0]);
    const h = Number(parts[1]);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) throw new Error("图像比例必须是正数，例如 9:16");
    if (Math.max(w, h) / Math.min(w, h) > IMAGE_MAX_RATIO) throw new Error("图像宽高比不能超过 3:1，请调整尺寸");
    return { width: w, height: h };
}

function parseImageDimensions(value: string) {
    const match = value.match(/^(\d+)x(\d+)$/i);
    if (!match) return null;
    return { width: Number(match[1]), height: Number(match[2]) };
}

function validateImageSize(width: number, height: number) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) throw new Error("图像尺寸必须是正整数，例如 1024x1024");
    if (width % IMAGE_SIZE_STEP !== 0 || height % IMAGE_SIZE_STEP !== 0) throw new Error("图像尺寸的宽高必须是 16 的倍数，请调整尺寸");
    if (Math.max(width, height) > IMAGE_MAX_EDGE) throw new Error("图像尺寸最长边不能超过 3840px，请调整尺寸");
    if (Math.max(width, height) / Math.min(width, height) > IMAGE_MAX_RATIO) throw new Error("图像宽高比不能超过 3:1，请调整尺寸");
    const pixels = width * height;
    if (pixels < IMAGE_MIN_PIXELS || pixels > IMAGE_MAX_PIXELS) throw new Error("图像总像素需在 655360 到 8294400 之间，请调整尺寸");
}

function resolveRequestSize(quality: string | undefined, size: string) {
    const value = size.trim();
    if (!value || value.toLowerCase() === "auto") return undefined;
    const dimensions = parseImageDimensions(value);
    if (dimensions) {
        validateImageSize(dimensions.width, dimensions.height);
        return `${dimensions.width}x${dimensions.height}`;
    }
    if (value.includes(":")) return resolveSize(quality, value);
    throw new Error("图像尺寸格式不支持，请使用 auto、9:16 或 1024x1024");
}

function resolveImageDataUrl(item: Record<string, unknown>) {
    if (typeof item.b64_json === "string" && item.b64_json) {
        return `data:image/png;base64,${item.b64_json}`;
    }
    if (typeof item.url === "string" && /^(https?:|data:)/i.test(item.url.trim())) {
        return item.url.trim();
    }
    return null;
}

/** The upstream sometimes returns an error sentence in `data[].url`; surface it instead of a generic message. */
function imagePayloadMessage(payload: ImageApiResponse) {
    const raw = payload.data?.map((item) => item.url).find((url) => typeof url === "string" && url.trim() && !/^(https?:|data:)/i.test(url.trim()));
    return typeof raw === "string" ? raw.trim() : "";
}

function imageItemsFromPayload(payload: ImageApiResponse) {
    return (
        payload.data
            ?.map(resolveImageDataUrl)
            .filter((value): value is string => Boolean(value))
            .map((dataUrl) => ({ id: nanoid(), dataUrl })) || []
    );
}

function parseImagePayload(payload: ImageApiResponse) {
    if (typeof payload.code === "number" && payload.code !== 0) {
        throw new Error(payload.msg || "请求失败");
    }
    const images = imageItemsFromPayload(payload);

    if (images.length === 0) {
        throw new Error("接口没有返回图片");
    }

    return images;
}

function shouldUseAsyncImageTask(config: AiConfig) {
    const baseUrl = config.baseUrl.toLowerCase();
    return baseUrl.includes("cangyuansuanli.cn") || isFireflyImageModel(config) || isMidjourneyImageModel(config);
}

function resolveImageQualityForRequest(config: AiConfig, quality: string | undefined) {
    // Firefly builds its own quality field, and Midjourney has none at all.
    if (isFireflyImageModel(config) || isMidjourneyImageModel(config)) return undefined;
    return quality;
}

function asyncRequestSize(config: AiConfig, quality: string | undefined) {
    // Midjourney and the Gemini image models only take a ratio from the shared list; nano-banana-3 adds four long strips.
    if (isNanoBanana3Model(config.model)) return snapRequestRatio(config.size, NANO_BANANA_3_RATIO_OPTIONS);
    if (isMidjourneyImageModel(config) || isGeminiQualityTierModel(config.model)) return snapRequestRatio(config.size, GEMINI_RATIO_OPTIONS);
    // gpt-image: still a ratio here, imageGenerationModelFields turns it into pixels.
    if (isGptImageModel(config)) return normalizeModelRatioSize(config.size);
    return resolveRequestSize(quality, config.size);
}

/**
 * gpt-image-2、gpt-image-2.5 / 2.6 的 flare / sunburst。一个模型名同时管 1K / 2K / 4K：面板的「分辨率」和宽高比
 * 换算成显式像素 `size`，另发 quality / background / output_format。没有 tier、series 字段，模型名原样发。
 */
function isGptImageModel(config: AiConfig) {
    return (config.model || config.imageModel || "").toLowerCase().includes("gpt-image-2");
}

/** gpt-image-2.5 / 2.6，比 gpt-image-2 多两条限制：参考图最多 9 张、轮询间隔 5 秒。 */
function isGptImage25Model(config: AiConfig) {
    return /gpt-image-2\.[56]/i.test(config.model || config.imageModel || "");
}
const GPT_IMAGE_25_MAX_REFERENCES = 9;

// The Gemini image models' ratios (Gemini-format channels included): the shared presets plus 21:9.
// "auto" is expressed by sending no size.
const GEMINI_RATIO_OPTIONS = [...IMAGE_RATIO_OPTIONS, { value: "21:9", width: 21, height: 9 }];
const NANO_BANANA_3_RATIO_OPTIONS = [...GEMINI_RATIO_OPTIONS, { value: "1:4", width: 1, height: 4 }, { value: "4:1", width: 4, height: 1 }, { value: "1:8", width: 1, height: 8 }, { value: "8:1", width: 8, height: 1 }];

// The Adobe Firefly async families on this relay (gpt-image and the Gemini image models) share the
// same call convention: async task, result fetched via the /content endpoint.
function isFireflyImageModel(config: AiConfig) {
    return isGptImageModel(config) || isGeminiQualityTierModel(config.model || config.imageModel);
}

/**
 * 沧源的 gemini-nano-banana-2.1、gemini-3-pro-image、gemini-3.1-flash-image：一个模型名同时管 1K / 2K / 4K。
 * 和 gpt-image 走同一份统一 JSON 契约，区别是清晰度发 `quality: 1k | 2k | 4k`（由面板的「分辨率」选），
 * `size` 只能是 10 种比例之一，n 只能为 1，参考图最多 14 张，不支持蒙版。同名模型在 Gemini 调用格式的渠道上
 * 走原生接口（那边的名字带 -preview），那条路径先分流，不经过这里。
 * gemini-nano-banana-3 也在这一族里，差异见 isNanoBanana3Model。
 */
export function isGeminiQualityTierModel(model: string) {
    return /nano-banana-(2\.1|3)|gemini-3-pro-image|gemini-3\.1-flash-image/i.test(model || "");
}
const GEMINI_QUALITY_TIER_MAX_REFERENCES = 14;

/**
 * 沧源的 gemini-nano-banana-3：在上面那一族的基础上，size 多了 4 种长条比例（共 14 种 + auto），quality 多一档
 * 8k，还认 background（auto / opaque / transparent，透明是真 RGBA PNG）和拆图 layer + layer_max_count（按实际
 * 交付层数计费），thinking_level 固定发 high。拆图时一次请求回多张（各层），结果位按最多层数 +1 预留。
 */
export function isNanoBanana3Model(model: string) {
    return /nano-banana-3/i.test(model || "");
}
export const NANO_BANANA_3_RESOLUTIONS = ["1K", "2K", "4K", "8K"];
export const NANO_BANANA_3_MAX_LAYERS = 6;
export const NANO_BANANA_3_DEFAULT_LAYERS = 4;

/** 拆图的最多层数，0 表示不拆。存在 config.imageLayers 里，一个字段同时管开关和层数。 */
export function nanoBanana3Layers(value: string | undefined) {
    const layers = Math.floor(Number(value) || 0);
    return layers >= 1 && layers <= NANO_BANANA_3_MAX_LAYERS ? layers : 0;
}

/** 只有 nano-banana-2.1 认 Gemini 原生接口的思考档。 */
export function isNanoBanana21Model(model: string) {
    return (model || "").toLowerCase().includes("nano-banana-2.1");
}

/** gpt-image 系列、Gemini 图像模型和 Midjourney 都是一个模型名管多档清晰度，由面板的「分辨率」选，存在 config.imageResolution。 */
export const IMAGE_RESOLUTIONS = ["1K", "2K", "4K"];

/** 存着的档位这个模型没有时退到 4K，没有 4K 就 2K。 */
export function selectedImageResolution(config: AiConfig, resolutions = IMAGE_RESOLUTIONS) {
    return [config.imageResolution, "4K", "2K"].find((item) => resolutions.includes(item)) || "";
}

/**
 * 沧源的 `midjourney`（三方原生线路）。走统一 JSON 异步契约，和 gpt-image、nano-banana 的差异：
 *  - 面板只管 version / size / resolution，其余 MJ 参数（--s、--c、--sref、--raw……）由用户写在提示词末尾，原样发送。
 *    提示词里写了同一项就不发我们的字段：两边的值不一致，上游直接回 400。
 *  - 没有 quality / background；这条线路不分速度档，不发 speed。不支持蒙版，参考图最多 5 张。
 *  - 带不带参考图都发 /images/generations（images 是它的字段），任务在 /images/tasks/{id} 查。
 *  - n 固定为 1，一次请求出 4 张，V9 的 4K 只出 1 张。
 */
export function isMidjourneyModel(model: string) {
    return (model || "").toLowerCase().includes("midjourney");
}
function isMidjourneyImageModel(config: AiConfig) {
    return isMidjourneyModel(config.model || config.imageModel);
}
export const MIDJOURNEY_VERSIONS = ["9", "8.2", "7"];
const MIDJOURNEY_MAX_REFERENCES = 5;

export function midjourneyVersion(config: AiConfig) {
    return MIDJOURNEY_VERSIONS.includes(config.imageVersion) ? config.imageVersion : "8.2";
}

/** V9 有 1K / 2K / 4K，V8.1 / V8.2 只有 1K / 2K，其余版本和 Niji 没有分辨率这一项。 */
export function midjourneyResolutions(version: string) {
    return version === "9" ? IMAGE_RESOLUTIONS : /^8\.[12]$/.test(version) ? IMAGE_RESOLUTIONS.slice(0, 2) : [];
}

/** 面板三项换算成请求字段。prompt 是最终发出去的整段提示词，系统提示词里写的参数也算数。 */
function midjourneyFields(config: AiConfig, prompt: string, requestSize = "auto") {
    const inPrompt = (flags: string) => new RegExp(`(^|\\s)--(${flags})(\\s|=|$)`, "i").test(prompt);
    const panelVersion = midjourneyVersion(config);
    // 分辨率要对得上真正生效的版本：面板选了 V9 的 4K、提示词却写 --v 7，这时发 resolution 会被拒。
    const version = inPrompt("niji") ? "" : prompt.match(/(?:^|\s)--(?:version|v)[\s=]+([\d.]+)/i)?.[1] || panelVersion;
    const resolution = selectedImageResolution(config, midjourneyResolutions(panelVersion));
    return {
        ...(inPrompt("v|version|niji") ? {} : { version: panelVersion }),
        ...(inPrompt("ar|aspect") ? {} : { size: requestSize }),
        ...(!inPrompt("hd|sd") && midjourneyResolutions(version).includes(resolution) ? { resolution: resolution.toLowerCase() } : {}),
    };
}

/**
 * 按 OpenAI 官方接口同步出图的渠道：怪兽AI（api.eaheng.com）和龙虾（api.longxiadev.store）。模型名和沧源一模一样，规则却不同：
 *  - 同一个模型名同时管 1K / 2K / 4K，档位由面板的「分辨率」选；宽高比按沧源同一套预算换算成
 *    显式像素（4K 的 1:1 → 2880x2880、9:16 → 2160x3840，和怪兽实测的尺寸一致）。龙虾的参数和沧源同名模型一样，
 *    只是它的 gpt-image-2 画质有五档，沧源的只有三档。
 *  - 怪兽的后缀 -high / -max 是画质档（实际档位以 quality 为准），不是分辨率；-flare / -sunburst 也按 quality 出图，
 *    只有不带任何后缀的 gpt-image-2.5 恒为 medium。
 *  - 同步的 OpenAI 接口：文生图 JSON /images/generations，参考图和蒙版 multipart /images/edits。
 *  - 龙虾不放行浏览器跨域，请求地址在 buildApiUrl 里换成本站 /api/relay 代发。
 * 同名模型只能靠渠道分开，所以认的是渠道 baseUrl，不是模型名；判断前要先用 `渠道id::模型名` 找回渠道。
 * 同一家的 Gemini 模型要单独建一个 Gemini 调用格式的渠道，走原生 generateContent，不算在这里。
 */
const EAHENG_IMAGE_HOST = "eaheng.com";
const SYNC_IMAGE_HOSTS = [EAHENG_IMAGE_HOST, "longxiadev.store"];

function isSyncImageConfig(requestConfig: Pick<AiConfig, "baseUrl" | "apiFormat">) {
    const baseUrl = requestConfig.baseUrl.toLowerCase();
    return requestConfig.apiFormat !== "gemini" && SYNC_IMAGE_HOSTS.some((host) => baseUrl.includes(host));
}

/** 面板、结果卡片用：手上只有完整配置和编码后的模型值。 */
export function isSyncImageModel(config: AiConfig, model: string) {
    return Boolean(model) && isSyncImageConfig(resolveModelChannel(config, model));
}

/** 渠道调用格式是 Gemini 的生图模型：参数走 generationConfig.imageConfig，没有画质、背景。 */
export function isGeminiImageModel(config: AiConfig, model: string) {
    return Boolean(model) && resolveModelChannel(config, model).apiFormat === "gemini";
}

/** Gemini 3 一代（Pro、3.1 Flash、怪兽的 nano-banana-2.1）才认 imageSize；2.5 Flash Image 只认比例。 */
export function supportsGeminiImageSize(model: string) {
    return /gemini-3|nano-banana/i.test(model);
}

/** 带 -high / -max 后缀的、-flare / -sunburst 和龙虾的 gpt-image-2 认 quality；不带后缀的 gpt-image-2.5 发了也是 medium。 */
export function isSyncQualityModel(model: string) {
    return /(^gpt-image-2|-(high|max|flare|sunburst))$/i.test(model.trim());
}

function syncImageFields(requestConfig: AiConfig, ratio: string | undefined) {
    const size = gptImageTierSize(ratio, selectedImageResolution(requestConfig));
    const background = gptImageBackground(requestConfig);
    return {
        ...(size ? { size } : {}),
        ...(isSyncQualityModel(requestConfig.model) ? { quality: gptImageQuality(requestConfig) } : {}),
        ...(background ? { background } : {}),
        output_format: IMAGE_OUTPUT_FORMAT,
        // 怪兽的图床链接比 base64 快；龙虾按官方来，gpt-image 不认 response_format，一律回 base64。
        ...(requestConfig.baseUrl.toLowerCase().includes(EAHENG_IMAGE_HOST) ? { response_format: "url" } : {}),
    };
}

/**
 * 同步请求，没有任务 id，生成中刷新就拿不回来。也不自动重试：高档位要等两三分钟，连接断开时上游多半
 * 已经出图扣费，重发等于重复扣钱。本地不设超时，只等上游返回或断开。
 */
async function postSyncImage(requestConfig: AiConfig, prompt: string, n: number, ratio: string | undefined, files: File[], maskFile?: File, options?: RequestOptions) {
    const fields = { model: requestConfig.model, prompt: withSystemPrompt(requestConfig, prompt), n, ...syncImageFields(requestConfig, ratio) };
    if (!files.length) {
        const response = await axios.post<ImageApiResponse>(aiApiUrl(requestConfig, "/images/generations"), fields, { headers: aiHeaders(requestConfig, "application/json"), signal: options?.signal });
        return parseImagePayload(response.data);
    }
    const formData = new FormData();
    Object.entries(fields).forEach(([key, value]) => formData.set(key, String(value)));
    // 和 OpenAI 官方一致：单张用 image，多张用 image[]。
    files.forEach((file) => formData.append(files.length > 1 ? "image[]" : "image", file));
    if (maskFile) formData.set("mask", maskFile);
    const response = await axios.post<ImageApiResponse>(aiApiUrl(requestConfig, "/images/edits"), formData, { headers: aiHeaders(requestConfig), signal: options?.signal });
    return parseImagePayload(response.data);
}

/**
 * Whether the model accepts a `background` parameter at all — only gpt-image and nano-banana-3 do (see
 * gptImageBackground), plus every model on 怪兽AI / 龙虾. The result surfaces record the requested
 * background to flag "transparent was asked for but no alpha channel came back"; without this test a
 * stale "transparent" left in the config would put that warning on every Midjourney / nano-banana
 * image, whose requests never carry the parameter in the first place.
 */
export function supportsImageBackground(config: AiConfig, model = config.model) {
    return isSyncImageModel(config, model) || isNanoBanana3Model(model) || (model || "").toLowerCase().includes("gpt-image-2");
}

/**
 * 能不能用蒙版做局部编辑，弹窗的模型列表和请求共用。Gemini 图像模型和 Midjourney 都不收蒙版；沧源的 gpt-image
 * 只有 gpt-image-2 收：2.6-sunburst 实测任务失败（The mask parameter is not supported），2.5 两个和 2.6-flare
 * 没测过，先按不支持算。怪兽、龙虾的同名模型走 OpenAI 原生 /images/edits，官方文档写明收蒙版，照常列出。
 */
export function supportsMaskEdit(config: AiConfig, model: string) {
    const requestConfig = resolveModelRequestConfig(config, model);
    if (requestConfig.apiFormat === "gemini" || isMidjourneyImageModel(requestConfig) || isGeminiQualityTierModel(requestConfig.model)) return false;
    return isSyncImageConfig(requestConfig) || !isGptImage25Model(requestConfig);
}

/**
 * 一次请求预留几个结果位：Midjourney 4 张、V9 的 4K 只有 1 张（提示词里的 --v / --hd 会改变这一点，所以要带上
 * prompt）；nano-banana-3 拆图按最多层数 +1（回包可能另带一张合成图）；其余 1 张。
 */
function imageSlotsPerRequest(config: AiConfig, prompt: string) {
    if (isMidjourneyModel(config.model)) return midjourneyFields(config, withSystemPrompt(config, prompt)).resolution === "4k" ? 1 : 4;
    const layers = isNanoBanana3Model(config.model) ? nanoBanana3Layers(config.imageLayers) : 0;
    return layers ? layers + 1 : 1;
}

/** 一次请求出多张的，面板上数的是「生成次数」而不是张数。 */
export function countsImageSubmissions(config: AiConfig) {
    return imageSlotsPerRequest(config, "") > 1;
}

/** nano-banana-3 拆图预留的结果位，没交付的层在结束后隐藏，不算失败。 */
export function hidesUnusedImageSlots(model: string, slotCount: number) {
    return slotCount > 1 && isNanoBanana3Model(model);
}

/**
 * How many result slots the configured count asks for. For Midjourney (and a layered nano-banana-3)
 * the count is a number of SUBMISSIONS, not of images — one submission renders several — so each
 * opens several slots. Every other model counts images directly, one per request.
 */
export function imageResultSlotCount(count: number, config: AiConfig, prompt: string) {
    return count * imageSlotsPerRequest(config, prompt);
}

/** Slot indexes grouped into the batches a single request can fill (one slot per batch by default). */
export function imageRequestBatches(count: number, config: AiConfig, prompt: string) {
    const size = imageSlotsPerRequest(config, prompt);
    return Array.from({ length: Math.ceil(count / size) }, (_, batch) => Array.from({ length: Math.min(size, count - batch * size) }, (_, offset) => batch * size + offset));
}

/**
 * `size` for the models that only accept ratios from their own whitelist. "auto" sends nothing and
 * leaves the model's own default in place; anything else (a stored "1024x1024", a leftover 7:3
 * custom ratio, a preset this model doesn't list) is snapped to the nearest supported ratio instead
 * of being rejected upstream.
 */
function snapRequestRatio(size: string, options: Array<{ value: string; width: number; height: number }>) {
    const value = (size || "").trim().toLowerCase();
    if (!value || value === "auto") return undefined;
    if (options.some((item) => item.value === value)) return value;
    const dimensions = parseImageDimensions(value);
    const parts = value.split(":");
    const ratio = dimensions ? dimensions.width / dimensions.height : Number(parts[0]) / Number(parts[1]);
    if (!Number.isFinite(ratio) || ratio <= 0) return undefined;
    return options.reduce(
        (best, item) => {
            const distance = Math.abs(item.width / item.height - ratio);
            return distance < best.distance ? { value: item.value, distance } : best;
        },
        { value: "1:1", distance: Number.POSITIVE_INFINITY },
    ).value;
}

// Both the Firefly families and Midjourney render exactly one submission per call: `n` may not be
// raised (Midjourney returns its 4 images from that single n=1 submission).
function imageRequestCount(config: AiConfig, n: number) {
    return usesUnifiedImageJson(config) ? 1 : n;
}

// Every gpt-image, Gemini image model and Midjourney goes through the unified JSON /images/generations
// task (it honors reference images via `images[]`, unlike multipart /edits).
function usesUnifiedImageJson(config: AiConfig) {
    return isFireflyImageModel(config) || isMidjourneyImageModel(config);
}

const GPT_IMAGE_QUALITY_VALUES = ["low", "medium", "high", "xhigh", "max"];

/** 沧源的 gpt-image-2 只有低 / 中 / 高三档画质；2.5、2.6 和龙虾的 gpt-image-2 有五档。面板和请求共用。 */
export function gptImageQualities(model: string, isSync: boolean) {
    return !isSync && /^gpt-image-2$/i.test(model.trim()) ? GPT_IMAGE_QUALITY_VALUES.slice(0, 3) : GPT_IMAGE_QUALITY_VALUES;
}

// Detail-rendering quality (independent of resolution), default high. A value the model doesn't list
// (an xhigh left over from gpt-image-2.5) falls back to that default.
function gptImageQuality(config: AiConfig) {
    const quality = (config.quality || "").trim().toLowerCase();
    return gptImageQualities(config.model, isSyncImageConfig(config)).includes(quality) ? quality : "high";
}

/**
 * gpt-image-2 background mode: "transparent" cuts the area outside the subject to alpha=0,
 * "opaque" forces a filled background. "auto" (or any other value) sends nothing and leaves the
 * model's own default in place. Only gpt-image and nano-banana-3 accept the parameter.
 */
function gptImageBackground(config: AiConfig) {
    if (!isGptImageModel(config) && !isSyncImageConfig(config) && !isNanoBanana3Model(config.model)) return undefined;
    const background = (config.imageBackground || "").trim().toLowerCase();
    return background === "transparent" || background === "opaque" ? background : undefined;
}

/**
 * Alpha only survives in a format that has an alpha channel, and the Firefly branch otherwise omits
 * output_format entirely. Verified on gpt-image-2-4k: `background: transparent` alone comes back as
 * PNG color type 2 (no alpha channel at all); pairing it with an explicit output_format returns
 * color type 6 with real antialiased edges. Sent for every gpt-image-2 request regardless of the
 * background mode — nano-banana is excluded, it does not accept the field.
 *
 * Note this is necessary but NOT sufficient: the cutout itself is best-effort upstream. Solid,
 * closed-silhouette subjects come back as RGBA; wispy ones (fur, feather barbs, seed heads) come
 * back as plain RGB with no channel at all. Hence the "未抠出透明" badge on the result surfaces.
 */
function usesExplicitOutputFormat(config: AiConfig) {
    return isGptImageModel(config);
}

// Per-resolution maximum total pixels for gpt-image (each is a perfect square: 1024²/2048²/2880²).
const IMAGE_TIER_MAX_PIXELS: Record<string, number> = { "1K": 1048576, "2K": 4194304, "4K": 8294400 };

function integerGcd(a: number, b: number): number {
    while (b) {
        [a, b] = [b, a % b];
    }
    return a || 1;
}

/**
 * Convert an aspect ratio to an explicit gpt-image `size` for the selected resolution: exact ratio first
 * (both edges are 16·reducedRatio·k, so the ratio is preserved precisely), then the largest k that
 * still fits the tier's pixel budget and the 3840 max edge. Falls back to an approximate fit only
 * for pathological custom ratios that can't fit an exact multiple in the budget.
 */
function gptImageTierSize(ratioValue: string | undefined, tier: string): string | undefined {
    const budget = IMAGE_TIER_MAX_PIXELS[tier];
    if (!budget || !ratioValue) return undefined;
    let ratio: { width: number; height: number };
    try {
        ratio = parseImageRatio(ratioValue);
    } catch {
        return undefined;
    }
    const divisor = integerGcd(ratio.width, ratio.height);
    const a = ratio.width / divisor;
    const b = ratio.height / divisor;
    const maxEdgeUnits = Math.floor(IMAGE_MAX_EDGE / (IMAGE_SIZE_STEP * Math.max(a, b)));
    const maxBudgetUnits = Math.floor(Math.sqrt(budget / (IMAGE_SIZE_STEP * IMAGE_SIZE_STEP * a * b)));
    const units = Math.min(maxEdgeUnits, maxBudgetUnits);
    if (units >= 1) return `${IMAGE_SIZE_STEP * a * units}x${IMAGE_SIZE_STEP * b * units}`;
    // Fallback for ratios whose exact 16-multiple overflows the budget (large coprime dims like
    // 1517:809): keep the real ratio, take the largest long edge (multiple of 16, ≤ max edge) whose
    // pixels still fit the budget, and round the short edge to the NEAREST 16. Fills the budget while
    // keeping the ratio error typically <0.3% (vs snapping to a preset ratio, which can be many %).
    const isLandscape = ratio.width >= ratio.height;
    const longRatio = Math.max(ratio.width, ratio.height) / Math.min(ratio.width, ratio.height);
    const maxLong = Math.floor(IMAGE_MAX_EDGE / IMAGE_SIZE_STEP) * IMAGE_SIZE_STEP;
    for (let longSide = maxLong; longSide >= IMAGE_SIZE_STEP; longSide -= IMAGE_SIZE_STEP) {
        const shortSide = Math.max(IMAGE_SIZE_STEP, Math.round(longSide / longRatio / IMAGE_SIZE_STEP) * IMAGE_SIZE_STEP);
        if (longSide * shortSide <= budget) return isLandscape ? `${longSide}x${shortSide}` : `${shortSide}x${longSide}`;
    }
    return undefined;
}

/**
 * The exact reduced aspect ratio ("W:H") of a source image, from its real pixel dimensions.
 * gcd reduction keeps uncommon ratios exact (e.g. 3000x1600 → "15:8", 3500x1500 → "7:3").
 */
async function sourceImageRatio(source: ReferenceImage | undefined): Promise<string | undefined> {
    if (!source) return undefined;
    const dataUrl = source.dataUrl?.startsWith("data:") ? source.dataUrl : await imageToDataUrl(source);
    if (!dataUrl) return undefined;
    const { width, height } = await readImageMeta(dataUrl);
    const w = Math.round(width);
    const h = Math.round(height);
    if (!w || !h) return undefined;
    const g = integerGcd(w, h);
    return `${w / g}:${h / g}`;
}

/**
 * Size for a masked (inpaint) edit: the mask is pixel-aligned to the source, so the output MUST keep
 * the source's exact ratio — the panel's ratio is ignored. Only the OpenAI-style multipart /edits path
 * gets here, and it resolves the ratio to explicit pixels for the quality.
 */
async function maskEditRequestSize(quality: string | undefined, source: ReferenceImage | undefined): Promise<string | undefined> {
    const ratio = await sourceImageRatio(source);
    if (!ratio) return undefined;
    // Degrade gracefully for >3:1 or invalid ratios.
    try {
        return resolveRequestSize(quality, ratio);
    } catch {
        return undefined;
    }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("参考图读取失败，请重试"));
        image.src = src;
    });
}

function renderToPngDataUrl(source: CanvasImageSource, width: number, height: number): string {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const context = canvas.getContext("2d");
    if (!context) return "";
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
}

// The /edits endpoint requires the image and mask to share BOTH format and dimensions. The mask is a
// PNG at the source's natural size, but the stored source may be JPEG and/or larger than the upload
// budget. So for a masked edit we re-encode the source to PNG and render the mask to the exact same
// dimensions — downscaling both together only when the source PNG would exceed the budget.
// The /edits endpoint caps a single image around 10MB (binary). Keep the source PNG comfortably under
// that so we downscale as little as possible — preserving the unmasked regions' detail.
const MASK_EDIT_MAX_FILE_BYTES = Math.floor(9.5 * 1024 * 1024);
function base64FileBytes(dataUrl: string) {
    const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    return Math.floor((base64.length * 3) / 4);
}
async function prepareMaskEditFiles(sourceDataUrl: string, maskDataUrl: string): Promise<{ image: File; mask: File }> {
    const { image, mask } = await prepareMaskEditImages(sourceDataUrl, maskDataUrl);
    return {
        image: dataUrlToFile({ id: "source", name: "image.png", type: "image/png", dataUrl: image }),
        mask: dataUrlToFile({ id: "mask", name: "mask.png", type: "image/png", dataUrl: mask }),
    };
}

/** The pairing itself, as data URIs — Midjourney takes the same pair over JSON rather than as files. */
async function prepareMaskEditImages(sourceDataUrl: string, maskDataUrl: string): Promise<{ image: string; mask: string }> {
    const image = await loadImageElement(sourceDataUrl);
    const naturalWidth = image.naturalWidth || 1;
    const naturalHeight = image.naturalHeight || 1;
    const naturalLong = Math.max(naturalWidth, naturalHeight);
    let width = naturalWidth;
    let height = naturalHeight;
    let imagePng = "";
    for (const maxEdge of [naturalLong, IMAGE_MAX_EDGE, 3072, 2560, 2048, 1600, 1280]) {
        const scale = Math.min(1, maxEdge / naturalLong);
        width = Math.max(1, Math.round(naturalWidth * scale));
        height = Math.max(1, Math.round(naturalHeight * scale));
        imagePng = renderToPngDataUrl(image, width, height);
        if (imagePng && base64FileBytes(imagePng) <= MASK_EDIT_MAX_FILE_BYTES) break;
    }
    if (!imagePng) imagePng = sourceDataUrl;
    const maskImage = await loadImageElement(maskDataUrl);
    const maskPng = renderToPngDataUrl(maskImage, width, height) || maskDataUrl;
    return { image: imagePng, mask: maskPng };
}

/** A reference image as the contract wants it: compressed, then uploaded for an HTTPS URL. */
async function hostedReferenceUrl(image: ReferenceImage) {
    return toHostedImageUrl(await compressReferenceImage(await imageToDataUrl(image)));
}

/** The source/mask pair, aligned to one format and size first, then uploaded as two URLs. */
async function hostedMaskEditPair(source: ReferenceImage, mask: ReferenceImage) {
    const pair = await prepareMaskEditImages(await imageToDataUrl(source), mask.dataUrl);
    const [image, maskUrl] = await Promise.all([toHostedImageUrl(pair.image), toHostedImageUrl(pair.mask)]);
    return { image, mask: maskUrl };
}

/**
 * 蒙版对模型只是提示：整张图都会重画，圈外的颜色、灯光常跟着变（gpt-image-2 实测圈外 26% 的像素明显变了），
 * 但构图逐处对齐。所以只取圈内，圈外换回原图，结果和原图一样大。
 */
async function restoreOutsideMask(source: ReferenceImage, edited: GeneratedImageItem, mask: ReferenceImage): Promise<GeneratedImageItem> {
    const [sourceImage, editedImage, maskImage] = await Promise.all([await imageToDataUrl(source), await imageToDataUrl(edited), mask.dataUrl].map((src) => loadImageElement(src)));
    const { naturalWidth: width, naturalHeight: height } = sourceImage;
    // 比例对不上（原图超过 3:1、渠道没按 size 出图），圈内和圈外接不起来。
    if (Math.abs((editedImage.naturalWidth * height) / (editedImage.naturalHeight * width) - 1) > 0.02) throw new Error("修改后的图和原图比例不一致");
    const createLayer = (layerWidth: number, layerHeight: number) => {
        const context = Object.assign(document.createElement("canvas"), { width: layerWidth, height: layerHeight }).getContext("2d");
        if (!context) throw new Error("图片合成失败");
        context.imageSmoothingQuality = "high";
        return context;
    };
    const draw = (context: CanvasRenderingContext2D, image: CanvasImageSource, operation: GlobalCompositeOperation) => {
        context.globalCompositeOperation = operation;
        context.drawImage(image, 0, 0, context.canvas.width, context.canvas.height);
    };
    const region = createLayer(width, height);
    region.fillRect(0, 0, width, height);
    draw(region, maskImage, "destination-out");
    // 缩小再放大等于柔化，往上叠两遍：圈内始终全是新图，过渡只落在圈外一小圈。不用 filter: blur，Safari 不支持。
    const feather = Math.max(width, height) / 128;
    const soft = createLayer(Math.ceil(width / feather), Math.ceil(height / feather));
    draw(soft, region.canvas, "source-over");
    draw(region, soft.canvas, "lighter");
    draw(region, soft.canvas, "lighter");
    // 先挖掉再补上，不直接盖：透明背景的图里，圈内改成透明的地方不会露出原来的内容。
    const result = createLayer(width, height);
    draw(result, sourceImage, "source-over");
    draw(result, region.canvas, "destination-out");
    draw(region, editedImage, "source-in");
    draw(result, region.canvas, "lighter");
    return { ...edited, dataUrl: result.canvas.toDataURL("image/png") };
}

function shouldFetchTaskContentImage(config: AiConfig, imageCount = 1) {
    // All Firefly families expose the finished image over the HTTPS /content endpoint. Their
    // data[].url can point to a host the browser (mixed content) / CF proxy (403) can't reach,
    // so we always download via /content.
    //
    // Midjourney is deliberately excluded: /content serves a single file, but one submission returns
    // four images, so its data[].url list (already re-hosted by the platform) is the only complete
    // result — collapsing it to /content would silently drop three of the four. A layered
    // nano-banana-3 result (one image per layer) is the same case.
    return isFireflyImageModel(config) && !(imageCount > 1 && isNanoBanana3Model(config.model));
}

// Midjourney's, gpt-image-2.5's and the quality-tier Gemini models' pages all ask for a 5-10s polling
// interval; the other families are fine at 2s.
function imageTaskPollIntervalMs(config: AiConfig) {
    return isMidjourneyImageModel(config) || isGptImage25Model(config) || isGeminiQualityTierModel(config.model) ? 5000 : 2000;
}

/**
 * 所有图片模型统一等 12 分钟。
 *
 * 以前按模型分了 12 / 12 / 4 分钟三档，那个 4 分钟档（1K/2K 档、nano-banana）是唯一会误杀的：
 * 上游只要慢一点就被判超时、句柄丢弃、钱白花。而这个上限本来也不再是"放弃"的意思——到期时
 * 句柄会留下，重新打开页面还能接着取结果。
 */
const IMAGE_TASK_DEADLINE_MS = 12 * 60 * 1000;

function normalizeModelRatioSize(size: string) {
    const value = size.trim().toLowerCase();
    if (!value || value === "auto") return undefined;
    if (IMAGE_RATIO_OPTIONS.some((item) => item.value === value)) return value;
    const dimensions = parseImageDimensions(value);
    if (!dimensions) return value;
    const ratio = dimensions.width / dimensions.height;
    return IMAGE_RATIO_OPTIONS.reduce(
        (best, item) => {
            const distance = Math.abs(item.width / item.height - ratio);
            return distance < best.distance ? { value: item.value, distance } : best;
        },
        { value: "1:1", distance: Number.POSITIVE_INFINITY },
    ).value;
}

/**
 * 创建请求的响应：要么当场就带了图，要么给一个任务句柄。
 * 句柄在这里就交回调用方，好让它先存盘再开始轮询——轮询是在栈上跑的，刷新就没了。
 */
async function taskOrImages(payload: ImageApiResponse, config: AiConfig, kind: ImageTaskKind, selectedModel: string, options?: RequestOptions): Promise<ImageTaskCreation> {
    if (typeof payload.code === "number" && payload.code !== 0) throw new Error(payload.msg || "请求失败");
    const images = imageItemsFromPayload(payload);
    if (images.length) {
        // 这里没有轮询循环可以重试，而图已经在手上了：/content 拿不到就退回 data[].url，别把整次创建拖垮。
        const contentImage = shouldFetchTaskContentImage(config, images.length) && payload.id ? await fetchTaskContentImage(config, payload.id, options).catch(() => null) : null;
        return { images: contentImage ? [contentImage] : images };
    }
    if (!payload.id) throw new Error(payload.error?.message || payload.msg || "接口没有返回图片");
    return { task: { id: payload.id, kind, model: selectedModel } };
}

/**
 * Terminal task states. The relay does not normalise these across model families: the OpenAI-style
 * families report "failed", while the Midjourney ones pass through MJ's own vocabulary
 * (SUBMITTED / IN_PROGRESS / SUCCESS / FAILURE). An unlisted terminal state is the worst case — it
 * reads as "still queued", so the poll burns its whole budget and reports a timeout for a task that
 * died in the first few seconds.
 */
const IMAGE_TASK_FAILED_STATUSES = ["failed", "failure", "fail", "error", "cancelled", "canceled", "rejected", "moderated", "banned", "expired", "timeout", "timed_out"];
const IMAGE_TASK_SUCCESS_STATUSES = ["completed", "succeeded", "success", "finished", "done"];

/**
 * 查一次任务状态。上游明确报出来的失败（含它自己的超时）在这里就变成 failed 并带上原文，由循环
 * 当场终结——绝不能把它交给 isTransientRequestError 当网络抖动重试。真正的网络错误则原样抛出，
 * 让循环去退避重试；其余（鉴权、参数错）转成可读文案后抛出，立刻失败。
 */
export async function pollImageTaskOnce(config: AiConfig, task: ImageGenerationTask, options?: RequestOptions): Promise<TaskPollState<GeneratedImageItem[]>> {
    const requestConfig = resolveModelRequestConfig(config, task.model);
    try {
        const response = await axios.get<ImageApiResponse>(aiApiUrl(requestConfig, `/images/${task.kind}/${task.id}`), {
            headers: { ...aiHeaders(requestConfig), "Cache-Control": "no-cache", Pragma: "no-cache" },
            params: { _t: Date.now() },
            signal: options?.signal,
            timeout: TASK_POLL_TIMEOUT_MS,
        });
        if (typeof response.data.code === "number" && response.data.code !== 0) return { status: "failed", error: response.data.msg || "任务查询失败" };
        const images = imageItemsFromPayload(response.data);
        if (images.length) {
            const contentImage = shouldFetchTaskContentImage(requestConfig, images.length) ? await fetchTaskContentImage(requestConfig, task.id, options) : null;
            return { status: "completed", result: contentImage ? [contentImage] : images };
        }
        const status = (response.data.status || "").toLowerCase();
        const upstreamMessage = imagePayloadMessage(response.data);
        if (IMAGE_TASK_FAILED_STATUSES.includes(status) || upstreamMessage) {
            return { status: "failed", error: response.data.error?.message || response.data.msg || upstreamMessage || `图片生成失败${status ? `（${response.data.status}）` : ""}` };
        }
        if (IMAGE_TASK_SUCCESS_STATUSES.includes(status)) {
            const contentImage = shouldFetchTaskContentImage(requestConfig) ? await fetchTaskContentImage(requestConfig, task.id, options) : null;
            if (contentImage) return { status: "completed", result: [contentImage] };
            if ((isGptImageModel(requestConfig) && selectedImageResolution(requestConfig) === "4K") || isMidjourneyImageModel(requestConfig)) return { status: "failed", error: "图片任务已完成，但接口没有返回图片 URL" };
        }
        // Name the last state the task reported. Without it a timeout is indistinguishable between "the
        // queue really is that slow" and "we never recognised the state the task ended in".
        return { status: "pending", detail: [response.data.status && `状态 ${response.data.status}`, response.data.progress && `进度 ${response.data.progress}`].filter(Boolean).join("，") || undefined };
    } catch (error) {
        if (isTransientRequestError(error)) throw error;
        throw new Error(readAxiosError(error, "任务查询失败"));
    }
}

/** 轮询到出结果。到期返回 deadline 而不是抛错：句柄还有效，调用方可以留着下次接着取。 */
export function pollImageTask(config: AiConfig, task: ImageGenerationTask, options?: RequestOptions) {
    const requestConfig = resolveModelRequestConfig(config, task.model);
    return pollUntilSettled({
        poll: () => pollImageTaskOnce(config, task, options),
        intervalMs: imageTaskPollIntervalMs(requestConfig),
        deadlineMs: IMAGE_TASK_DEADLINE_MS,
        signal: options?.signal,
    });
}

export function imageTaskTimeoutMessage(detail?: string) {
    return `图片生成超时，请稍后重试${detail ? `（最后${detail}）` : "（接口始终没有返回任务状态）"}`;
}

async function fetchTaskContentImage(config: AiConfig, taskId: string, options?: RequestOptions) {
    try {
        // 不加 timeout：这是可能好几 MB 的图片下载，慢网下会被误杀。
        const response = await axios.get<Blob>(aiApiUrl(config, `/images/${taskId}/content`), { headers: aiHeaders(config), responseType: "blob", signal: options?.signal });
        return { id: nanoid(), dataUrl: await blobToDataUrl(response.data) };
    } catch (error) {
        // 网络抖动要往上抛给轮询重试。吞掉的话，一张已经生成完、已经付过钱的 4K / Midjourney 图
        // 会因为下载时闪了一下就变成"任务已完成但没有返回图片 URL"的硬失败。
        if (isTransientRequestError(error)) throw error;
        return null;
    }
}

function blobToDataUrl(blob: Blob) {
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("读取图片失败"));
        reader.readAsDataURL(blob);
    });
}

function buildEditFormData({
    requestConfig,
    requestPrompt,
    n,
    quality,
    requestSize,
    useAsyncTask,
    files,
    maskFile,
}: {
    requestConfig: AiConfig;
    requestPrompt: string;
    n: number;
    quality: string | undefined;
    requestSize: string | undefined;
    useAsyncTask: boolean;
    files: File[];
    maskFile?: File;
}) {
    const formData = new FormData();
    formData.set("model", requestConfig.model);
    formData.set("prompt", withSystemPrompt(requestConfig, requestPrompt));
    formData.set("n", String(imageRequestCount(requestConfig, n)));
    if (useAsyncTask) {
        formData.set("async", "true");
        formData.set("stream", "false");
    } else {
        formData.set("response_format", "b64_json");
    }
    // 统一契约的模型都走 JSON，只有不在契约上的渠道（OpenAI 原生 /images/edits）才用这份表单。
    formData.set("output_format", IMAGE_OUTPUT_FORMAT);
    if (quality) formData.set("quality", quality);
    if (requestSize) formData.set("size", requestSize);
    // Multi-image references repeat the `image` field — the API rejects `image[]`.
    files.forEach((file) => formData.append("image", file));
    if (maskFile) formData.set("mask", maskFile);
    return formData;
}

function readAxiosError(error: unknown, fallback: string) {
    if (axios.isCancel(error)) return "请求已取消";
    if (axios.isAxiosError<{ error?: { message?: string }; msg?: string; code?: number }>(error)) {
        const responseData = error.response?.data;
        return responseData?.msg || responseData?.error?.message || readStatusError(error.response?.status, fallback);
    }
    if (error instanceof DOMException && error.name === "AbortError") return "请求已取消";
    return error instanceof Error ? error.message : fallback;
}
function readStatusError(status: number | undefined, fallback: string) {
    if (status === 401 || status === 403) return "鉴权失败，请检查 API Key、套餐权限或模型权限";
    if (status === 429) return "请求被限流或额度不足，请稍后重试";
    return status ? `${fallback}：${status}` : fallback;
}

function withSystemPrompt(config: AiConfig, prompt: string) {
    const systemPrompt = config.systemPrompt.trim();
    return systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt;
}

function aiApiUrl(config: AiConfig, path: string) {
    return buildApiUrl(config.baseUrl, path);
}

function aiHeaders(config: AiConfig, contentType?: string) {
    return {
        Authorization: `Bearer ${config.apiKey}`,
        ...(contentType ? { "Content-Type": contentType } : {}),
    };
}

function geminiBaseUrl(config: Pick<AiConfig, "baseUrl">) {
    const normalizedBaseUrl = config.baseUrl.trim().replace(/\/+$/, "");
    const lowerBaseUrl = normalizedBaseUrl.toLowerCase();
    return lowerBaseUrl.endsWith("/v1") || lowerBaseUrl.endsWith("/v1beta") ? normalizedBaseUrl : `${normalizedBaseUrl}/v1beta`;
}

function geminiModelName(model: string) {
    return model.trim().replace(/^models\//, "");
}

function geminiApiUrl(config: Pick<AiConfig, "baseUrl" | "model">, action?: "generateContent" | "streamGenerateContent") {
    const baseUrl = geminiBaseUrl(config);
    if (!action) return `${baseUrl}/models`;
    return `${baseUrl}/models/${encodeURIComponent(geminiModelName(config.model))}:${action}`;
}

function geminiHeaders(config: Pick<AiConfig, "apiKey">) {
    return {
        "x-goog-api-key": config.apiKey,
        "Content-Type": "application/json",
    };
}

function withSystemMessage<T extends ResponseInputMessage>(config: AiConfig, messages: T[]): ResponseInputMessage[] {
    const systemPrompt = config.systemPrompt.trim();
    return systemPrompt ? [{ role: "system" as const, content: systemPrompt }, ...messages] : messages;
}

function toResponseInput(messages: ResponseInputMessage[]): ResponseInputItem[] {
    return messages.flatMap((message): ResponseInputItem[] => {
        if ("type" in message) return [message];
        if (message.role === "tool") return [{ type: "function_call_output", call_id: message.tool_call_id, output: message.content }];
        return [{ role: message.role, content: toResponseContent(message.content || "") }];
    });
}

function toResponseContent(content: ResponseMessageContent): string | ResponseInputContent[] {
    if (!Array.isArray(content)) return String(content || "");
    return content.map((item) => (item.type === "text" ? { type: "input_text" as const, text: item.text } : { type: "input_image" as const, image_url: item.image_url.url }));
}

function toResponseTool(tool: ResponseFunctionTool): ResponseApiToolDefinition {
    return {
        type: "function",
        name: tool.function.name,
        description: tool.function.description,
        parameters: tool.function.parameters,
        strict: tool.function.strict,
    };
}

function parseToolResponse(payload: ResponseApiPayload): ToolResponseResult {
    const output = payload.output || [];
    const content =
        payload.output_text ||
        output
            .flatMap((item) => (item.type === "message" ? item.content || [] : []))
            .map((item) => item.text || "")
            .join("");
    const toolCalls = output
        .filter((item): item is Extract<ResponseApiOutputItem, { type?: "function_call" }> => item.type === "function_call")
        .map((item) => ({
            id: item.call_id || item.id || "",
            type: "function" as const,
            function: { name: item.name || "", arguments: item.arguments || "{}" },
        }))
        .filter((item) => item.id && item.function.name);
    return { content, toolCalls };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function responseErrorMessage(value: unknown) {
    if (!isRecord(value)) return "";
    const error = isRecord(value.error) ? value.error : undefined;
    const response = isRecord(value.response) ? value.response : undefined;
    const responseError = response && isRecord(response.error) ? response.error : undefined;
    return stringValue(value.msg) || stringValue(error?.message) || stringValue(responseError?.message);
}

function stringValue(value: unknown) {
    return typeof value === "string" ? value : "";
}

function validateResponsePayload(payload: ResponseApiPayload) {
    if (typeof payload.code === "number" && payload.code !== 0) throw new Error(payload.msg || "请求失败");
    if (payload.error?.message) throw new Error(payload.error.message);
}

function validateGeminiPayload(payload: GeminiPayload) {
    if (payload.error?.message) throw new Error(payload.error.message);
    if (payload.promptFeedback?.blockReason) throw new Error(`Gemini 拒绝了本次请求：${payload.promptFeedback.blockReason}`);
}

async function readFetchError(response: Response, fallback: string) {
    const text = await response.text();
    if (!text) return readStatusError(response.status, fallback);
    try {
        return responseErrorMessage(JSON.parse(text)) || readStatusError(response.status, fallback);
    } catch {
        return text.slice(0, 300) || readStatusError(response.status, fallback);
    }
}

function consumeResponseStreamBlock(block: string, state: ResponseStreamState, onDelta?: (text: string) => void) {
    const data = block
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).replace(/^ /, ""))
        .join("\n")
        .trim();
    if (!data || data === "[DONE]") return;
    const event = JSON.parse(data) as Record<string, unknown>;
    const type = stringValue(event.type);
    const errorMessage = responseErrorMessage(event);
    if (errorMessage) state.error = errorMessage;
    if (type === "response.output_text.delta" && typeof event.delta === "string") {
        state.text += event.delta;
        onDelta?.(state.text);
    }
    if (type === "response.output_text.done" && !state.text && typeof event.text === "string") {
        state.text = event.text;
        onDelta?.(state.text);
    }
    if (type === "response.completed" && isRecord(event.response)) {
        state.payload = event.response as ResponseApiPayload;
    } else if (Array.isArray(event.output)) {
        state.payload = event as ResponseApiPayload;
    }
}

function consumeResponseStreamText(state: ResponseStreamState, text: string, onDelta?: (text: string) => void, flush = false) {
    state.buffer += text;
    for (;;) {
        const match = state.buffer.match(/\r?\n\r?\n/);
        if (!match) break;
        const index = match.index ?? 0;
        consumeResponseStreamBlock(state.buffer.slice(0, index), state, onDelta);
        state.buffer = state.buffer.slice(index + match[0].length);
    }
    if (flush && state.buffer.trim()) {
        consumeResponseStreamBlock(state.buffer, state, onDelta);
        state.buffer = "";
    }
}

async function requestStreamingResponse(config: AiConfig, body: Record<string, unknown>, onDelta?: (text: string) => void, options?: RequestOptions): Promise<ToolResponseResult> {
    const response = await fetch(aiApiUrl(config, "/responses"), {
        method: "POST",
        headers: { ...aiHeaders(config, "application/json"), Accept: "text/event-stream" },
        body: JSON.stringify({ ...body, stream: true }),
        signal: options?.signal,
    });
    if (!response.ok) throw new Error(await readFetchError(response, "请求失败"));
    if (!response.body) {
        const payload = (await response.json()) as ResponseApiPayload;
        validateResponsePayload(payload);
        return parseToolResponse(payload);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const state: ResponseStreamState = { buffer: "", text: "" };
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        consumeResponseStreamText(state, decoder.decode(value, { stream: true }), onDelta);
        if (state.error) throw new Error(state.error);
    }
    consumeResponseStreamText(state, decoder.decode(), onDelta, true);
    if (state.error) throw new Error(state.error);
    if (!state.payload) return { content: state.text, toolCalls: [] };
    validateResponsePayload(state.payload);
    const result = parseToolResponse(state.payload);
    return { ...result, content: state.text || result.content };
}

function toGeminiBody(config: AiConfig, messages: ResponseInputMessage[], extra?: Record<string, unknown>) {
    const systemText = [config.systemPrompt.trim(), ...messages.flatMap((message) => (!("type" in message) && message.role === "system" ? [geminiTextContent(message.content)] : []))].filter(Boolean).join("\n\n");
    const contents = toGeminiContents(messages.filter((message) => ("type" in message ? true : message.role !== "system")));
    return {
        contents,
        ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
        ...extra,
    };
}

function toGeminiContents(messages: ResponseInputMessage[]): GeminiContent[] {
    const callNameById = new Map<string, string>();
    return messages.flatMap((message): GeminiContent[] => {
        if ("type" in message) {
            callNameById.set(message.call_id, message.name);
            return [{ role: "model", parts: [{ functionCall: { id: message.call_id, name: message.name, args: jsonObject(message.arguments) }, ...(message.thoughtSignature ? { thoughtSignature: message.thoughtSignature } : {}) }] }];
        }
        if (message.role === "tool") {
            const name = callNameById.get(message.tool_call_id) || "tool_result";
            return [{ role: "user", parts: [{ functionResponse: { id: message.tool_call_id, name, response: { result: jsonValue(message.content) } } }] }];
        }
        return [{ role: message.role === "assistant" ? "model" : "user", parts: toGeminiParts(message.content) }];
    });
}

function toGeminiParts(content: ResponseMessageContent): GeminiPart[] {
    if (!Array.isArray(content)) return [{ text: String(content || "") }];
    return content.map((item) => (item.type === "text" ? { text: item.text } : toGeminiImagePart(item.image_url.url)));
}

function toGeminiImagePart(url: string): GeminiPart {
    const match = url.match(/^data:([^;,]+);base64,(.+)$/);
    if (match) return { inlineData: { mimeType: match[1], data: match[2] } };
    return { fileData: { fileUri: url, mimeType: "image/png" } };
}

function geminiTextContent(content: ResponseMessageContent) {
    if (!Array.isArray(content)) return String(content || "");
    return content.map((item) => (item.type === "text" ? item.text : item.image_url.url)).join("\n");
}

function jsonObject(value: string): Record<string, unknown> {
    const parsed = jsonValue(value);
    return isRecord(parsed) ? parsed : {};
}

function jsonValue(value: string): unknown {
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

function toGeminiToolOptions(tools: ResponseFunctionTool[], toolChoice: ToolChoice) {
    if (!tools.length) return {};
    const functionDeclarations = tools.map((tool) => ({
        name: tool.function.name,
        description: tool.function.description,
        parameters: tool.function.parameters,
    }));
    const functionCallingConfig = typeof toolChoice === "object" ? { mode: "ANY", allowedFunctionNames: [toolChoice.name] } : { mode: toolChoice === "required" ? "ANY" : "AUTO" };
    return {
        tools: [{ functionDeclarations }],
        toolConfig: { functionCallingConfig },
    };
}

async function requestGeminiStreamingResponse(config: AiConfig, body: Record<string, unknown>, onDelta?: (text: string) => void, options?: RequestOptions): Promise<ToolResponseResult> {
    const response = await fetch(`${geminiApiUrl(config, "streamGenerateContent")}?alt=sse`, {
        method: "POST",
        headers: geminiHeaders(config),
        body: JSON.stringify(body),
        signal: options?.signal,
    });
    if (!response.ok) throw new Error(await readFetchError(response, "请求失败"));
    if (!response.body) {
        const payload = (await response.json()) as GeminiPayload;
        return parseGeminiToolResponse(payload);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const state: GeminiStreamState = { buffer: "", text: "", toolCalls: [] };
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        consumeGeminiStreamText(state, decoder.decode(value, { stream: true }), onDelta);
        if (state.error) throw new Error(state.error);
    }
    consumeGeminiStreamText(state, decoder.decode(), onDelta, true);
    if (state.error) throw new Error(state.error);
    return { content: state.text, toolCalls: state.toolCalls };
}

function consumeGeminiStreamText(state: GeminiStreamState, text: string, onDelta?: (text: string) => void, flush = false) {
    state.buffer += text;
    for (;;) {
        const match = state.buffer.match(/\r?\n\r?\n/);
        if (!match) break;
        const index = match.index ?? 0;
        consumeGeminiStreamBlock(state.buffer.slice(0, index), state, onDelta);
        state.buffer = state.buffer.slice(index + match[0].length);
    }
    if (flush && state.buffer.trim()) {
        consumeGeminiStreamBlock(state.buffer, state, onDelta);
        state.buffer = "";
    }
}

function consumeGeminiStreamBlock(block: string, state: GeminiStreamState, onDelta?: (text: string) => void) {
    const data = block
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).replace(/^ /, ""))
        .join("\n")
        .trim();
    if (!data || data === "[DONE]") return;
    const result = parseGeminiToolResponse(JSON.parse(data) as GeminiPayload);
    if (result.content) {
        state.text += result.content;
        onDelta?.(state.text);
    }
    state.toolCalls.push(...result.toolCalls);
}

function parseGeminiToolResponse(payload: GeminiPayload): ToolResponseResult {
    validateGeminiPayload(payload);
    const parts = payload.candidates?.flatMap((candidate) => candidate.content?.parts || []) || [];
    const content = parts.map((part) => part.text || "").join("");
    const toolCalls = parts
        .map((part) => part.functionCall)
        .filter((call): call is NonNullable<GeminiPart["functionCall"]> => Boolean(call?.name))
        .map((call) => {
            const part = parts.find((item) => item.functionCall === call);
            const thoughtSignature = part?.thoughtSignature || part?.thought_signature;
            return {
                id: call.id || nanoid(),
                type: "function" as const,
                function: { name: call.name || "", arguments: JSON.stringify(call.args || {}) },
                ...(thoughtSignature ? { thoughtSignature } : {}),
            };
        });
    return { content, toolCalls };
}

async function requestGeminiImages(config: AiConfig, prompt: string, references: ReferenceImage[], count: number, options?: RequestOptions) {
    const requests = Array.from({ length: count }, () => requestGeminiImagesOnce(config, prompt, references, options));
    return (await Promise.all(requests)).flat();
}

async function requestGeminiImagesOnce(config: AiConfig, prompt: string, references: ReferenceImage[], options?: RequestOptions) {
    const parts: GeminiPart[] = [{ text: prompt }];
    for (const image of references) {
        parts.push(toGeminiImagePart(await compressReferenceImage(await imageToDataUrl(image), GEMINI_REFERENCE_MAX_BYTES)));
    }
    const response = await axios.post<GeminiPayload>(
        geminiApiUrl(config, "generateContent"),
        {
            ...toGeminiBody(config, [{ role: "user", content: prompt }], { generationConfig: geminiImageGenerationConfig(config) }),
            contents: [{ role: "user", parts }],
        },
        { headers: geminiHeaders(config), signal: options?.signal },
    );
    return parseGeminiImagePayload(response.data);
}

// 怪兽单张参考图（base64 之后）超过 7MB 会直接断开连接，留点余量。
const GEMINI_REFERENCE_MAX_BYTES = 6 * 1024 * 1024;
const GEMINI_MAX_REFERENCES = 14;

/**
 * 比例只发 10 种预设之一（不传时模型自己挑横竖），清晰度来自面板的「分辨率」。思考档只有怪兽的
 * nano-banana-2.1 认，Pro / 3.1 发了也没回显，所以只给它发，固定最高档。
 */
function geminiImageGenerationConfig(config: AiConfig) {
    const aspectRatio = snapRequestRatio(config.size, GEMINI_RATIO_OPTIONS);
    const imageSize = supportsGeminiImageSize(config.model) ? selectedImageResolution(config) : undefined;
    return {
        responseModalities: ["TEXT", "IMAGE"],
        ...(aspectRatio || imageSize ? { imageConfig: { ...(aspectRatio ? { aspectRatio } : {}), ...(imageSize ? { imageSize } : {}) } } : {}),
        ...(isNanoBanana21Model(config.model) ? { thinkingConfig: { thinkingLevel: "high" } } : {}),
    };
}

/**
 * parts 的段数和顺序都不固定：怪兽常同时回 inlineData 和同一张图的 fileData，复杂编辑还会先回几张
 * 中间稿。所以只取最后一张 inlineData，没有才退到 fileUri。没出图时把拦截原因或模型的文字回复报出来。
 */
function parseGeminiImagePayload(payload: GeminiPayload) {
    validateGeminiPayload(payload);
    const candidates = payload.candidates || [];
    const parts = candidates.flatMap((candidate) => candidate.content?.parts || []);
    const inlineData = parts
        .map((part) => part.inlineData || (part.inline_data ? { mimeType: part.inline_data.mimeType || part.inline_data.mime_type, data: part.inline_data.data } : undefined))
        .filter((data) => data?.data)
        .pop();
    const image = inlineData
        ? `data:${inlineData.mimeType || "image/png"};base64,${inlineData.data}`
        : parts
              .map((part) => part.fileData?.fileUri)
              .filter(Boolean)
              .pop();
    if (image) return [{ id: nanoid(), dataUrl: image }];
    const blocked = candidates.map((candidate) => candidate.finishReason).find((reason) => reason && reason !== "STOP");
    if (blocked) throw new Error(`Gemini 中途拒绝生成（${blocked}），换个说法再试`);
    const text = parts
        .map((part) => part.text || "")
        .join("")
        .trim();
    if (text) throw new Error(`Gemini 没有出图，模型回复：${text.slice(0, 300)}`);
    throw new Error("Gemini 没有返回图片，多半是被内容审核拦下（不计费），可以直接重试");
}

/** The size/quality fields each model family accepts, per its own model page. */
function imageGenerationModelFields(requestConfig: AiConfig, requestSize: string | undefined, quality: string | undefined, prompt: string) {
    if (isMidjourneyImageModel(requestConfig)) return midjourneyFields(requestConfig, prompt, requestSize);
    // nano-banana-3: 同下，再加 8k、拆图和固定的 thinking_level（background 在 postImageTask 里统一发）。
    if (isNanoBanana3Model(requestConfig.model)) {
        const layers = nanoBanana3Layers(requestConfig.imageLayers);
        return {
            ...(requestSize ? { size: requestSize } : {}),
            quality: selectedImageResolution(requestConfig, NANO_BANANA_3_RESOLUTIONS).toLowerCase(),
            ...(layers ? { layer: true, layer_max_count: layers } : {}),
            thinking_level: "high",
        };
    }
    // The quality-tier Gemini models (nano-banana-2.1, 3-pro, 3.1-flash): a whitelisted ratio in `size`,
    // the tier in `quality` (lowercase k).
    if (isGeminiQualityTierModel(requestConfig.model)) {
        return { ...(requestSize ? { size: requestSize } : {}), quality: selectedImageResolution(requestConfig).toLowerCase() };
    }
    // gpt-image: ratio × 「分辨率」 as an explicit pixel `size`, plus the quality knob. There is no tier
    // field, so the pixels are the only thing carrying the resolution — a missing ratio ("auto" left
    // over from nano-banana-3) counts as 1:1 instead of dropping `size` and the resolution with it.
    if (isGptImageModel(requestConfig)) {
        const size = gptImageTierSize(requestSize || "1:1", selectedImageResolution(requestConfig));
        return { ...(size ? { size } : {}), quality: gptImageQuality(requestConfig) };
    }
    return { ...(quality ? { quality } : {}), ...(requestSize ? { size: requestSize } : {}), output_format: IMAGE_OUTPUT_FORMAT };
}

/**
 * Unified JSON image task. The endpoint follows the payload, per the relay's unified contract: a
 * request carrying reference images is an edit and goes to /images/edits, everything else is a plain
 * generation on /images/generations. The async task is then polled on whichever endpoint created it.
 * Midjourney is the exception: always /images/generations, polled on /images/tasks.
 *
 * `imageUrls` and `mask` carry the contract's documented HTTPS URL form: the browser's images are
 * uploaded to R2 first (see hostedReferenceUrl) because gpt-image-2.5 no longer accepts data URIs.
 * Where no upload endpoint is configured they fall back to data URIs, which the relay still tolerates.
 */
async function postImageTask(requestConfig: AiConfig, selectedModel: string, prompt: string, imageUrls: string[], n: number, options?: RequestOptions, mask?: string): Promise<ImageTaskCreation> {
    const isMidjourney = isMidjourneyImageModel(requestConfig);
    const kind: ImageTaskKind = imageUrls.length && !isMidjourney ? "edits" : "generations";
    const quality = resolveImageQualityForRequest(requestConfig, normalizeQuality(requestConfig.quality));
    const useAsyncTask = shouldUseAsyncImageTask(requestConfig);
    const requestSize = useAsyncTask ? asyncRequestSize(requestConfig, quality) : resolveRequestSize(quality, requestConfig.size);
    const useFireflyFields = isFireflyImageModel(requestConfig);
    // response_format=url is the contract's recommendation and every one of these model pages lists
    // it: gpt-image-2's 2K crashes on the b64_json default, Midjourney's four results are
    // re-hosted URLs anyway, and nano-banana's page recommends it too.
    const useUrlResponseFormat = useFireflyFields || isMidjourney;
    const useOpenAiAsyncExtras = !useUrlResponseFormat;
    const fullPrompt = withSystemPrompt(requestConfig, prompt);
    const response = await axios.post<ImageApiResponse>(
        aiApiUrl(requestConfig, `/images/${kind}`),
        {
            model: requestConfig.model,
            prompt: fullPrompt,
            n: imageRequestCount(requestConfig, n),
            ...(imageUrls.length ? { images: imageUrls } : {}),
            ...(mask ? { mask } : {}),
            ...imageGenerationModelFields(requestConfig, requestSize, quality, fullPrompt),
            // background / output_format are "仅模型页列出时可用": gpt-image takes both, nano-banana-3 only background.
            // `stream` does not appear in the contract's field table at all, so it is no longer sent.
            ...(gptImageBackground(requestConfig) ? { background: gptImageBackground(requestConfig) } : {}),
            ...(usesExplicitOutputFormat(requestConfig) ? { output_format: IMAGE_OUTPUT_FORMAT } : {}),
            ...(useAsyncTask ? { async: true, ...(useUrlResponseFormat ? { response_format: "url" } : {}), ...(useOpenAiAsyncExtras ? { output_compression: 100 } : {}) } : { response_format: "b64_json" }),
        },
        { headers: aiHeaders(requestConfig, "application/json"), signal: options?.signal },
    );
    return useAsyncTask ? taskOrImages(response.data, requestConfig, isMidjourney ? "tasks" : kind, selectedModel, options) : { images: parseImagePayload(response.data) };
}

/**
 * 创建请求失败时的兜底文案。
 *
 * "根本没收到响应"和"请求压根没送到"在 HTTP 层面长得一模一样，所以这一刻无法判断上游是不是已经
 * 建好任务、已经在扣钱了。不能自动重发（会双倍扣费），但至少别再说"请求失败"让人以为没花钱。
 */
function readCreateError(error: unknown) {
    if (axios.isAxiosError(error) && !axios.isCancel(error) && !error.response) return "请求已发出但未收到响应，上游可能仍在生成，请稍后确认";
    return readAxiosError(error, "请求失败");
}

/** 点击的这一刻就是离线的，请求确定没离开本机，直接拦下比发出去再失败干净。 */
function assertOnline() {
    if (navigator.onLine === false) throw new Error("当前网络已断开，请恢复网络后再试");
}

export async function createGenerationTask(config: AiConfig, prompt: string, options?: RequestOptions): Promise<ImageTaskCreation> {
    const selectedModel = config.model || config.imageModel;
    const requestConfig = resolveModelRequestConfig(config, selectedModel);
    const n = Math.max(1, Math.min(15, Math.floor(Math.abs(Number(config.count)) || 1)));
    assertOnline();
    if (requestConfig.apiFormat === "gemini") {
        try {
            // Gemini 一次请求直接出图，没有任务 ID，所以刷新就没了——这条路径天生不可恢复。
            return { images: await requestGeminiImages(requestConfig, prompt, [], n, options) };
        } catch (error) {
            throw new Error(readCreateError(error));
        }
    }
    try {
        if (isSyncImageConfig(requestConfig)) return { images: await postSyncImage(requestConfig, prompt, n, requestConfig.size, [], undefined, options) };
        return await postImageTask(requestConfig, selectedModel, prompt, [], n, options);
    } catch (error) {
        throw new Error(readCreateError(error));
    }
}

export async function createEditTask(config: AiConfig, prompt: string, references: ReferenceImage[], mask?: ReferenceImage, options?: RequestOptions): Promise<ImageTaskCreation> {
    const selectedModel = config.model || config.imageModel;
    const requestConfig = resolveModelRequestConfig(config, selectedModel);
    const n = Math.max(1, Math.min(15, Math.floor(Math.abs(Number(config.count)) || 1)));
    const requestPrompt = buildImageReferencePromptText(mask ? `只修改蒙版透明区域，其他区域保持不变。${prompt}` : prompt, references);
    assertOnline();
    if (mask && !supportsMaskEdit(config, selectedModel)) throw new Error(`${requestConfig.model} 不支持局部编辑，请换用其他模型`);
    if (requestConfig.apiFormat === "gemini") {
        if (references.length > GEMINI_MAX_REFERENCES) throw new Error(`Gemini 最多支持 ${GEMINI_MAX_REFERENCES} 张参考图，请减少参考图数量`);
        try {
            // 同上：Gemini 没有任务 ID，刷新不可恢复。
            return { images: await requestGeminiImages(requestConfig, requestPrompt, references, n, options) };
        } catch (error) {
            throw new Error(readCreateError(error));
        }
    }
    if (isMidjourneyImageModel(requestConfig) && references.length > MIDJOURNEY_MAX_REFERENCES) {
        throw new Error(`${requestConfig.model} 最多支持 ${MIDJOURNEY_MAX_REFERENCES} 张参考图，请减少参考图数量`);
    }
    // gpt-image-2.5 caps an edit at 9 reference images; say so here rather than let it 400 upstream.
    if (isGptImage25Model(requestConfig) && references.length > GPT_IMAGE_25_MAX_REFERENCES) {
        throw new Error(`${requestConfig.model} 最多支持 ${GPT_IMAGE_25_MAX_REFERENCES} 张参考图，请减少参考图数量`);
    }
    if (isGeminiQualityTierModel(requestConfig.model) && references.length > GEMINI_QUALITY_TIER_MAX_REFERENCES) {
        throw new Error(`${requestConfig.model} 最多支持 ${GEMINI_QUALITY_TIER_MAX_REFERENCES} 张参考图，请减少参考图数量`);
    }
    try {
        // 怪兽AI、龙虾：OpenAI 原生的 multipart /edits。蒙版编辑的输出比例跟源图走，面板上的比例不管用。
        if (isSyncImageConfig(requestConfig)) {
            const maskEdit = mask && references[0] ? await prepareMaskEditFiles(await imageToDataUrl(references[0]), mask.dataUrl) : undefined;
            const files = maskEdit ? [maskEdit.image] : await Promise.all(references.map(async (image) => dataUrlToFile({ ...image, dataUrl: await compressReferenceImage(await imageToDataUrl(image)) })));
            const ratio = maskEdit ? await sourceImageRatio(references[0]) : requestConfig.size;
            return { images: await postSyncImage(requestConfig, requestPrompt, n, ratio, files, maskEdit?.mask, options) };
        }
        // Every unified-contract family takes its masked edit as JSON on /images/edits, with the source
        // and the mask as HTTPS URLs — `mask` is a documented JSON field and requires a link too. The
        // source and mask are still paired first: /edits requires them to share both format and dimensions.
        if (usesUnifiedImageJson(requestConfig) && mask && references[0]) {
            const maskPair = await hostedMaskEditPair(references[0], mask);
            // The mask is pixel-aligned to the source, so the output must keep the source's exact
            // ratio and the panel's selection is ignored.
            const maskConfig = { ...requestConfig, size: (await sourceImageRatio(references[0])) || requestConfig.size };
            return await postImageTask(maskConfig, selectedModel, requestPrompt, [maskPair.image], n, options, maskPair.mask);
        }
        // Firefly (gpt-image, the Gemini image models) and Midjourney with reference images →
        // unified JSON with images[]. The multipart form below is left to the channels
        // that are not on the unified contract (OpenAI's own /images/edits).
        if (usesUnifiedImageJson(requestConfig)) {
            return await postImageTask(requestConfig, selectedModel, requestPrompt, await Promise.all(references.map(hostedReferenceUrl)), n, options);
        }
        const quality = resolveImageQualityForRequest(requestConfig, normalizeQuality(config.quality));
        const useAsyncTask = shouldUseAsyncImageTask(requestConfig);
        // Masked (inpaint) edit: the mask is pixel-aligned to the source, so size must follow the source
        // image's real aspect ratio (any ratio, incl. 15:8 / 7:3), ignoring the panel's ratio selection.
        const requestSize = mask ? await maskEditRequestSize(quality, references[0]) : useAsyncTask ? asyncRequestSize(requestConfig, quality) : resolveRequestSize(quality, config.size);
        // Masked edit: source + mask must share format AND dimensions, so build them together as PNG at
        // one size. Otherwise compress each reference independently as before.
        const maskEdit = mask && references[0] ? await prepareMaskEditFiles(await imageToDataUrl(references[0]), mask.dataUrl) : undefined;
        const files = maskEdit ? [maskEdit.image] : await Promise.all(references.map(async (image) => dataUrlToFile({ ...image, dataUrl: await compressReferenceImage(await imageToDataUrl(image)) })));
        const maskFile = maskEdit ? maskEdit.mask : undefined;
        const response = await axios.post<ImageApiResponse>(aiApiUrl(requestConfig, "/images/edits"), buildEditFormData({ requestConfig, requestPrompt, n, quality, requestSize, useAsyncTask, files, maskFile }), {
            headers: aiHeaders(requestConfig),
            signal: options?.signal,
        });
        // 这条 multipart 分支也会产出异步任务（cangyuansuanli 渠道跑非 Firefly / 非 Midjourney 模型），
        // 同样要把句柄交出去，否则那个渠道会悄悄地仍然不可恢复。
        return useAsyncTask ? await taskOrImages(response.data, requestConfig, "edits", selectedModel, options) : { images: parseImagePayload(response.data) };
    } catch (error) {
        throw new Error(readCreateError(error));
    }
}

/**
 * 旧的"一路等到出图"接口，内部就是 创建 + 轮询。画布和生图工作台要自己拿句柄存盘，所以走
 * createGenerationTask / createEditTask + pollImageTask；其余调用方继续用这两个薄壳即可。
 */
async function settleImageTask(config: AiConfig, created: ImageTaskCreation, options?: RequestOptions) {
    if ("images" in created) return created.images;
    const outcome = await pollImageTask(config, created.task, options);
    if (outcome.status === "deadline") throw new Error(imageTaskTimeoutMessage(outcome.detail));
    return outcome.result;
}

export async function requestGeneration(config: AiConfig, prompt: string, options?: RequestOptions) {
    return settleImageTask(config, await createGenerationTask(config, prompt, options), options);
}

export async function requestEdit(config: AiConfig, prompt: string, references: ReferenceImage[], mask?: ReferenceImage, options?: RequestOptions) {
    const images = await settleImageTask(config, await createEditTask(config, prompt, references, mask, options), options);
    if (!mask) return images;
    // 出图已经扣费，圈外换不回去也不能把图丢了：留下模型直接出的那张，由页面提示。
    return Promise.all(images.map((image) => restoreOutsideMask(references[0], image, mask).catch(() => ({ ...image, outsideChanged: true }))));
}

export async function requestImageQuestion(config: AiConfig, messages: AiTextMessage[], onDelta: (text: string) => void, options?: RequestOptions) {
    const requestConfig = resolveModelRequestConfig(config, config.model || config.textModel);
    try {
        if (requestConfig.apiFormat === "gemini") {
            const answer = (await requestGeminiStreamingResponse(requestConfig, toGeminiBody(requestConfig, messages), onDelta, options)).content || "没有返回内容";
            if (answer === "没有返回内容") onDelta(answer);
            return answer;
        }
        const answer =
            (
                await requestStreamingResponse(
                    requestConfig,
                    {
                        model: requestConfig.model,
                        input: toResponseInput(withSystemMessage(requestConfig, messages)),
                    },
                    onDelta,
                    options,
                )
            ).content || "没有返回内容";
        if (answer === "没有返回内容") onDelta(answer);
        return answer;
    } catch (error) {
        throw new Error(readAxiosError(error, "请求失败"));
    }
}

export async function requestToolResponse(config: AiConfig, messages: ResponseInputMessage[], tools: ResponseFunctionTool[], toolChoice: ToolChoice = "auto", onDelta?: (text: string) => void, options?: RequestOptions): Promise<ToolResponseResult> {
    const requestConfig = resolveModelRequestConfig(config, config.model || config.textModel);
    try {
        if (requestConfig.apiFormat === "gemini") {
            return await requestGeminiStreamingResponse(requestConfig, toGeminiBody(requestConfig, messages, toGeminiToolOptions(tools, toolChoice)), onDelta, options);
        }
        return await requestStreamingResponse(
            requestConfig,
            {
                model: requestConfig.model,
                input: toResponseInput(withSystemMessage(requestConfig, messages)),
                tools: tools.map(toResponseTool),
                tool_choice: toolChoice,
                parallel_tool_calls: false,
            },
            onDelta,
            options,
        );
    } catch (error) {
        throw new Error(readAxiosError(error, "请求失败"));
    }
}

export async function fetchImageModels(config: Pick<AiConfig, "baseUrl" | "apiKey" | "apiFormat">) {
    try {
        if (config.apiFormat === "gemini") {
            const response = await axios.get<GeminiPayload>(geminiApiUrl({ ...defaultGeminiConfig, ...config }), { headers: geminiHeaders({ ...defaultGeminiConfig, ...config }) });
            validateGeminiPayload(response.data);
            return (response.data.models || [])
                .map((model) => model.name?.replace(/^models\//, ""))
                .filter((id): id is string => Boolean(id))
                .sort((a, b) => a.localeCompare(b));
        }
        const response = await axios.get<{ data?: Array<{ id?: string }>; error?: { message?: string } }>(buildApiUrl(config.baseUrl, "/models"), {
            headers: {
                Authorization: `Bearer ${config.apiKey}`,
            },
        });
        return (response.data.data || [])
            .map((model) => model.id)
            .filter((id): id is string => Boolean(id))
            .sort((a, b) => a.localeCompare(b));
    } catch (error) {
        throw new Error(readAxiosError(error, "读取模型失败"));
    }
}

export async function fetchChannelModels(channel: ModelChannel) {
    return fetchImageModels({ baseUrl: channel.baseUrl, apiKey: channel.apiKey, apiFormat: channel.apiFormat });
}

const defaultGeminiConfig: Pick<AiConfig, "baseUrl" | "apiKey" | "apiFormat" | "model" | "systemPrompt"> = {
    baseUrl: "https://generativelanguage.googleapis.com",
    apiKey: "",
    apiFormat: "gemini",
    model: "",
    systemPrompt: "",
};
