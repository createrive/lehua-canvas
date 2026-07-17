import { resolveModelRequestConfig, type AiConfig } from "@/stores/use-config-store";

import { normalizeSeedanceRatio } from "@/lib/seedance-video";

// Hosts whose video models speak the中转站 unified JSON `/v1/videos` interface
// (POST → 轮询 → 取片). Add more relay domains here as they are onboarded.
const RELAY_VIDEO_HOSTS = ["cangyuansuanli"];

export const relayAspectRatioOptions = [
    { value: "16:9", label: "横屏" },
    { value: "9:16", label: "竖屏" },
    { value: "1:1", label: "方形" },
    { value: "21:9", label: "宽银幕" },
    { value: "4:3", label: "标准横屏" },
    { value: "3:4", label: "标准竖屏" },
] as const;

export const relayDurationOptions = [4, 5, 6, 8, 10, 12, 15] as const;

export const RELAY_DURATION_MIN = 4;
export const RELAY_DURATION_MAX = 15;

// 中转站参考素材上限：图 1-9 张、视频 ≤3、音频 ≤3（图生视频 / 全能参考模式）。
export const RELAY_REFERENCE_LIMITS = {
    images: 9,
    videos: 3,
    audios: 3,
};

// 视频模型的参考图每张 ≤5MB，超限会被截断导致上游报"请求体不是合法 JSON"。
// 只在超过上限时压缩，并尽量贴近 5MB 以保留细节（留一点余量给 base64 前缀）。
export const RELAY_IMAGE_MAX_BYTES = Math.floor(4.8 * 1024 * 1024);

export function isRelayVideoBaseUrl(baseUrl: string) {
    const value = (baseUrl || "").toLowerCase();
    return RELAY_VIDEO_HOSTS.some((host) => value.includes(host));
}

export function isRelayVideoConfig(config: AiConfig | Pick<AiConfig, "model" | "videoModel" | "baseUrl">) {
    const requestConfig = "channels" in config ? resolveModelRequestConfig(config, config.model || config.videoModel) : config;
    return isRelayVideoBaseUrl(requestConfig.baseUrl);
}

export function normalizeRelayAspectRatio(value: string) {
    if (relayAspectRatioOptions.some((item) => item.value === value)) return value;
    const ratio = normalizeSeedanceRatio(value);
    return ratio === "adaptive" ? "16:9" : ratio;
}

export function normalizeRelayDuration(value: string) {
    const seconds = Math.floor(Number(value) || 6);
    return Math.max(RELAY_DURATION_MIN, Math.min(RELAY_DURATION_MAX, seconds));
}
