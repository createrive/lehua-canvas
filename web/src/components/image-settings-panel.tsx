import { useState, type ReactNode } from "react";
import { ConfigProvider } from "antd";

import { type CanvasTheme } from "@/lib/canvas-theme";
import { modelOptionName, type AiConfig } from "@/stores/use-config-store";

const aspectOptions = [
    { value: "1:1", label: "1:1", width: 1024, height: 1024, icon: "square" },
    { value: "3:2", label: "3:2", width: 1536, height: 1024, icon: "landscape" },
    { value: "2:3", label: "2:3", width: 1024, height: 1536, icon: "portrait" },
    { value: "4:3", label: "4:3", width: 1360, height: 1024, icon: "landscape" },
    { value: "3:4", label: "3:4", width: 1024, height: 1360, icon: "portrait" },
    { value: "16:9", label: "16:9", width: 1824, height: 1024, icon: "landscape" },
    { value: "9:16", label: "9:16", width: 1024, height: 1824, icon: "portrait" },
    { value: "21:9", label: "21:9", width: 2016, height: 864, icon: "landscape" },
    { value: "5:4", label: "5:4", width: 1280, height: 1024, icon: "landscape" },
    { value: "4:5", label: "4:5", width: 1024, height: 1280, icon: "portrait" },
    { value: "9:21", label: "9:21", width: 864, height: 2016, icon: "portrait" },
];

// Midjourney takes every preset plus 9:21, which stays hidden for the other families.
const midjourneyAspectValues = ["21:9", "16:9", "3:2", "4:3", "5:4", "1:1", "4:5", "3:4", "2:3", "9:16", "9:21"];
const sharedAspectOptions = aspectOptions.filter((item) => item.value !== "9:21");

function aspectOptionsForModel(isMidjourney: boolean) {
    return isMidjourney ? aspectOptions.filter((item) => midjourneyAspectValues.includes(item.value)) : sharedAspectOptions;
}

const qualityOptions = [
    { value: "low", label: "低" },
    { value: "medium", label: "中" },
    { value: "high", label: "高" },
];

// Midjourney's quality knob is a rendering style, not a resolution: "raw" keeps more literal
// photographic detail, "standard" is the default look. The resolution comes from the model name.
const midjourneyQualityOptions = [
    { value: "standard", label: "标准" },
    { value: "raw", label: "写实 raw" },
];

const backgroundOptions = [
    { value: "auto", label: "自动" },
    { value: "opaque", label: "不透明" },
    { value: "transparent", label: "透明" },
];

function parseRatioInput(value: string) {
    const match = (value || "").trim().match(/^(\d+)\s*[:：]\s*(\d+)$/);
    if (!match) return null;
    const width = Number(match[1]);
    const height = Number(match[2]);
    if (!width || !height) return null;
    return { width, height };
}

function isCustomRatio(size: string) {
    const value = (size || "").trim().toLowerCase();
    return Boolean(parseRatioInput(value)) && !aspectOptions.some((item) => item.value === value);
}

function normalizeBackgroundValue(background: string) {
    const value = (background || "").trim().toLowerCase();
    return value === "opaque" || value === "transparent" ? value : "auto";
}

function normalizeQualityValue(quality: string, isMidjourney: boolean) {
    const value = (quality || "").trim().toLowerCase();
    if (isMidjourney) return value === "raw" ? "raw" : "standard";
    return value === "low" || value === "medium" || value === "high" ? value : "high";
}

type ImageSettingsPanelProps = {
    config: AiConfig;
    onConfigChange: (key: "quality" | "size" | "count" | "imageBackground", value: string) => void;
    theme: CanvasTheme;
    showTitle?: boolean;
    className?: string;
    maxCount?: number;
    quickCount?: number;
    imageModel?: string;
};

export function ImageSettingsPanel({ config, onConfigChange, theme, showTitle = true, className = "w-[320px] space-y-4 rounded-2xl px-1 py-0.5", maxCount = 15, quickCount = 10, imageModel }: ImageSettingsPanelProps) {
    const count = Math.max(1, Math.min(maxCount, Math.floor(Math.abs(Number(config.count)) || 1)));
    const activeSize = config.size || "auto";
    // Only gpt-image-2 accepts arbitrary aspect ratios and a background mode; nano-banana and
    // Midjourney are limited to fixed whitelists. Each call site passes the current image model
    // (canvas uses config.model, the image page uses config.imageModel), so strip the channel prefix.
    const activeModel = modelOptionName(imageModel || "");
    const isGptImage = /gpt-image-2/i.test(activeModel);
    const isMidjourney = /midjourney/i.test(activeModel);
    const visibleAspectOptions = aspectOptionsForModel(isMidjourney);
    const normalizedSize = normalizeAspectValue(activeSize, visibleAspectOptions, isMidjourney);
    // Only gpt-image-2 exposes the custom-ratio input, so a stray custom ratio left in the config must
    // not blank out the preset row for the whitelist models — it is snapped to the nearest preset.
    const customActive = isGptImage && isCustomRatio(activeSize);
    const selectedAspect = customActive ? undefined : visibleAspectOptions.find((item) => item.value === normalizedSize);
    const activeQuality = normalizeQualityValue(config.quality, isMidjourney);
    const activeBackground = normalizeBackgroundValue(config.imageBackground);
    // The quality knob belongs to the tiered gpt-image-2 SKUs (tier-less gpt-image-2 has no such
    // parameter) and to Midjourney, which uses a different pair of values entirely.
    const showQuality = isMidjourney || (isGptImage && /(1k|2k|4k)/i.test(activeModel));
    const activeQualityOptions = isMidjourney ? midjourneyQualityOptions : qualityOptions;
    // Midjourney can't render fewer than 4 images per submission, so its counter measures submissions
    // rather than images — "1 次" is one submission and the four images it returns.
    const countLabel = isMidjourney ? "生成次数" : "生成张数";
    const countUnit = isMidjourney ? "次" : "张";
    const [customOpen, setCustomOpen] = useState(customActive);
    const [customInput, setCustomInput] = useState(customActive ? activeSize : "");
    const [customError, setCustomError] = useState("");
    const showCustom = isGptImage && (customOpen || customActive);

    const selectAspect = (value: string) => {
        setCustomOpen(false);
        setCustomError("");
        onConfigChange("size", value);
    };
    const applyCustom = () => {
        const ratio = parseRatioInput(customInput);
        if (!ratio) {
            setCustomError("请输入 宽:高，如 7:3");
            return;
        }
        if (Math.max(ratio.width, ratio.height) / Math.min(ratio.width, ratio.height) > 3) {
            setCustomError("长短边比例不能超过 3:1");
            return;
        }
        setCustomError("");
        onConfigChange("size", `${ratio.width}:${ratio.height}`);
    };

    return (
        <ImageSettingsTheme theme={theme}>
            <div
                className={className}
                style={{ color: theme.node.text }}
                onMouseDown={(event) => {
                    event.stopPropagation();
                    if (event.target instanceof HTMLInputElement) return;
                    if (document.activeElement instanceof HTMLInputElement && event.currentTarget.contains(document.activeElement)) document.activeElement.blur();
                }}
            >
                {showTitle ? <div className="text-lg font-semibold">图像设置</div> : null}
                <div className="space-y-2.5">
                    <SettingTitle color={theme.node.muted}>宽高比</SettingTitle>
                    <div className="grid grid-cols-4 gap-2.5">
                        {visibleAspectOptions.map((item) => (
                            <button
                                key={item.value}
                                type="button"
                                className="flex h-[72px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border bg-transparent text-sm transition hover:opacity-80"
                                style={{ borderColor: !showCustom && selectedAspect?.value === item.value ? theme.node.text : theme.node.stroke, background: "transparent", color: theme.node.text }}
                                onMouseDown={(event) => event.stopPropagation()}
                                onClick={() => selectAspect(item.value)}
                            >
                                <AspectIcon type={item.icon} width={item.width} height={item.height} color={theme.node.text} />
                                <span>{item.label}</span>
                            </button>
                        ))}
                        {isGptImage ? (
                            <button
                                type="button"
                                className="flex h-[72px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border bg-transparent text-sm transition hover:opacity-80"
                                style={{ borderColor: showCustom ? theme.node.text : theme.node.stroke, background: "transparent", color: theme.node.text }}
                                onMouseDown={(event) => event.stopPropagation()}
                                onClick={() => {
                                    setCustomInput(customActive ? activeSize : customInput);
                                    setCustomOpen(true);
                                }}
                            >
                                <span className="grid h-7 w-9 place-items-center text-lg leading-none">⋯</span>
                                <span>其他</span>
                            </button>
                        ) : null}
                    </div>
                    {showCustom ? (
                        <div className="space-y-1">
                            <label className="flex h-9 overflow-hidden rounded-full border text-sm" style={{ borderColor: customError ? "#f87171" : theme.node.stroke }}>
                                <input
                                    type="text"
                                    placeholder="自定义比例，如 7:3"
                                    className="min-w-0 flex-1 bg-transparent px-3 outline-none"
                                    style={{ color: theme.node.text, WebkitTextFillColor: theme.node.text }}
                                    value={customInput}
                                    onChange={(event) => setCustomInput(event.target.value)}
                                    onBlur={applyCustom}
                                    onKeyDown={(event) => {
                                        if (event.key === "Enter") {
                                            event.preventDefault();
                                            (event.target as HTMLInputElement).blur();
                                        }
                                    }}
                                    onMouseDown={(event) => event.stopPropagation()}
                                />
                            </label>
                            <div className="px-2 text-xs" style={{ color: customError ? "#f87171" : theme.node.muted }}>{customError || "输入 宽:高，比例不超过 3:1"}</div>
                        </div>
                    ) : null}
                </div>
                {showQuality ? (
                    <div className="space-y-2.5">
                        <SettingTitle color={theme.node.muted}>画质</SettingTitle>
                        <div className={`grid gap-2.5 ${isMidjourney ? "grid-cols-2" : "grid-cols-3"}`}>
                            {activeQualityOptions.map((item) => (
                                <OptionPill key={item.value} selected={activeQuality === item.value} theme={theme} onClick={() => onConfigChange("quality", item.value)}>
                                    {item.label}
                                </OptionPill>
                            ))}
                        </div>
                    </div>
                ) : null}
                {isGptImage ? (
                    <div className="space-y-2.5">
                        <SettingTitle color={theme.node.muted}>背景</SettingTitle>
                        <div className="grid grid-cols-3 gap-2.5">
                            {backgroundOptions.map((item) => (
                                <OptionPill key={item.value} selected={activeBackground === item.value} theme={theme} onClick={() => onConfigChange("imageBackground", item.value)}>
                                    {item.label}
                                </OptionPill>
                            ))}
                        </div>
                        <div className="px-1 text-xs" style={{ color: theme.node.muted }}>
                            {activeBackground === "transparent" ? "输出带透明通道的 PNG，适合图标、贴纸等单一主体" : activeBackground === "opaque" ? "始终填充实色背景" : "由模型决定，通常为不透明背景"}
                        </div>
                    </div>
                ) : null}
                <div className="space-y-2.5">
                    <SettingTitle color={theme.node.muted}>{countLabel}</SettingTitle>
                    <div className="grid grid-cols-4 gap-2.5">
                        {Array.from({ length: quickCount }, (_, index) => index + 1).map((value) => (
                            <OptionPill key={value} selected={count === value} theme={theme} onClick={() => onConfigChange("count", String(value))}>
                                {value} {countUnit}
                            </OptionPill>
                        ))}
                        <CountInput value={count} max={maxCount} theme={theme} onChange={(value) => onConfigChange("count", String(value || 1))} />
                    </div>
                    {isMidjourney ? (
                        <div className="px-1 text-xs" style={{ color: theme.node.muted }}>
                            Midjourney 一次提交固定渲染 4 张，每 4 张合并为一次提交计费
                        </div>
                    ) : null}
                </div>
            </div>
        </ImageSettingsTheme>
    );
}

export function ImageSettingsTheme({ theme, children }: { theme: CanvasTheme; children: ReactNode }) {
    return (
        <ConfigProvider
            theme={{
                token: { colorBgContainer: theme.toolbar.panel, colorBgElevated: theme.toolbar.panel, colorBorder: theme.node.stroke, colorPrimary: theme.node.activeStroke, colorText: theme.node.text, colorTextLightSolid: theme.node.panel },
                components: { Button: { defaultBg: theme.toolbar.panel, defaultBorderColor: theme.node.stroke, defaultColor: theme.node.text } },
            }}
        >
            {children}
        </ConfigProvider>
    );
}

export function imageSizeLabel(size: string) {
    const normalized = normalizeAspectValue(size);
    return aspectOptions.find((item) => item.value === normalized)?.label || normalized || size;
}

function OptionPill({ selected, theme, onClick, children }: { selected: boolean; theme: CanvasTheme; onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            className="h-9 cursor-pointer rounded-full border px-2 text-sm transition hover:opacity-80"
            style={{ background: "transparent", borderColor: selected ? theme.node.text : theme.node.stroke, color: theme.node.text }}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={onClick}
        >
            {children}
        </button>
    );
}

function CountInput({ value, max, theme, onChange }: { value: number; max: number; theme: CanvasTheme; onChange: (value: number | null) => void }) {
    return (
        <label className="col-span-2 flex h-9 overflow-hidden rounded-full border text-sm" style={{ borderColor: theme.node.stroke, color: theme.node.text }}>
            <input
                type="number"
                min={1}
                max={max}
                className="min-w-0 flex-1 bg-transparent px-3 text-center outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                style={{ color: theme.node.text, WebkitTextFillColor: theme.node.text }}
                value={value || ""}
                onChange={(event) => onChange(Number(event.target.value) || null)}
                onMouseDown={(event) => event.stopPropagation()}
            />
        </label>
    );
}

function AspectIcon({ type, width, height, color }: { type: string; width: number; height: number; color: string }) {
    if (type === "auto") return null;
    const ratio = width / Math.max(1, height);
    const boxWidth = ratio >= 1 ? 24 : Math.max(10, 24 * ratio);
    const boxHeight = ratio >= 1 ? Math.max(10, 24 / ratio) : 24;
    return (
        <span className="grid h-7 w-9 place-items-center">
            <span className="border-2" style={{ width: boxWidth, height: boxHeight, borderColor: color }} />
        </span>
    );
}

function SettingTitle({ children, color }: { children: string; color: string }) {
    return (
        <div className="text-xs font-medium" style={{ color }}>
            {children}
        </div>
    );
}
// `snapRatios` mirrors what the request layer does for the whitelist models: a ratio they don't
// accept (5:4 for Midjourney, a leftover 7:3 custom) is snapped to the nearest preset, so the
// highlighted tile matches the ratio actually sent. Off by default — the other families keep custom
// ratios verbatim, which is what imageSizeLabel renders on a node.
function normalizeAspectValue(size: string, options: typeof aspectOptions = sharedAspectOptions, snapRatios = false) {
    const value = (size || "auto").trim().toLowerCase();
    if (options.some((item) => item.value === value)) return value;
    const match = value.match(/^(\d+)x(\d+)$/);
    const custom = snapRatios ? parseRatioInput(value) : null;
    if (!match && !custom) return value;
    const ratio = match ? Number(match[1]) / Math.max(1, Number(match[2])) : Number(custom?.width) / Math.max(1, Number(custom?.height));
    return options
        .filter((item) => item.value !== "auto")
        .reduce((best, item) => {
            const distance = Math.abs(item.width / Math.max(1, item.height) - ratio);
            return distance < best.distance ? { value: item.value, distance } : best;
        }, { value: "1:1", distance: Number.POSITIVE_INFINITY }).value;
}
