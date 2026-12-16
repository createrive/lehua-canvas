import { useState, type ReactNode } from "react";
import { ConfigProvider } from "antd";

import { type CanvasTheme } from "@/lib/canvas-theme";
import {
    countsImageSubmissions,
    IMAGE_RESOLUTIONS,
    IMAGE_SERIES,
    isBareMidjourneyModel,
    isEahengImageModel,
    isEahengQualityModel,
    isGeminiImageModel,
    isGeminiQualityTierModel,
    isGptImageAggregateModel,
    isMj2Model,
    isNanoBanana3Model,
    NANO_BANANA_3_DEFAULT_LAYERS,
    NANO_BANANA_3_MAX_LAYERS,
    NANO_BANANA_3_RESOLUTIONS,
    nanoBanana3Layers,
    selectedImageResolution,
    selectedImageSeries,
    supportsGeminiImageSize,
} from "@/services/api/image";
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
];

// Midjourney publishes its own ratio ladder, portrait through landscape. It has six ratios none of
// the other families offer, and notably does NOT include 21:9, so it gets a list of its own rather
// than a filter over the shared presets.
const midjourneyAspectOptions = [
    { value: "1:2", label: "1:2", width: 720, height: 1440, icon: "portrait" },
    { value: "6:11", label: "6:11", width: 768, height: 1408, icon: "portrait" },
    { value: "9:16", label: "9:16", width: 1024, height: 1824, icon: "portrait" },
    { value: "2:3", label: "2:3", width: 1024, height: 1536, icon: "portrait" },
    { value: "3:4", label: "3:4", width: 1024, height: 1360, icon: "portrait" },
    { value: "4:5", label: "4:5", width: 1024, height: 1280, icon: "portrait" },
    { value: "5:6", label: "5:6", width: 1120, height: 1344, icon: "portrait" },
    { value: "1:1", label: "1:1", width: 1024, height: 1024, icon: "square" },
    { value: "6:5", label: "6:5", width: 1344, height: 1120, icon: "landscape" },
    { value: "5:4", label: "5:4", width: 1280, height: 1024, icon: "landscape" },
    { value: "4:3", label: "4:3", width: 1360, height: 1024, icon: "landscape" },
    { value: "3:2", label: "3:2", width: 1536, height: 1024, icon: "landscape" },
    { value: "16:9", label: "16:9", width: 1824, height: 1024, icon: "landscape" },
    { value: "11:6", label: "11:6", width: 1408, height: 768, icon: "landscape" },
    { value: "2:1", label: "2:1", width: 1440, height: 720, icon: "landscape" },
];
const sharedAspectOptions = aspectOptions;

// nano-banana-3：auto（不发 size，模型自选）+ 14 种，比共享预设多 4 种长条，按竖到横排。
const nanoBanana3AspectOptions = [
    { value: "auto", label: "自动", width: 1, height: 1, icon: "auto" },
    { value: "1:8", label: "1:8", width: 1, height: 8, icon: "portrait" },
    { value: "1:4", label: "1:4", width: 1, height: 4, icon: "portrait" },
    { value: "9:16", label: "9:16", width: 9, height: 16, icon: "portrait" },
    { value: "2:3", label: "2:3", width: 2, height: 3, icon: "portrait" },
    { value: "3:4", label: "3:4", width: 3, height: 4, icon: "portrait" },
    { value: "4:5", label: "4:5", width: 4, height: 5, icon: "portrait" },
    { value: "1:1", label: "1:1", width: 1, height: 1, icon: "square" },
    { value: "5:4", label: "5:4", width: 5, height: 4, icon: "landscape" },
    { value: "4:3", label: "4:3", width: 4, height: 3, icon: "landscape" },
    { value: "3:2", label: "3:2", width: 3, height: 2, icon: "landscape" },
    { value: "16:9", label: "16:9", width: 16, height: 9, icon: "landscape" },
    { value: "21:9", label: "21:9", width: 21, height: 9, icon: "landscape" },
    { value: "4:1", label: "4:1", width: 4, height: 1, icon: "landscape" },
    { value: "8:1", label: "8:1", width: 8, height: 1, icon: "landscape" },
];

function aspectOptionsForModel(isMidjourney: boolean, isNanoBanana3: boolean) {
    return isMidjourney ? midjourneyAspectOptions : isNanoBanana3 ? nanoBanana3AspectOptions : sharedAspectOptions;
}

// gpt-image-2 的带档位 SKU（-1k / -2k / -4k）现在有五档细节画质，与分辨率档位无关。
const qualityOptions = [
    { value: "low", label: "低" },
    { value: "medium", label: "中" },
    { value: "high", label: "高" },
    { value: "xhigh", label: "超高" },
    { value: "max", label: "极高" },
];

// Midjourney has no quality field at all — the model page forbids sending one. What it has is a
// speed gear, and it is also the price gear: relax is the cheaper default, fast costs more.
const midjourneySpeedOptions = [
    { value: "relax", label: "Relax 较慢" },
    { value: "fast", label: "Fast 较快" },
];
// 不带档位的 midjourney 多一档 Turbo。
const bareMidjourneySpeedOptions = [...midjourneySpeedOptions, { value: "turbo", label: "Turbo 最快" }];

// What Midjourney should do with the reference images. Only shown once there are some.
const midjourneyReferenceOptions = [
    { value: "image", label: "画面素材" },
    { value: "style", label: "只借风格" },
    { value: "edit", label: "改已有物体" },
    { value: "moodboard", label: "风格板" },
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

function normalizeQualityValue(quality: string, isMidjourney: boolean, allowTurbo: boolean) {
    const value = (quality || "").trim().toLowerCase();
    // Midjourney stores its speed gear in this same slot, so anything that isn't "fast" — including
    // the standard/raw gears it used to hold — means relax.
    if (isMidjourney) return value === "fast" || (allowTurbo && value === "turbo") ? value : "relax";
    return qualityOptions.some((item) => item.value === value) ? value : "high";
}

function normalizeReferenceValue(reference: string) {
    const value = (reference || "").trim().toLowerCase();
    return midjourneyReferenceOptions.some((item) => item.value === value) ? value : "image";
}

type ImageSettingsPanelProps = {
    config: AiConfig;
    onConfigChange: (key: "quality" | "size" | "count" | "imageBackground" | "imageReference" | "imageResolution" | "imageSeries" | "imageLayers", value: string) => void;
    theme: CanvasTheme;
    showTitle?: boolean;
    className?: string;
    maxCount?: number;
    quickCount?: number;
    imageModel?: string;
    /** Midjourney's reference-role picker only means something once references exist. */
    hasReferences?: boolean;
};

export function ImageSettingsPanel({ config, onConfigChange, theme, showTitle = true, className = "w-[320px] space-y-4 rounded-2xl px-1 py-0.5", maxCount = 15, quickCount = 10, imageModel, hasReferences = false }: ImageSettingsPanelProps) {
    const count = Math.max(1, Math.min(maxCount, Math.floor(Math.abs(Number(config.count)) || 1)));
    const activeSize = config.size || "auto";
    // Only gpt-image-2 accepts arbitrary aspect ratios and a background mode; gpt-image-2.5,
    // nano-banana and Midjourney are limited to fixed whitelists. Each call site passes the current
    // image model (canvas uses config.model, the image page uses config.imageModel), so strip the
    // channel prefix. Only the TIER-LESS gpt-image-2.5 is carved out of the gpt-image-2 test: its
    // model page lists neither background nor quality, and its ten ratios are exactly the shared
    // presets. Its -1k / -2k / -4k siblings carry the full gpt-image-2 field set, so they keep the
    // quality, background and custom-ratio controls.
    //
    // 怪兽AI 的 2.5 和沧源同名，但每个都按带档位处理（比例换算成像素、有背景、能自定义比例）。同一个
    // 模型名同时管 1K / 2K / 4K，所以档位由下面的「分辨率」选；画质只给带 -high / -max 后缀的。
    // 这些都要先按渠道认出它，不能只看模型名。沧源的 Gemini 图像模型（2.1、3 Pro、3.1 Flash）也是
    // 一个名字管三档，同样用「分辨率」，但只有 10 种预设比例。Gemini 调用格式的渠道同样只有 10 种预设，Gemini 3 一代也用「分辨率」。
    // 沧源的聚合模型 gpt-image-2-x / 2.5-x / 2.6-x 就是带档位的 gpt-image-2 / 2.5，档位来自「分辨率」；2.5-x、2.6-x 另有
    // 「系列」选 flare / sunburst。沧源不带档位的 midjourney 只有「速度」（多一档 Turbo），比例等写在提示词里。
    // 沧源的 nano-banana-3 在 Gemini 那一族基础上多 4 种长条比例、8K、背景和「拆图」。
    const activeModel = modelOptionName(imageModel || "");
    const isEaheng = isEahengImageModel(config, imageModel || "");
    const isAggregate = !isEaheng && isGptImageAggregateModel(activeModel);
    const isTieredModel = /(1k|2k|4k)/i.test(activeModel) || isAggregate;
    const isTierlessGptImage25 = !isEaheng && /gpt-image-2\.[56]/i.test(activeModel) && !isTieredModel;
    const isGptImage = /gpt-image-2/i.test(activeModel) && !isTierlessGptImage25;
    const isMidjourney = /midjourney/i.test(activeModel);
    // mj2 沿用 MJ 的比例和「生成次数」，但没有速度档和参考方式。
    const isMj2 = isMj2Model(activeModel);
    const isBareMidjourney = isBareMidjourneyModel(activeModel);
    const isGeminiQualityTier = isGeminiQualityTierModel(activeModel);
    const isGemini = isGeminiImageModel(config, imageModel || "");
    const isNanoBanana3 = !isEaheng && !isGemini && isNanoBanana3Model(activeModel);
    const activeLayers = nanoBanana3Layers(config.imageLayers);
    const visibleAspectOptions = aspectOptionsForModel(isMidjourney, isNanoBanana3);
    const snapRatios = isMidjourney || isTierlessGptImage25 || isGeminiQualityTier || isGemini;
    const normalizedSize = normalizeAspectValue(activeSize, visibleAspectOptions, snapRatios);
    // Only gpt-image-2 exposes the custom-ratio input, so a stray custom ratio left in the config must
    // not blank out the preset row for the whitelist models — it is snapped to the nearest preset.
    const customActive = isGptImage && isCustomRatio(activeSize);
    const selectedAspect = customActive ? undefined : visibleAspectOptions.find((item) => item.value === normalizedSize);
    const activeQuality = normalizeQualityValue(config.quality, isMidjourney, isBareMidjourney);
    const activeBackground = normalizeBackgroundValue(config.imageBackground);
    // The quality knob belongs to the tiered gpt-image-2 / gpt-image-2.5 SKUs (the tier-less ones
    // have no such parameter) and to Midjourney, which uses a different pair of values entirely.
    const showQuality = (isMidjourney && !isMj2) || (isEaheng ? isEahengQualityModel(activeModel) : isGptImage && isTieredModel);
    const showResolution = isEaheng || isGeminiQualityTier || isAggregate || (isGemini && supportsGeminiImageSize(activeModel));
    const activeSeries = selectedImageSeries(config);
    const resolutionOptions = isNanoBanana3 ? NANO_BANANA_3_RESOLUTIONS : IMAGE_RESOLUTIONS;
    const activeResolution = selectedImageResolution(config, resolutionOptions);
    const activeQualityOptions = isBareMidjourney ? bareMidjourneySpeedOptions : isMidjourney ? midjourneySpeedOptions : qualityOptions;
    const qualityLabel = isMidjourney ? "速度" : "画质";
    const activeReference = normalizeReferenceValue(config.imageReference);
    const showReference = isMidjourney && !isMj2 && !isBareMidjourney && hasReferences;
    // Midjourney can't render fewer than 4 images per submission (and a layered nano-banana-3 returns
    // one image per layer), so the counter measures submissions rather than images.
    const countsSubmissions = isMidjourney || (isNanoBanana3 && countsImageSubmissions(activeModel, config.imageLayers));
    const countLabel = countsSubmissions ? "生成次数" : "生成张数";
    const countUnit = countsSubmissions ? "次" : "张";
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
                {/* 不带档位的 midjourney 的比例写在提示词里（--ar），不显示宽高比。 */}
                <div className={isBareMidjourney ? "hidden" : "space-y-2.5"}>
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
                {isAggregate && /gpt-image-2\.[56]/i.test(activeModel) ? (
                    <div className="space-y-2.5">
                        <SettingTitle color={theme.node.muted}>系列</SettingTitle>
                        <div className="grid grid-cols-2 gap-2.5">
                            {IMAGE_SERIES.map((item) => (
                                <OptionPill key={item} selected={activeSeries === item} theme={theme} onClick={() => onConfigChange("imageSeries", item)}>
                                    {item}
                                </OptionPill>
                            ))}
                        </div>
                        <div className="px-1 text-xs" style={{ color: theme.node.muted }}>
                            {activeSeries === "flare" ? "出图更快" : "细节更精细"}
                        </div>
                    </div>
                ) : null}
                {showResolution ? (
                    <div className="space-y-2.5">
                        <SettingTitle color={theme.node.muted}>分辨率</SettingTitle>
                        <div className={`grid gap-2.5 ${resolutionOptions.length > 3 ? "grid-cols-4" : "grid-cols-3"}`}>
                            {resolutionOptions.map((item) => (
                                <OptionPill key={item} selected={activeResolution === item} theme={theme} onClick={() => onConfigChange("imageResolution", item)}>
                                    {item}
                                </OptionPill>
                            ))}
                        </div>
                    </div>
                ) : null}
                {showQuality ? (
                    <div className="space-y-2.5">
                        <SettingTitle color={theme.node.muted}>{qualityLabel}</SettingTitle>
                        <div className={`grid gap-2.5 ${isBareMidjourney ? "grid-cols-3" : isMidjourney ? "grid-cols-2" : "grid-cols-5"}`}>
                            {activeQualityOptions.map((item) => (
                                <OptionPill key={item.value} selected={activeQuality === item.value} theme={theme} onClick={() => onConfigChange("quality", item.value)}>
                                    {item.label}
                                </OptionPill>
                            ))}
                        </div>
                    </div>
                ) : null}
                {showReference ? (
                    <div className="space-y-2.5">
                        <SettingTitle color={theme.node.muted}>参考方式</SettingTitle>
                        <div className="grid grid-cols-2 gap-2.5">
                            {midjourneyReferenceOptions.map((item) => (
                                <OptionPill key={item.value} selected={activeReference === item.value} theme={theme} onClick={() => onConfigChange("imageReference", item.value)}>
                                    {item.label}
                                </OptionPill>
                            ))}
                        </div>
                        <div className="px-1 text-xs" style={{ color: theme.node.muted }}>
                            {activeReference === "style"
                                ? "只借配色、笔触和光影，不搬原图里的物体，提示词要另写画面内容"
                                : activeReference === "edit"
                                  ? "把参考图当作要修改的对象，尽量保住物体，按提示词改颜色、季节、背景"
                                  : activeReference === "moodboard"
                                    ? "用这批图现场建一块风格板再出图"
                                    : "把参考图当画面素材，构图和物体会被拆解重组进新图"}
                        </div>
                    </div>
                ) : null}
                {isGptImage || isNanoBanana3 ? (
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
                {isNanoBanana3 ? (
                    <div className="space-y-2.5">
                        <SettingTitle color={theme.node.muted}>拆图</SettingTitle>
                        <div className="grid grid-cols-2 gap-2.5">
                            <OptionPill selected={!activeLayers} theme={theme} onClick={() => onConfigChange("imageLayers", "0")}>
                                关闭
                            </OptionPill>
                            <OptionPill selected={Boolean(activeLayers)} theme={theme} onClick={() => onConfigChange("imageLayers", String(activeLayers || NANO_BANANA_3_DEFAULT_LAYERS))}>
                                开启
                            </OptionPill>
                        </div>
                        {activeLayers ? (
                            <>
                                <SettingTitle color={theme.node.muted}>最多层数</SettingTitle>
                                <div className="grid grid-cols-6 gap-2.5">
                                    {Array.from({ length: NANO_BANANA_3_MAX_LAYERS }, (_, index) => index + 1).map((value) => (
                                        <OptionPill key={value} selected={activeLayers === value} theme={theme} onClick={() => onConfigChange("imageLayers", String(value))}>
                                            {value}
                                        </OptionPill>
                                    ))}
                                </div>
                            </>
                        ) : null}
                        <div className="px-1 text-xs" style={{ color: theme.node.muted }}>
                            {activeLayers ? "每层单独出一张图，按实际交付的层数计费；没交付的层生成完会自动隐藏" : "只出一张完整的图"}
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
