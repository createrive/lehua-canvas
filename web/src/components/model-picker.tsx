import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, Cpu } from "lucide-react";

import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger } from "@/components/ui/select";
import { activeImageModelFamily, imageModelFamilyGroups } from "@/lib/image-model-family";
import { cn } from "@/lib/utils";
import { modelOptionLabel, modelOptionName, selectableModelsByCapability, type AiConfig, type ModelCapability } from "@/stores/use-config-store";

type ModelPickerProps = {
    config: AiConfig;
    value?: string;
    onChange: (model: string) => void;
    capability?: ModelCapability;
    className?: string;
    fullWidth?: boolean;
    placeholder?: string;
    onMissingConfig?: () => void;
};

export function ModelPicker({ config, value, onChange, capability, className, fullWidth = false, placeholder = "选择模型", onMissingConfig }: ModelPickerProps) {
    const pickerId = useId();
    const [open, setOpen] = useState(false);
    const options = useMemo(() => Array.from(new Set([...(config.channelMode === "local" && !capability ? [value] : []), ...selectableModelsByCapability(config, capability)].filter((model): model is string => Boolean(model)))), [capability, config, value]);
    const current = value || "";
    // 生图模型已经多到一屏放不下，所以只有生图下拉先分系列；系列只剩一个时分组没有意义，照旧平铺。
    const familyGroups = useMemo(() => (capability === "image" ? imageModelFamilyGroups(options) : []), [capability, options]);
    const grouped = familyGroups.length > 1;
    // 用户在弹层里切到别的系列时记在这里；弹层一关就清空，下次打开重新跟着选中的模型走。
    const [browsingFamily, setBrowsingFamily] = useState("");
    const [showFamilies, setShowFamilies] = useState(false);
    const activeFamily = useMemo(() => {
        if (!grouped) return "";
        if (browsingFamily && familyGroups.some((group) => group.key === browsingFamily)) return browsingFamily;
        return activeImageModelFamily(familyGroups, current);
    }, [browsingFamily, current, familyGroups, grouped]);
    const activeGroup = familyGroups.find((group) => group.key === activeFamily);
    const visibleOptions = grouped ? activeGroup?.models || [] : options;

    // 选了系列就顺手把模型切到该系列的第一个，免得弹层一关只改了系列、模型还停在别的系列上。
    const selectFamily = (key: string) => {
        const group = familyGroups.find((item) => item.key === key);
        setBrowsingFamily(key);
        setShowFamilies(false);
        if (group && !group.models.includes(current)) onChange(group.models[0]);
    };

    useEffect(() => {
        const closeOtherPicker = (event: Event) => {
            if ((event as CustomEvent<string>).detail !== pickerId) setOpen(false);
        };
        window.addEventListener("model-picker-open", closeOtherPicker);
        return () => window.removeEventListener("model-picker-open", closeOtherPicker);
    }, [pickerId]);

    return (
        <Select
            open={open}
            value={current}
            onOpenChange={(nextOpen) => {
                if (nextOpen && !options.length && config.channelMode === "local") onMissingConfig?.();
                if (nextOpen) window.dispatchEvent(new CustomEvent("model-picker-open", { detail: pickerId }));
                if (!nextOpen) setBrowsingFamily("");
                setShowFamilies(false);
                setOpen(nextOpen);
            }}
            onValueChange={onChange}
        >
            <SelectTrigger
                className={cn(
                    "canvas-composer-model-picker h-8 w-fit max-w-full gap-2 rounded-full border border-input bg-transparent px-3 text-sm font-normal shadow-sm transition-colors",
                    fullWidth ? "w-full min-w-0 justify-start" : "min-w-[9rem] justify-start",
                    "data-[state=open]:border-ring data-[state=open]:ring-2 data-[state=open]:ring-ring/20",
                    className,
                )}
                onMouseDown={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                title={current ? modelOptionLabel(config, current) : placeholder}
            >
                <ModelIcon model={current} />
                <span className="canvas-model-picker-text min-w-0 flex-1 truncate text-left">{current ? modelOptionLabel(config, current) : placeholder}</span>
            </SelectTrigger>
            <SelectContent
                data-canvas-no-zoom
                className="z-[1200] w-80 max-w-[calc(100vw-24px)] rounded-xl border border-border/70 bg-popover p-1 shadow-xl"
                position="popper"
                align="start"
                side="bottom"
                sideOffset={6}
                onPointerDown={(event) => event.stopPropagation()}
                onMouseDown={(event) => event.stopPropagation()}
            >
                {grouped ? (
                    <>
                        <FamilyRow onClick={() => setShowFamilies((previous) => !previous)}>
                            <span className="shrink-0 text-xs text-muted-foreground">模型系列</span>
                            <span className="min-w-0 flex-1 truncate text-left font-medium">{activeGroup?.label || ""}</span>
                            <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", showFamilies && "rotate-180")} />
                        </FamilyRow>
                        <SelectSeparator />
                    </>
                ) : null}
                {grouped && showFamilies ? (
                    familyGroups.map((group) => (
                        <FamilyRow key={group.key} onClick={() => selectFamily(group.key)}>
                            <span className="min-w-0 flex-1 truncate text-left">{group.label}</span>
                            <span className="shrink-0 text-xs text-muted-foreground">{group.models.length}</span>
                            <Check className={cn("size-4 shrink-0", group.key === activeFamily ? "opacity-100" : "opacity-0")} />
                        </FamilyRow>
                    ))
                ) : visibleOptions.length ? (
                    visibleOptions.map((model) => (
                        <SelectItem key={model} value={model} textValue={modelOptionLabel(config, model)}>
                            <ModelLabel config={config} model={model} />
                        </SelectItem>
                    ))
                ) : (
                    <SelectItem value="__empty__" disabled>
                        {emptyModelLabel(config, capability)}
                    </SelectItem>
                )}
            </SelectContent>
        </Select>
    );
}

function emptyModelLabel(config: AiConfig, capability?: ModelCapability) {
    const label = capability === "image" ? "生图" : capability === "video" ? "视频" : capability === "text" ? "文本" : capability === "audio" ? "音频" : "";
    if (capability && config.models.length) return "请先在上方配置可选模型";
    return config.models.length ? `暂无匹配的${label}模型` : "请先到配置里添加渠道和模型";
}

// 系列行不是 SelectItem——点它只是换弹层里显示的内容，不能当成选中某个模型把弹层关掉，
// 所以这里拦掉指针事件，不让 Radix 的选中逻辑接手。
function FamilyRow({ onClick, children }: { onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            className="flex w-full cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-1.5 py-1.5 text-sm outline-hidden hover:bg-accent"
            onPointerDown={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
            onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onClick();
            }}
        >
            {children}
        </button>
    );
}

function ModelLabel({ config, model }: { config: AiConfig; model: string }) {
    return (
        <span className="flex min-w-0 items-center gap-2">
            <ModelIcon model={model} />
            <span className="truncate">{modelOptionLabel(config, model)}</span>
        </span>
    );
}

function ModelIcon({ model }: { model: string }) {
    const icon = resolveModelIcon(modelOptionName(model));
    return icon ? <img src={icon} alt="" className="size-4 shrink-0 dark:invert" /> : <Cpu className="size-4 shrink-0 opacity-70" />;
}

function resolveModelIcon(model: string) {
    const name = model.toLowerCase();
    if (name.includes("claude") || name.includes("anthropic")) return "/icons/claude.svg";
    if (name.includes("gemini") || name.includes("google")) return "/icons/gemini.svg";
    if (name.includes("gpt") || name.includes("openai")) return "/icons/openai.svg";
    if (name.includes("grok") || name.includes("grok")) return "/icons/grok.svg";
    if (name.includes("deepseek") || name.includes("deepseek")) return "/icons/deepseek.svg";
    if (name.includes("glm") || name.includes("glm")) return "/icons/glm.svg";
    return "";
}
