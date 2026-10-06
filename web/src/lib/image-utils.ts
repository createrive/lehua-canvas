import type { ReferenceImage } from "@/types/image";

export function formatBytes(bytes: number) {
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return "";
    }
    const units = ["B", "KB", "MB", "GB"];
    let value = bytes;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < units.length - 1) {
        value /= 1024;
        unitIndex += 1;
    }
    return `${value >= 10 || unitIndex === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
}

export function formatDuration(ms: number) {
    const value = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(value / 60);
    const seconds = value % 60;
    return minutes ? `${minutes}分${String(seconds).padStart(2, "0")}秒` : `${seconds}秒`;
}

export function getDataUrlByteSize(dataUrl: string) {
    const base64 = dataUrl.split(",", 2)[1];
    if (!base64) {
        return 0;
    }
    const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
    return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function readFileAsDataUrl(file: File) {
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("读取图片失败"));
        reader.readAsDataURL(file);
    });
}

export function readImageMeta(dataUrl: string) {
    return new Promise<{ width: number; height: number; mimeType: string }>((resolve) => {
        const image = new Image();
        const done = () => resolve({ width: image.naturalWidth || 1024, height: image.naturalHeight || 1024, mimeType: dataUrl.match(/^data:([^;]+)/)?.[1] || "image/png" });
        image.onload = done;
        image.onerror = done;
        setTimeout(done, 3000);
        image.src = dataUrl;
    });
}

/** 等比缩到长边不超过 size，输出 WebP（保留透明通道）；不支持 WebP 编码的浏览器会自动退回 PNG。 */
export async function resizeImage(blob: Blob, size: number) {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("缩略图生成失败");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => (result ? resolve(result) : reject(new Error("缩略图生成失败"))), "image/webp", 0.85));
}

// The relay caps a single reference around 10MB; a data URI is base64 (~1.33x the raw bytes),
// so keep the encoded payload comfortably under 10MB to cover both the JSON and multipart paths.
const REFERENCE_MAX_PAYLOAD_BYTES = Math.floor(9.5 * 1024 * 1024);

function dataUrlPayloadSize(dataUrl: string) {
    return typeof Blob !== "undefined" ? new Blob([dataUrl]).size : dataUrl.length;
}

function loadHtmlImage(src: string) {
    return new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("读取图片失败"));
        image.src = src;
    });
}

function encodeImageToDataUrl(image: HTMLImageElement, width: number, height: number, mimeType: string, quality: number) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const context = canvas.getContext("2d");
    if (!context) return null;
    if (mimeType === "image/jpeg") {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(mimeType, quality);
}

/**
 * Keep a reference image under the API's per-image size limit. Images already under the
 * threshold are returned untouched (zero quality loss). Larger ones are re-encoded and, if
 * still too big, progressively downscaled. This does not lower output quality: the output
 * resolution is fixed by image_size/aspect_ratio, and image-to-image models downsample the
 * reference internally, so detail beyond ~2K on the long edge is unused anyway.
 */
export async function compressReferenceImage(dataUrl: string, maxBytes = REFERENCE_MAX_PAYLOAD_BYTES, forceJpeg = false): Promise<string> {
    if (!dataUrl.startsWith("data:image/") || dataUrlPayloadSize(dataUrl) <= maxBytes) return dataUrl;
    let image: HTMLImageElement;
    try {
        image = await loadHtmlImage(dataUrl);
    } catch {
        return dataUrl;
    }
    const naturalWidth = image.naturalWidth || 0;
    const naturalHeight = image.naturalHeight || 0;
    if (!naturalWidth || !naturalHeight) return dataUrl;
    const naturalLong = Math.max(naturalWidth, naturalHeight);
    // JPEG (with a white matte) for opaque photos; PNG downscale for anything that may carry alpha.
    // forceJpeg overrides alpha preservation when the caller needs a hard size cap (PNG can't hit small budgets).
    const preserveAlpha = !forceJpeg && /^data:image\/(png|webp|gif|svg)/i.test(dataUrl);
    const mimeType = preserveAlpha ? "image/png" : "image/jpeg";
    const attempts = [
        { maxEdge: naturalLong, quality: 0.92 },
        { maxEdge: 3200, quality: 0.9 },
        { maxEdge: 2560, quality: 0.88 },
        { maxEdge: 2048, quality: 0.86 },
        { maxEdge: 1600, quality: 0.84 },
        { maxEdge: 1280, quality: 0.82 },
    ];
    let best = dataUrl;
    let bestSize = dataUrlPayloadSize(dataUrl);
    for (const attempt of attempts) {
        const scale = Math.min(1, attempt.maxEdge / naturalLong);
        const encoded = encodeImageToDataUrl(image, naturalWidth * scale, naturalHeight * scale, mimeType, attempt.quality);
        if (!encoded || !encoded.startsWith("data:image/")) continue;
        const size = dataUrlPayloadSize(encoded);
        if (size < bestSize) {
            best = encoded;
            bestSize = size;
        }
        if (size <= maxBytes) return encoded;
    }
    return best;
}

export function dataUrlToFile(image: ReferenceImage) {
    const [header, content] = image.dataUrl.split(",", 2);
    const mimeType = header.match(/data:(.*?);base64/)?.[1] || image.type || "image/png";
    const binary = atob(content || "");
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
    }
    return new File([bytes], imageFileName(image.name, mimeType), { type: mimeType });
}

function imageFileName(name: string | undefined, mimeType: string) {
    const extension = mimeType.includes("jpeg") || mimeType.includes("jpg") ? "jpg" : mimeType.includes("webp") ? "webp" : mimeType.includes("gif") ? "gif" : "png";
    const baseName = (name || "reference").replace(/\.[a-z0-9]+$/i, "") || "reference";
    return `${baseName}.${extension}`;
}
