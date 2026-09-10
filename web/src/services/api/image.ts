import axios from "axios";

import { buildApiUrl, resolveModelRequestConfig, type AiConfig, type ModelChannel } from "@/stores/use-config-store";
import { nanoid } from "nanoid";
import { compressReferenceImage, dataUrlToFile, readImageMeta } from "@/lib/image-utils";
import { buildImageReferencePromptText } from "@/lib/image-reference-prompt";
import { imageToDataUrl } from "@/services/image-storage";
import { toHostedImageUrl } from "@/services/image-host";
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
type ImageTaskKind = "generations" | "edits";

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
    // Firefly and Midjourney both build their own quality field; the generic low/medium/high value
    // would be rejected by Midjourney (standard|raw) and ignored by Firefly.
    if (isFireflyImageModel(config) || isMidjourneyImageModel(config)) return undefined;
    return quality;
}

function asyncRequestSize(config: AiConfig, quality: string | undefined, hasMask = false) {
    if (isMidjourneyImageModel(config)) {
        return midjourneyRequestSize(config.size);
    }
    // Tier-less gpt-image-2.5: one of the ten ratios its model page lists, and none at all for a
    // masked edit — the mask is pixel-aligned to the source, so the source defines the canvas and
    // snapping its real ratio onto the list would recompose the picture. (The tiered SKUs take the
    // gpt-image-2 path below, which converts the ratio to pixels inside the tier budget.)
    if (isTierlessGptImage25Model(config)) {
        return hasMask ? undefined : snapRequestRatio(config.size, GPT_IMAGE_25_RATIO_OPTIONS);
    }
    if (isFireflyImageModel(config)) {
        return normalizeModelRatioSize(config.size);
    }
    return resolveRequestSize(quality, config.size);
}

function isGptImage24kModel(config: AiConfig) {
    return imageResolutionTier(config) === "4K";
}

/**
 * The full gpt-image-2 contract: quality / background / output_format, an explicit pixel `size`
 * within the tier's budget, and response_format=url (its 2K tier crashes without it). Other Firefly
 * families (nano-banana-*) don't support response_format.
 *
 * The TIERED gpt-image-2.5 SKUs (`-flare-1k/-2k/-4k`, `-sunburst-1k/-2k/-4k`) are identical to it
 * apart from the name, so they belong here too — the split is the tier suffix, never flare vs
 * sunburst. Only the tier-less gpt-image-2.5 stands apart, with its own lean contract, and the plain
 * "gpt-image-2" substring would otherwise swallow it.
 */
function isGptImage2Model(config: AiConfig) {
    const model = (config.model || config.imageModel || "").toLowerCase();
    return model.includes("gpt-image-2") && !isTierlessGptImage25Model(config);
}

/** Any gpt-image-2.5 SKU (`-flare` / `-sunburst`, identical apart from the name), tiered or not. */
function isGptImage25Model(config: AiConfig) {
    return (config.model || config.imageModel || "").toLowerCase().includes("gpt-image-2.5");
}

/**
 * The tier-less gpt-image-2.5. The leanest field set in the family: model / prompt / n / size /
 * response_format / async, plus `images[]` and `mask` on an edit. `size` carries an aspect ratio
 * from its own list and must never be converted to pixels; there is no quality, background or
 * output_format knob at all. Its tiered siblings have all of those — they are plain gpt-image-2.
 */
function isTierlessGptImage25Model(config: AiConfig) {
    return isGptImage25Model(config) && !imageResolutionTier(config);
}

// gpt-image-2.5's ratios: the shared presets plus 21:9. "auto" is expressed by sending no size.
const GPT_IMAGE_25_RATIO_OPTIONS = [...IMAGE_RATIO_OPTIONS, { value: "21:9", width: 21, height: 9 }];
const GPT_IMAGE_25_MAX_REFERENCES = 9;

// The Adobe Firefly async families on this relay (gpt-image-2*, nano-banana-*), gpt-image-2.5
// included, share the same call convention: async task, tier read off the model name, result fetched
// via the /content endpoint.
function isFireflyImageModel(config: AiConfig) {
    const model = (config.model || config.imageModel || "").toLowerCase();
    return model.includes("gpt-image-2") || model.includes("nano-banana");
}

/**
 * Midjourney (`midjourney-1k` / `midjourney-2k`; the older `midjourney-8.2-*` names still match).
 * Async like the Firefly families, but a different parameter contract on every axis:
 *  - `size` is an aspect ratio from its own whitelist and must never be pixels; the tier is carried
 *    by the model name (no resolution / aspect_ratio field).
 *  - `quality` is FORBIDDEN. The knob is `speed`: relax (default, cheaper) | fast.
 *  - `n` is pinned to 1, yet one submission always renders 4 images returned as 4 `data[].url`.
 *  - `reference` says what the images in `images[]` are for, and it — not the payload — picks the
 *    endpoint: only "editor" goes to /images/edits, every other role stays on /images/generations.
 *  - Official flags may be written into the prompt (--ar, --fast, --relax, --v, --niji, --raw …);
 *    where they overlap our fields the two must agree, so we let the prompt win.
 */
function isMidjourneyImageModel(config: AiConfig) {
    return (config.model || config.imageModel || "").toLowerCase().includes("midjourney");
}

// Midjourney's supported ratios, portrait through landscape. 21:9 / 9:21 are NOT among them.
const MIDJOURNEY_RATIO_OPTIONS = [
    { value: "1:2", width: 1, height: 2 },
    { value: "6:11", width: 6, height: 11 },
    { value: "9:16", width: 9, height: 16 },
    { value: "2:3", width: 2, height: 3 },
    { value: "3:4", width: 3, height: 4 },
    { value: "4:5", width: 4, height: 5 },
    { value: "5:6", width: 5, height: 6 },
    { value: "1:1", width: 1, height: 1 },
    { value: "6:5", width: 6, height: 5 },
    { value: "5:4", width: 5, height: 4 },
    { value: "4:3", width: 4, height: 3 },
    { value: "3:2", width: 3, height: 2 },
    { value: "16:9", width: 16, height: 9 },
    { value: "11:6", width: 11, height: 6 },
    { value: "2:1", width: 2, height: 1 },
];

/**
 * What the images in `images[]` are for. "image" (the default) treats them as raw material, "style"
 * borrows only the palette and brushwork, "edit" keeps the objects and restyles them, "moodboard"
 * builds a style board. "editor" is the odd one out: it means "retouch this finished picture", takes
 * exactly one source, accepts a mask, and is the ONLY role that goes to /images/edits.
 */
type MidjourneyReference = "image" | "style" | "edit" | "moodboard" | "editor";
const MIDJOURNEY_REFERENCE_ROLES: MidjourneyReference[] = ["image", "style", "edit", "moodboard"];

function midjourneyReference(config: AiConfig, hasMask: boolean): MidjourneyReference {
    if (hasMask) return "editor";
    const role = (config.imageReference || "").trim().toLowerCase() as MidjourneyReference;
    return MIDJOURNEY_REFERENCE_ROLES.includes(role) ? role : "image";
}

// Per-role reference caps: a retouch has a single canvas, and "edit" tops out at four objects.
// The remaining roles have no published cap (0 means "no limit").
function midjourneyMaxReferenceImages(reference: MidjourneyReference) {
    if (reference === "editor") return 1;
    if (reference === "edit") return 4;
    return 0;
}

type MidjourneyRequest = {
    /** Picks the endpoint. Only "editor" is an edit; every other role stays on /generations. */
    role: MidjourneyReference;
    /** The wire field, omitted for text-to-image where the role has nothing to describe. */
    reference?: MidjourneyReference;
    size?: string;
    speed?: string;
    mask?: string;
};

/**
 * Assembles Midjourney's per-request fields. `prompt` is the exact string that will be sent, so an
 * official flag anywhere in it — including one contributed by the system prompt — suppresses the
 * field it would clash with.
 *
 * A masked edit sends no `size`: the source image defines the canvas, and snapping its real ratio
 * (15:8 and the like) onto the whitelist would recompose the picture. Widening the frame is a
 * separate gesture upstream (`size` or `--ar` without a mask), not something the mask flow does.
 */
function buildMidjourneyRequest(config: AiConfig, prompt: string, hasImages: boolean, mask?: string): MidjourneyRequest {
    const role = midjourneyReference(config, Boolean(mask));
    const size = role === "editor" || promptSetsAspectRatio(prompt) ? undefined : midjourneyRequestSize(config.size);
    return {
        role,
        ...(hasImages ? { reference: role } : {}),
        ...(size ? { size } : {}),
        ...(promptSetsSpeed(prompt) ? {} : { speed: midjourneySpeed(config) }),
        ...(mask ? { mask } : {}),
    };
}

/**
 * Midjourney renders exactly this many images per submission and `n` cannot be lowered, so the
 * surfaces that ask for N images fill their slots in groups of 4 from a single request instead of
 * paying for a whole 4-image submission per slot.
 */
export const MIDJOURNEY_IMAGES_PER_REQUEST = 4;

/** Model-name test for the surfaces that only hold the (possibly channel-prefixed) model string. */
export function isMidjourneyModel(model: string) {
    return (model || "").toLowerCase().includes("midjourney");
}

/**
 * Whether the model accepts a `background` parameter at all — only gpt-image-2 does (see
 * gptImageBackground). The result surfaces record the requested background to flag "transparent was
 * asked for but no alpha channel came back"; without this test a stale "transparent" left in the
 * config would put that warning on every Midjourney / nano-banana image, whose requests never carry
 * the parameter in the first place.
 */
export function supportsImageBackground(model: string) {
    const value = (model || "").toLowerCase();
    // The tier-less gpt-image-2.5 is the one SKU in the family without a background parameter; its
    // -1k/-2k/-4k siblings carry the full gpt-image-2 field set.
    return value.includes("gpt-image-2") && (!value.includes("gpt-image-2.5") || /(1k|2k|4k)/.test(value));
}

/**
 * How many result slots the configured count asks for. For Midjourney the count is a number of
 * SUBMISSIONS, not of images — one submission always renders 4 — so it opens four slots each. Every
 * other model counts images directly, one per request.
 */
export function imageResultSlotCount(count: number, model: string) {
    return isMidjourneyModel(model) ? count * MIDJOURNEY_IMAGES_PER_REQUEST : count;
}

/** Slot indexes grouped into the batches a single request can fill (one slot per batch by default). */
export function imageRequestBatches(count: number, model: string) {
    const size = isMidjourneyModel(model) ? MIDJOURNEY_IMAGES_PER_REQUEST : 1;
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

/** Midjourney `size`: a whitelisted ratio, never pixels; its own default is 9:16. */
function midjourneyRequestSize(size: string) {
    return snapRequestRatio(size, MIDJOURNEY_RATIO_OPTIONS);
}

/**
 * Midjourney's `speed`: relax (default, cheaper) or fast. This is NOT a quality setting — the model
 * page says so outright, and `quality` is a forbidden field here. It shares `config.quality` for
 * storage because that slot already carried Midjourney's old standard|raw gear; any value that is
 * not "fast" (including those stale gears) means relax.
 */
function midjourneySpeed(config: AiConfig) {
    return (config.quality || "").trim().toLowerCase() === "fast" ? "fast" : "relax";
}

/**
 * Official flags written into the prompt win over our fields: the model page requires `size` and
 * `--ar` (and `speed` and `--fast`/`--relax`) to agree whenever both are present, so when the prompt
 * already carries one we simply omit ours rather than risk a mismatch.
 */
function promptSetsAspectRatio(prompt: string) {
    // --aspect is the long form of --ar; missing it would let our `size` contradict the prompt.
    return /(^|\s)--(ar|aspect)(\s|=|$)/i.test(prompt);
}
function promptSetsSpeed(prompt: string) {
    return /(^|\s)--(fast|relax)(\s|$)/i.test(prompt);
}

// Midjourney's tier comes from the model name, and 2K is the only one --hd means anything on.
function isMidjourney2kModel(config: AiConfig) {
    return (config.model || config.imageModel || "").toLowerCase().includes("2k");
}

/**
 * Flags the model rejects outright, removed from the prompt rather than passed through. --turbo is
 * unsupported on both tiers; --hd asks for 2K, so on midjourney-1k the model page calls it a
 * mistake while on midjourney-2k it is legitimate and kept.
 *
 * This is the one place the prompt is rewritten. Unlike --ar and --fast — which have a field of ours
 * to stand down for — these have no counterpart, and leaving one in gets the whole submission
 * rejected. Every other official flag is passed through untouched.
 */
function stripUnsupportedMidjourneyFlags(prompt: string, config: AiConfig) {
    // Literal regexes rather than RegExp-from-template: `\s` inside a template literal collapses to
    // a bare "s", which silently turns the pattern into nonsense that matches almost nothing.
    const pattern = isMidjourney2kModel(config) ? /(^|\s)--turbo(?=\s|$)/gi : /(^|\s)--(hd|turbo)(?=\s|$)/gi;
    const stripped = prompt.replace(pattern, "$1");
    // Tidy the gap the removal leaves behind without touching the blank line the system prompt adds.
    return stripped
        .replace(/[ \t]{2,}/g, " ")
        .replace(/[ \t]+\n/g, "\n")
        .trim();
}

// Both the tiered Firefly SKUs and Midjourney render exactly one submission per call: `n` may not be
// raised (Midjourney returns its 4 images from that single n=1 submission).
function imageRequestCount(config: AiConfig, n: number) {
    return imageResolutionTier(config) || isMidjourneyImageModel(config) ? 1 : n;
}

/**
 * Resolution tier for the Firefly async models (…-1k/-2k/-4k). On the JSON path the tier is implied
 * by the model name and only selects how `size` is expressed; the multipart /edits form still sends
 * it as output_resolution. A family without a tier suffix returns undefined and falls back to the
 * OpenAI-style `size` ratio path.
 */
function imageResolutionTier(config: AiConfig): "1K" | "2K" | "4K" | undefined {
    if (!isFireflyImageModel(config)) return undefined;
    const model = (config.model || config.imageModel || "").toLowerCase();
    if (model.includes("4k")) return "4K";
    if (model.includes("2k")) return "2K";
    if (model.includes("1k")) return "1K";
    return undefined;
}

/**
 * The SKUs whose `size` IS the aspect ratio ("1:1" / "3:2" / "2:3" / "auto"): the tier-less
 * `gpt-image-2` and the tier-less gpt-image-2.5 names. The platform picks the pixels for us — so the
 * ratio must NOT be resolved to explicit dimensions — and there is no `quality` knob at all (the
 * settings panel hides it for these models). Adding a -1k/-2k/-4k suffix moves a model out of here
 * and onto the tier path, which converts the ratio to explicit pixels.
 */
function isRatioSizeImageModel(config: AiConfig) {
    return !imageResolutionTier(config) && (isGptImage25Model(config) || isGptImage2Model(config));
}

// Every gpt-image-2 / 2.5 shape, nano-banana and Midjourney go through the unified JSON
// /images/generations task (it honors reference images via `images[]`, unlike multipart /edits).
function usesUnifiedImageJson(config: AiConfig) {
    return Boolean(imageResolutionTier(config)) || isRatioSizeImageModel(config) || isMidjourneyImageModel(config);
}

// gpt-image-2 detail-rendering quality (independent of resolution), default high. A value from
// another family's gear (Midjourney's relax/fast, an empty slot) falls back to that default.
const GPT_IMAGE_QUALITY_VALUES = ["low", "medium", "high", "xhigh", "max"];
function gptImageQuality(config: AiConfig) {
    const quality = (config.quality || "").trim().toLowerCase();
    return GPT_IMAGE_QUALITY_VALUES.includes(quality) ? quality : "high";
}

/**
 * gpt-image-2 background mode: "transparent" cuts the area outside the subject to alpha=0,
 * "opaque" forces a filled background. "auto" (or any other value) sends nothing and leaves the
 * model's own default in place. Only gpt-image-2 accepts the parameter — nano-banana rejects it.
 */
function gptImageBackground(config: AiConfig) {
    if (!isGptImage2Model(config)) return undefined;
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
    return isGptImage2Model(config);
}

// Per-tier maximum total pixels for gpt-image-2 (each is a perfect square: 1024²/2048²/2880²).
const IMAGE_TIER_MAX_PIXELS: Record<string, number> = { "1K": 1048576, "2K": 4194304, "4K": 8294400 };

function integerGcd(a: number, b: number): number {
    while (b) {
        [a, b] = [b, a % b];
    }
    return a || 1;
}

/**
 * Convert an aspect ratio to an explicit gpt-image-2 `size` for the model's tier: exact ratio first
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
 * the source's exact ratio — the panel's ratio is ignored. gpt-image-2 then fills its tier's pixel
 * budget at that exact ratio; the OpenAI /edits path resolves it to explicit pixels for the quality.
 */
async function maskEditRequestSize(config: AiConfig, quality: string | undefined, source: ReferenceImage | undefined): Promise<string | undefined> {
    const ratio = await sourceImageRatio(source);
    if (!ratio) return undefined;
    // Tier families (gpt-image-2 / nano-banana): buildEditFormData fits the ratio to the tier budget.
    // Tier-less gpt-image-2 takes the ratio verbatim and resolves the pixels upstream.
    if (imageResolutionTier(config) || isRatioSizeImageModel(config)) return ratio;
    // OpenAI-style /edits: resolve to explicit pixels; degrade gracefully for >3:1 or invalid ratios.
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

function shouldFetchTaskContentImage(config: AiConfig) {
    // All Firefly families expose the finished image over the HTTPS /content endpoint. Their
    // data[].url can point to a host the browser (mixed content) / CF proxy (403) can't reach,
    // so we always download via /content.
    //
    // Midjourney is deliberately excluded: /content serves a single file, but one submission returns
    // four images, so its data[].url list (already re-hosted by the platform) is the only complete
    // result — collapsing it to /content would silently drop three of the four.
    return isFireflyImageModel(config);
}

// Midjourney's and gpt-image-2.5's model pages both ask for a 5-10s polling interval; the other
// families are fine at 2s.
function imageTaskPollIntervalMs(config: AiConfig) {
    return isMidjourneyImageModel(config) || isGptImage25Model(config) ? 5000 : 2000;
}

function imageTaskMaxAttempts(config: AiConfig) {
    // 4K and the tier-less SKU render at the model's own (unbounded) resolution, so give them the
    // long budget; the 1K/2K tiers and nano-banana finish well inside 4 minutes.
    // Midjourney queues behind the shared pool and regularly takes several minutes, so it gets the
    // same 12-minute wall clock — just spread over fewer attempts at its slower interval. gpt-image-2.5
    // polls at that same 5s interval, so 144 attempts is the same 12 minutes for it too.
    if (isMidjourneyImageModel(config) || isGptImage25Model(config)) return 144;
    return isGptImage24kModel(config) || isRatioSizeImageModel(config) ? 360 : 120;
}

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

async function parseImageOrPollTask(payload: ImageApiResponse, config: AiConfig, kind: ImageTaskKind, options?: RequestOptions) {
    if (typeof payload.code === "number" && payload.code !== 0) throw new Error(payload.msg || "璇锋眰澶辫触");
    const images = imageItemsFromPayload(payload);
    if (images.length) {
        const contentImage = shouldFetchTaskContentImage(config) && payload.id ? await fetchTaskContentImage(config, payload.id, options) : null;
        return contentImage ? [contentImage] : images;
    }
    if (!payload.id) throw new Error(payload.error?.message || payload.msg || "鎺ュ彛娌℃湁杩斿洖鍥剧墖");
    return pollImageTask(config, kind, payload.id, options);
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

async function pollImageTask(config: AiConfig, kind: ImageTaskKind, taskId: string, options?: RequestOptions) {
    const url = aiApiUrl(config, `/images/${kind}/${taskId}`);
    const maxAttempts = imageTaskMaxAttempts(config);
    const pollIntervalMs = imageTaskPollIntervalMs(config);
    let lastStatus = "";
    let lastProgress = "";
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        if (options?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
        const response = await axios.get<ImageApiResponse>(url, {
            headers: { ...aiHeaders(config), "Cache-Control": "no-cache", Pragma: "no-cache" },
            params: { _t: Date.now() },
            signal: options?.signal,
        });
        if (typeof response.data.code === "number" && response.data.code !== 0) throw new Error(response.data.msg || "任务查询失败");
        const images = imageItemsFromPayload(response.data);
        if (images.length) {
            const contentImage = shouldFetchTaskContentImage(config) ? await fetchTaskContentImage(config, taskId, options) : null;
            return contentImage ? [contentImage] : images;
        }
        const status = (response.data.status || "").toLowerCase();
        lastStatus = response.data.status || lastStatus;
        lastProgress = response.data.progress || lastProgress;
        const upstreamMessage = imagePayloadMessage(response.data);
        if (IMAGE_TASK_FAILED_STATUSES.includes(status) || upstreamMessage) {
            throw new Error(response.data.error?.message || response.data.msg || upstreamMessage || `图片生成失败${status ? `（${response.data.status}）` : ""}`);
        }
        if (IMAGE_TASK_SUCCESS_STATUSES.includes(status)) {
            const contentImage = shouldFetchTaskContentImage(config) ? await fetchTaskContentImage(config, taskId, options) : null;
            if (contentImage) return [contentImage];
            if (isGptImage24kModel(config) || isMidjourneyImageModel(config)) throw new Error("图片任务已完成，但接口没有返回图片 URL");
        }
        await wait(pollIntervalMs, options?.signal);
    }
    // Name the last state the task reported. Without it a timeout is indistinguishable between "the
    // queue really is that slow" and "we never recognised the state the task ended in".
    const lastState = [lastStatus && `状态 ${lastStatus}`, lastProgress && `进度 ${lastProgress}`].filter(Boolean).join("，");
    throw new Error(`图片生成超时，请稍后重试${lastState ? `（最后${lastState}）` : "（接口始终没有返回任务状态）"}`);
}

async function fetchTaskContentImage(config: AiConfig, taskId: string, options?: RequestOptions) {
    try {
        const response = await axios.get<Blob>(aiApiUrl(config, `/images/${taskId}/content`), { headers: aiHeaders(config), responseType: "blob", signal: options?.signal });
        return { id: nanoid(), dataUrl: await blobToDataUrl(response.data) };
    } catch {
        return null;
    }
}

function wait(ms: number, signal?: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
        if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
        const timer = window.setTimeout(resolve, ms);
        signal?.addEventListener(
            "abort",
            () => {
                window.clearTimeout(timer);
                reject(new DOMException("Aborted", "AbortError"));
            },
            { once: true },
        );
    });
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
    const tier = imageResolutionTier(requestConfig);
    const formData = new FormData();
    formData.set("model", requestConfig.model);
    formData.set("prompt", withSystemPrompt(requestConfig, requestPrompt));
    formData.set("n", String(imageRequestCount(requestConfig, n)));
    if (useAsyncTask) {
        formData.set("async", "true");
        formData.set("stream", "false");
        // Match the JSON path: gpt-image-2 and Midjourney both want response_format=url.
        if (isGptImage2Model(requestConfig) || isMidjourneyImageModel(requestConfig)) formData.set("response_format", "url");
    } else {
        formData.set("response_format", "b64_json");
    }
    if (tier) {
        if (isGptImage2Model(requestConfig)) {
            // Pass the ratio through as `size` and let the platform fit it to the model's SKU budget
            // (verified on 4K: size=1:1 -> 2880x2880, size=16:9 -> 3840x2160).
            //
            // Do NOT resolve it to explicit pixels here: /edits classifies an explicit size by its
            // LONGEST EDGE, so 1K's own in-budget size for 9:16 — 720x1280, 921,600px, well under the
            // 1024² budget — reads as 2K and is rejected with "is a fixed 1K SKU, but size requests
            // 2K". Only 4K survived, because its long edge lands inside 4K's own class. /generations
            // accepts those same pixels, so the mismatch is specific to the explicit form on /edits.
            if (requestSize) formData.set("size", requestSize);
            formData.set("quality", gptImageQuality(requestConfig));
        } else {
            // nano-banana: the /edits endpoint honors `size` as an OpenAI-style ratio + resolution tier.
            if (requestSize) formData.set("size", requestSize);
            formData.set("output_resolution", tier);
        }
    } else if (isRatioSizeImageModel(requestConfig)) {
        // Tier-less gpt-image-2: `size` IS the ratio (no pixel math) — the platform sizes its own SKU.
        // No `quality` — this SKU doesn't take one.
        if (requestSize) formData.set("size", requestSize);
    } else {
        if (!isFireflyImageModel(requestConfig)) formData.set("output_format", IMAGE_OUTPUT_FORMAT);
        if (quality) formData.set("quality", quality);
        if (requestSize) formData.set("size", requestSize);
    }
    const background = gptImageBackground(requestConfig);
    if (background) formData.set("background", background);
    if (usesExplicitOutputFormat(requestConfig)) formData.set("output_format", IMAGE_OUTPUT_FORMAT);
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
        parts.push(toGeminiImagePart(await imageToDataUrl(image)));
    }
    const response = await axios.post<GeminiPayload>(
        geminiApiUrl(config, "generateContent"),
        {
            ...toGeminiBody(config, [{ role: "user", content: prompt }], { generationConfig: { responseModalities: ["TEXT", "IMAGE"] } }),
            contents: [{ role: "user", parts }],
        },
        { headers: geminiHeaders(config), signal: options?.signal },
    );
    return parseGeminiImagePayload(response.data);
}

function parseGeminiImagePayload(payload: GeminiPayload) {
    validateGeminiPayload(payload);
    const images =
        payload.candidates
            ?.flatMap((candidate) => candidate.content?.parts || [])
            .map((part) => {
                const inlineData = part.inlineData || (part.inline_data ? { mimeType: part.inline_data.mimeType || part.inline_data.mime_type, data: part.inline_data.data } : undefined);
                if (inlineData?.data) return `data:${inlineData.mimeType || "image/png"};base64,${inlineData.data}`;
                return part.fileData?.fileUri || null;
            })
            .filter((value): value is string => Boolean(value))
            .map((dataUrl) => ({ id: nanoid(), dataUrl })) || [];
    if (!images.length) throw new Error("Gemini 接口没有返回图片");
    return images;
}

/** The size/quality fields each model family accepts, per its own model page. */
function imageGenerationModelFields(requestConfig: AiConfig, requestSize: string | undefined, quality: string | undefined, midjourney?: MidjourneyRequest) {
    // Midjourney: the whitelisted ratio goes in `size` verbatim and the tier lives in the model name,
    // so no pixel math and no resolution field. `quality` is forbidden — `speed` is the knob — and a
    // flag already written into the prompt takes precedence over both of ours.
    if (midjourney) {
        return {
            ...(midjourney.size ? { size: midjourney.size } : {}),
            ...(midjourney.speed ? { speed: midjourney.speed } : {}),
            ...(midjourney.reference ? { reference: midjourney.reference } : {}),
        };
    }
    const tier = imageResolutionTier(requestConfig);
    if (tier) {
        return isGptImage2Model(requestConfig)
            ? // gpt-image-2 -1k/-2k/-4k: convert the ratio to an explicit `size` within the tier's
              // pixel budget, plus the quality knob. (aspect_ratio is unreliable upstream.)
              { ...(gptImageTierSize(requestSize, tier) ? { size: gptImageTierSize(requestSize, tier) } : {}), quality: gptImageQuality(requestConfig) }
            : // nano-banana: a whitelisted ratio in `size`, with the tier read off the model name.
              // aspect_ratio / image_size / output_resolution are named in the unified contract as
              // fields that are NOT part of it, so none of them may be sent.
              { ...(requestSize ? { size: requestSize } : {}) };
    }
    // Tier-less gpt-image-2 and gpt-image-2.5: `size` IS the ratio — no tier budget, no pixel math,
    // no quality. For gpt-image-2.5 that is the whole optional field set.
    if (isRatioSizeImageModel(requestConfig)) return { ...(requestSize ? { size: requestSize } : {}) };
    return { ...(quality ? { quality } : {}), ...(requestSize ? { size: requestSize } : {}), ...(!isFireflyImageModel(requestConfig) ? { output_format: IMAGE_OUTPUT_FORMAT } : {}) };
}

/**
 * Unified JSON image task. The endpoint follows the payload, per the relay's unified contract: a
 * request carrying reference images is an edit and goes to /images/edits, everything else is a plain
 * generation on /images/generations. The async task is then polled on whichever endpoint created it.
 *
 * `imageUrls` and `mask` carry the contract's documented HTTPS URL form: the browser's images are
 * uploaded to R2 first (see hostedReferenceUrl) because gpt-image-2.5 no longer accepts data URIs.
 * Where no upload endpoint is configured they fall back to data URIs, which the relay still tolerates.
 */
async function postImageTask(requestConfig: AiConfig, prompt: string, imageUrls: string[], n: number, options?: RequestOptions, midjourney?: MidjourneyRequest, mask?: string) {
    // The endpoint follows the payload — except for Midjourney, where it follows the reference role:
    // only "editor" is an edit, every other role stays on /generations even when it carries images[].
    const kind: ImageTaskKind = midjourney ? (midjourney.role === "editor" ? "edits" : "generations") : imageUrls.length ? "edits" : "generations";
    const quality = resolveImageQualityForRequest(requestConfig, normalizeQuality(requestConfig.quality));
    const useAsyncTask = shouldUseAsyncImageTask(requestConfig);
    const requestSize = useAsyncTask ? asyncRequestSize(requestConfig, quality, Boolean(mask)) : resolveRequestSize(quality, requestConfig.size);
    const useFireflyFields = isFireflyImageModel(requestConfig);
    // response_format=url is the contract's recommendation and every one of these model pages lists
    // it: gpt-image-2's 2K tier crashes on the b64_json default, Midjourney's four results are
    // re-hosted URLs anyway, and nano-banana's page recommends it too.
    const useUrlResponseFormat = isFireflyImageModel(requestConfig) || isMidjourneyImageModel(requestConfig);
    const useOpenAiAsyncExtras = !useFireflyFields && !isMidjourneyImageModel(requestConfig);
    const fullPrompt = withSystemPrompt(requestConfig, prompt);
    const response = await axios.post<ImageApiResponse>(
        aiApiUrl(requestConfig, `/images/${kind}`),
        {
            model: requestConfig.model,
            prompt: midjourney ? stripUnsupportedMidjourneyFlags(fullPrompt, requestConfig) : fullPrompt,
            n: imageRequestCount(requestConfig, n),
            ...(imageUrls.length ? { images: imageUrls } : {}),
            ...(mask ? { mask } : {}),
            ...imageGenerationModelFields(requestConfig, requestSize, quality, midjourney),
            // background / output_format are "仅模型页列出时可用", and only gpt-image-2 lists them.
            // `stream` does not appear in the contract's field table at all, so it is no longer sent.
            ...(gptImageBackground(requestConfig) ? { background: gptImageBackground(requestConfig) } : {}),
            ...(usesExplicitOutputFormat(requestConfig) ? { output_format: IMAGE_OUTPUT_FORMAT } : {}),
            ...(useAsyncTask ? { async: true, ...(useUrlResponseFormat ? { response_format: "url" } : {}), ...(useOpenAiAsyncExtras ? { output_compression: 100 } : {}) } : { response_format: "b64_json" }),
        },
        { headers: aiHeaders(requestConfig, "application/json"), signal: options?.signal },
    );
    return useAsyncTask ? parseImageOrPollTask(response.data, requestConfig, kind, options) : parseImagePayload(response.data);
}

export async function requestGeneration(config: AiConfig, prompt: string, options?: RequestOptions) {
    const requestConfig = resolveModelRequestConfig(config, config.model || config.imageModel);
    const n = Math.max(1, Math.min(15, Math.floor(Math.abs(Number(config.count)) || 1)));
    if (requestConfig.apiFormat === "gemini") {
        try {
            return await requestGeminiImages(requestConfig, prompt, [], n, options);
        } catch (error) {
            throw new Error(readAxiosError(error, "请求失败"));
        }
    }
    try {
        const midjourney = isMidjourneyImageModel(requestConfig) ? buildMidjourneyRequest(requestConfig, withSystemPrompt(requestConfig, prompt), false) : undefined;
        return await postImageTask(requestConfig, prompt, [], n, options, midjourney);
    } catch (error) {
        throw new Error(readAxiosError(error, "请求失败"));
    }
}

export async function requestEdit(config: AiConfig, prompt: string, references: ReferenceImage[], mask?: ReferenceImage, options?: RequestOptions) {
    const requestConfig = resolveModelRequestConfig(config, config.model || config.imageModel);
    const n = Math.max(1, Math.min(15, Math.floor(Math.abs(Number(config.count)) || 1)));
    const requestPrompt = buildImageReferencePromptText(prompt, references);
    if (requestConfig.apiFormat === "gemini") {
        if (mask) throw new Error("Gemini 调用格式暂不支持蒙版编辑");
        try {
            return await requestGeminiImages(requestConfig, requestPrompt, references, n, options);
        } catch (error) {
            throw new Error(readAxiosError(error, "请求失败"));
        }
    }
    if (isMidjourneyImageModel(requestConfig)) {
        const role = midjourneyReference(requestConfig, Boolean(mask));
        const maxReferences = midjourneyMaxReferenceImages(role);
        if (maxReferences && references.length > maxReferences) {
            throw new Error(`Midjourney ${role === "editor" ? "局部编辑只能使用 1 张源图" : `的「改已有物体」最多支持 ${maxReferences} 张参考图`}，请减少参考图数量`);
        }
    }
    // gpt-image-2.5 caps an edit at 9 reference images; say so here rather than let it 400 upstream.
    if (isGptImage25Model(requestConfig) && references.length > GPT_IMAGE_25_MAX_REFERENCES) {
        throw new Error(`gpt-image-2.5 最多支持 ${GPT_IMAGE_25_MAX_REFERENCES} 张参考图，请减少参考图数量`);
    }
    try {
        // Midjourney routes by reference role rather than by payload, and its masked edit is JSON on
        // /images/edits — not the multipart form the other families use — so it branches out here.
        if (isMidjourneyImageModel(requestConfig)) {
            const source = references[0];
            const maskPair = mask && source ? await hostedMaskEditPair(source, mask) : undefined;
            const imageUrls = maskPair ? [maskPair.image] : await Promise.all(references.map(hostedReferenceUrl));
            const midjourney = buildMidjourneyRequest(requestConfig, withSystemPrompt(requestConfig, requestPrompt), imageUrls.length > 0, maskPair?.mask);
            return await postImageTask(requestConfig, requestPrompt, imageUrls, n, options, midjourney, midjourney.mask);
        }
        // Every unified-contract family takes its masked edit as JSON on /images/edits, with the source
        // and the mask as HTTPS URLs — `mask` is a documented JSON field and now requires a link too,
        // so the tiered SKUs no longer need the multipart form. The source and mask are still paired
        // first: /edits requires them to share both format and dimensions.
        if (usesUnifiedImageJson(requestConfig) && mask && references[0]) {
            const maskPair = await hostedMaskEditPair(references[0], mask);
            // The mask is pixel-aligned to the source, so the output must keep the source's exact
            // ratio and the panel's selection is ignored. (The tier-less gpt-image-2.5 sends no size
            // at all for a masked edit — asyncRequestSize drops it regardless of what is set here.)
            const maskConfig = { ...requestConfig, size: (await sourceImageRatio(references[0])) || requestConfig.size };
            return await postImageTask(maskConfig, requestPrompt, [maskPair.image], n, options, undefined, maskPair.mask);
        }
        // Firefly (gpt-image-2 tier-less and 1K/2K/4K, nano-banana) reference edits without a mask →
        // unified JSON /images/edits with images[]. The multipart form below is left to the channels
        // that are not on the unified contract (OpenAI's own /images/edits).
        if (usesUnifiedImageJson(requestConfig)) {
            return await postImageTask(requestConfig, requestPrompt, await Promise.all(references.map(hostedReferenceUrl)), n, options);
        }
        const quality = resolveImageQualityForRequest(requestConfig, normalizeQuality(config.quality));
        const useAsyncTask = shouldUseAsyncImageTask(requestConfig);
        // Masked (inpaint) edit: the mask is pixel-aligned to the source, so size must follow the source
        // image's real aspect ratio (any ratio, incl. 15:8 / 7:3), ignoring the panel's ratio selection.
        const requestSize = mask ? await maskEditRequestSize(requestConfig, quality, references[0]) : useAsyncTask ? asyncRequestSize(requestConfig, quality) : resolveRequestSize(quality, config.size);
        // Masked edit: source + mask must share format AND dimensions, so build them together as PNG at
        // one size. Otherwise compress each reference independently as before.
        const maskEdit = mask && references[0] ? await prepareMaskEditFiles(await imageToDataUrl(references[0]), mask.dataUrl) : undefined;
        const files = maskEdit ? [maskEdit.image] : await Promise.all(references.map(async (image) => dataUrlToFile({ ...image, dataUrl: await compressReferenceImage(await imageToDataUrl(image)) })));
        const maskFile = maskEdit ? maskEdit.mask : undefined;
        const response = await axios.post<ImageApiResponse>(aiApiUrl(requestConfig, "/images/edits"), buildEditFormData({ requestConfig, requestPrompt, n, quality, requestSize, useAsyncTask, files, maskFile }), {
            headers: aiHeaders(requestConfig),
            signal: options?.signal,
        });
        const images = useAsyncTask ? await parseImageOrPollTask(response.data, requestConfig, "edits", options) : parseImagePayload(response.data);
        return images;
    } catch (error) {
        throw new Error(readAxiosError(error, "请求失败"));
    }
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
