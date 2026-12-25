import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Cpu } from "lucide-react";

import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { modelOptionLabel, modelOptionName, resolveModelChannel, selectableModelsByCapability, type AiConfig, type ModelCapability } from "@/stores/use-config-store";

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
    const options = useMemo(
        () => Array.from(new Set([...(config.channelMode === "local" && !capability ? [value] : []), ...selectableModelsByCapability(config, capability)].filter((model): model is string => Boolean(model)))),
        [capability, config, value],
    );
    const current = value || "";
    // 同一个模型名常常好几家都有，所以按家分组；只有一家有模型时分组没有意义，照旧平铺。
    const providerGroups = useMemo(() => modelProviderGroups(config, options, current), [config, current, options]);
    const grouped = providerGroups.length > 1;
    // 用户在弹层里点到别家时记在这里，只是换一组模型来看，点了模型才算切换；弹层一关就清空，
    // 下次打开重新跟着选中的模型走。
    const [browsingProvider, setBrowsingProvider] = useState("");
    const activeProvider = grouped ? (providerGroups.find((group) => group.key === browsingProvider) || providerGroups.find((group) => group.models.includes(current)) || providerGroups[0]).key : "";
    const visibleOptions = grouped ? providerGroups.find((group) => group.key === activeProvider)?.models || [] : providerGroups[0]?.models || options;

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
                if (!nextOpen) setBrowsingProvider("");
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
                        <div className="flex gap-1 overflow-x-auto p-0.5 [scrollbar-width:none]">
                            {providerGroups.map((group) => (
                                <ProviderTab key={group.key} active={group.key === activeProvider} onClick={() => setBrowsingProvider(group.key)}>
                                    {group.label}
                                </ProviderTab>
                            ))}
                        </div>
                        <SelectSeparator />
                    </>
                ) : null}
                {visibleOptions.length ? (
                    visibleOptions.map((model) => (
                        <SelectItem key={model} value={model} textValue={modelOptionLabel(config, model)}>
                            {/* 已经在标签下了，列表里不再重复括号里的渠道名；外面的选择框仍显示完整名字。 */}
                            <ModelLabel model={model} label={grouped ? modelOptionName(model) : modelOptionLabel(config, model)} />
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

// 已知的几家用固定简称；认的是 Base URL 的域名，和请求层按域名分流同一个思路。
const KNOWN_PROVIDERS = [
    { host: "cangyuansuanli.cn", label: "CY" },
    { host: "eaheng.com", label: "eaheng" },
    { host: "longxiadev.store", label: "LX" },
];

/**
 * 按 Base URL 分家：同一家的多条渠道（不同 Key、不同调用格式）合成一个标签。已知的几家用固定简称，
 * 其余按域名分，标签用该域名下第一条渠道的名称。同一家里的同名模型只留一条：当前选中的那条优先，
 * 否则按渠道顺序取第一条。
 */
function modelProviderGroups(config: AiConfig, models: string[], current: string) {
    const groups = new Map<string, { key: string; label: string; models: string[] }>();
    for (const channel of config.channels) {
        const host = baseUrlHost(channel.baseUrl);
        const known = KNOWN_PROVIDERS.find((item) => host === item.host || host.endsWith(`.${item.host}`));
        const key = known?.label || host || channel.id;
        const group = groups.get(key) || { key, label: known?.label || channel.name || "未命名渠道", models: [] };
        for (const model of models.filter((item) => resolveModelChannel(config, item).id === channel.id)) {
            const index = group.models.findIndex((item) => modelOptionName(item) === modelOptionName(model));
            if (index < 0) group.models.push(model);
            else if (model === current) group.models[index] = model;
        }
        groups.set(key, group);
    }
    return [...groups.values()].filter((group) => group.models.length);
}

function baseUrlHost(baseUrl: string) {
    try {
        const url = new URL(baseUrl.trim());
        // 体验账号的渠道走本站代发，真正的中转站域名在 /api/relay/<域名> 这一段里。
        return (url.pathname.match(/^\/api\/relay\/([^/:]+)/)?.[1] || url.hostname).toLowerCase();
    } catch {
        return baseUrl.trim().toLowerCase();
    }
}

// 标签不是 SelectItem——点它只是换弹层里显示的内容，不能当成选中某个模型把弹层关掉，
// 所以这里拦掉指针事件，不让 Radix 的选中逻辑接手。文字颜色、字号走 inline style：antd 的
// reset 不分层，会压掉原生 button 上的 Tailwind 颜色、字号类。
function ProviderTab({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            className={cn("shrink-0 cursor-pointer whitespace-nowrap rounded-md border-0 px-2.5 py-1 outline-hidden hover:bg-accent", active ? "bg-accent font-medium" : "bg-transparent")}
            style={{ color: active ? "var(--foreground)" : "var(--muted-foreground)", fontSize: 13 }}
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

function ModelLabel({ model, label }: { model: string; label: string }) {
    return (
        <span className="flex min-w-0 items-center gap-2">
            <ModelIcon model={model} />
            <span className="truncate">{label}</span>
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
