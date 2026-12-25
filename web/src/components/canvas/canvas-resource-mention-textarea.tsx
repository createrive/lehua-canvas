import { forwardRef, useMemo, useRef, useState } from "react";
import type { CSSProperties, MouseEvent, PointerEvent, TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { FileText, Image as ImageIcon, Music2, Video } from "lucide-react";

import { canvasThemes } from "@/lib/canvas-theme";
import { useThemeStore } from "@/stores/use-theme-store";
import type { CanvasResourceReference } from "@/lib/canvas/canvas-resource-references";

type MentionState = {
    start: number;
    query: string;
};

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> & {
    value: string;
    references: CanvasResourceReference[];
    onChange: (value: string) => void;
    onSubmit?: () => void;
    containerClassName?: string;
    highlightLabels?: boolean;
    showReferenceTray?: boolean;
};

export const CanvasResourceMentionTextarea = forwardRef<HTMLTextAreaElement, Props>(function CanvasResourceMentionTextarea(
    { value, references, onChange, onSubmit, onKeyDown, className, containerClassName, style, highlightLabels = true, showReferenceTray = false, ...props },
    forwardedRef,
) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const overlayRef = useRef<HTMLDivElement | null>(null);
    const [mention, setMention] = useState<MentionState | null>(null);
    const [activeIndex, setActiveIndex] = useState(0);
    const [hasSelection, setHasSelection] = useState(false);
    const activeReferences = useMemo(() => references.filter((item) => item.active), [references]);
    const candidates = useMemo(() => {
        if (!mention) return [];
        const query = mention.query.trim().toLowerCase();
        if (!query) return activeReferences;
        return activeReferences.filter((item) => `${item.label} ${item.title} ${item.kind} ${item.text || ""}`.toLowerCase().includes(query));
    }, [activeReferences, mention]);
    const activeLabels = useMemo(() => (highlightLabels ? Array.from(new Set(references.filter((item) => item.active).flatMap((item) => [`@${item.label}`, item.label]))).sort((a, b) => b.length - a.length) : []), [highlightLabels, references]);

    const updateValue = (next: string, selectionStart?: number) => {
        onChange(next);
        if (typeof selectionStart !== "number") return;
        requestAnimationFrame(() => {
            textareaRef.current?.focus();
            textareaRef.current?.setSelectionRange(selectionStart, selectionStart);
        });
    };

    const closeMention = () => {
        setMention(null);
        setActiveIndex(0);
    };

    /**
     * 光标前那段待补全的 @xxx。
     *
     * 不要求 @ 前面是行首或空格——中文提示词本来就不带空格，"把@" 也得能唤起菜单。
     * 查询允许带空格，否则 "Image 1" 这种标签打到中间那个空格菜单就没了；但带空格的查询只在
     * 它仍是某个标签的前缀时才保留，不然正常写句子会一直把菜单挂着，回车就变成插入引用而不是提交。
     */
    const syncMention = (nextValue: string, cursor: number) => {
        const match = /@([^@\n]{0,24})$/.exec(nextValue.slice(0, cursor));
        const query = match?.[1] || "";
        const spacedQueryFitsLabel = !/\s/.test(query) || references.some((item) => item.active && item.label.toLowerCase().startsWith(query.toLowerCase()));
        if (!match || !spacedQueryFitsLabel || !references.some((item) => item.active)) {
            closeMention();
            return;
        }
        setMention({ start: cursor - query.length - 1, query });
        setActiveIndex(0);
    };

    const insertReference = (reference: CanvasResourceReference) => {
        if (!mention) return;
        const textarea = textareaRef.current;
        const end = textarea?.selectionStart ?? value.length;
        const insertText = `@${reference.label} `;
        const next = `${value.slice(0, mention.start)}${insertText}${value.slice(end)}`;
        closeMention();
        updateValue(next, mention.start + insertText.length);
    };

    const insertReferenceAtCursor = (reference: CanvasResourceReference) => {
        const textarea = textareaRef.current;
        const start = textarea?.selectionStart ?? value.length;
        const end = textarea?.selectionEnd ?? start;
        const prefix = start > 0 && !/\s$/.test(value.slice(0, start)) ? " " : "";
        const insertText = `${prefix}@${reference.label} `;
        const next = `${value.slice(0, start)}${insertText}${value.slice(end)}`;
        closeMention();
        updateValue(next, start + insertText.length);
    };

    const syncOverlayScroll = () => {
        if (!overlayRef.current || !textareaRef.current) return;
        overlayRef.current.scrollTop = textareaRef.current.scrollTop;
        overlayRef.current.scrollLeft = textareaRef.current.scrollLeft;
    };

    const updateSelectionState = () => {
        const textarea = textareaRef.current;
        setHasSelection(Boolean(textarea && textarea.selectionStart !== textarea.selectionEnd));
    };

    const showOverlay = Boolean(activeLabels.length && !hasSelection);
    const mergedStyle = {
        ...style,
        color: showOverlay ? "transparent" : style?.color,
        caretColor: style?.color || theme.node.text,
        cursor: "text",
        ...(showOverlay ? { background: "transparent", backgroundColor: "transparent" } : {}),
    } as CSSProperties;
    const menu = mention && candidates.length && textareaRef.current ? <MentionMenu textarea={textareaRef.current} references={candidates} activeIndex={Math.min(activeIndex, candidates.length - 1)} theme={theme} onSelect={insertReference} /> : null;

    return (
        <div className={`relative flex h-full w-full flex-col ${containerClassName || ""}`}>
            {showReferenceTray && activeReferences.length ? <ReferenceTray references={activeReferences} theme={theme} onSelect={insertReferenceAtCursor} /> : null}
            <div className="relative min-h-0 flex-1">
                {showOverlay ? (
                    <div ref={overlayRef} className={`${className || ""} pointer-events-none absolute inset-0 z-0 overflow-hidden whitespace-pre-wrap break-words`} style={{ ...style, color: theme.node.text }}>
                        <MentionHighlightText value={value || props.placeholder?.toString() || ""} labels={activeLabels} placeholder={!value} />
                    </div>
                ) : null}
                <textarea
                    {...props}
                    // 上面那层已经在画 placeholder 了。两层各画一份、换行宽度又不完全一致，叠出来就是残影。
                    placeholder={showOverlay ? undefined : props.placeholder}
                    aria-placeholder={props.placeholder}
                    ref={(node) => {
                        textareaRef.current = node;
                        if (typeof forwardedRef === "function") forwardedRef(node);
                        else if (forwardedRef) forwardedRef.current = node;
                    }}
                    value={value}
                    className={`${className || ""} relative z-10`}
                    style={mergedStyle}
                    onChange={(event) => {
                        const next = event.target.value;
                        onChange(next);
                        syncMention(next, event.target.selectionStart);
                        requestAnimationFrame(() => {
                            syncOverlayScroll();
                            updateSelectionState();
                        });
                    }}
                    onSelect={(event) => {
                        updateSelectionState();
                        props.onSelect?.(event);
                    }}
                    onKeyUp={(event) => {
                        updateSelectionState();
                        props.onKeyUp?.(event);
                    }}
                    onPointerUp={(event) => {
                        updateSelectionState();
                        props.onPointerUp?.(event);
                    }}
                    onKeyDown={(event) => {
                        if (mention && candidates.length) {
                            if (event.key === "ArrowDown") {
                                event.preventDefault();
                                setActiveIndex((index) => (index + 1) % candidates.length);
                                return;
                            }
                            if (event.key === "ArrowUp") {
                                event.preventDefault();
                                setActiveIndex((index) => (index - 1 + candidates.length) % candidates.length);
                                return;
                            }
                            if (event.key === "Enter") {
                                event.preventDefault();
                                insertReference(candidates[Math.min(activeIndex, candidates.length - 1)]);
                                return;
                            }
                            if (event.key === "Escape") {
                                event.preventDefault();
                                closeMention();
                                return;
                            }
                        }
                        if (event.key === "Enter" && onSubmit && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                            event.preventDefault();
                            onSubmit();
                            return;
                        }
                        onKeyDown?.(event);
                    }}
                    onScroll={(event) => {
                        syncOverlayScroll();
                        props.onScroll?.(event);
                    }}
                    onBlur={(event) => {
                        setHasSelection(false);
                        window.setTimeout(closeMention, 120);
                        props.onBlur?.(event);
                    }}
                />
            </div>
            {menu}
        </div>
    );
});

function ReferenceTray({ references, theme, onSelect }: { references: CanvasResourceReference[]; theme: (typeof canvasThemes)[keyof typeof canvasThemes]; onSelect: (reference: CanvasResourceReference) => void }) {
    return (
        <div className="mb-2 flex max-w-full gap-2 overflow-x-auto px-0.5 pb-1">
            {references.map((reference) => (
                <button
                    key={reference.id}
                    type="button"
                    className="group flex min-w-[58px] shrink-0 flex-col items-center gap-1 rounded-xl border px-1.5 py-1.5 text-[10px] leading-none shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                    style={{ background: `${theme.toolbar.panel}cc`, borderColor: theme.toolbar.border, color: theme.node.text }}
                    title={`插入 ${reference.label}`}
                    onPointerDown={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        onSelect(reference);
                    }}
                >
                    <ReferencePreview reference={reference} size="large" />
                    <span className="max-w-16 truncate rounded-md px-1 py-0.5 font-semibold text-[#2f80ff] transition group-hover:bg-[#2f80ff]/12">@{reference.label}</span>
                </button>
            ))}
        </div>
    );
}

function MentionHighlightText({ value, labels, placeholder }: { value: string; labels: string[]; placeholder: boolean }) {
    if (placeholder) return <span className="opacity-45">{value}</span>;
    if (!labels.length) return <>{value}</>;
    const pattern = new RegExp(`(${labels.map(escapeRegExp).join("|")})`, "g");
    return (
        <>
            {value.split(pattern).map((part, index) =>
                labels.includes(part) ? (
                    <span key={`${part}-${index}`} className="rounded-[4px] bg-[#2f80ff]/16 text-[#2f80ff] outline outline-1 outline-[#2f80ff]/20">
                        {part}
                    </span>
                ) : (
                    <span key={`${part}-${index}`}>{part}</span>
                ),
            )}
        </>
    );
}

function MentionMenu({
    textarea,
    references,
    activeIndex,
    theme,
    onSelect,
}: {
    textarea: HTMLTextAreaElement;
    references: CanvasResourceReference[];
    activeIndex: number;
    theme: (typeof canvasThemes)[keyof typeof canvasThemes];
    onSelect: (reference: CanvasResourceReference) => void;
}) {
    const selectedRef = useRef(false);
    const rect = textarea.getBoundingClientRect();
    const boundary = textarea.closest(".ant-modal-content")?.getBoundingClientRect() || { left: 8, top: 8, right: window.innerWidth - 8, bottom: window.innerHeight - 8 };
    const menuWidth = 256;
    const maxMenuHeight = 224;
    const gap = 6;
    const left = clamp(rect.left, boundary.left + 8, boundary.right - menuWidth - 8);
    const showAbove = rect.bottom + gap + maxMenuHeight > boundary.bottom && rect.top - gap - maxMenuHeight >= boundary.top;
    const top = clamp(showAbove ? rect.top - gap - maxMenuHeight : rect.bottom + gap, boundary.top + 8, boundary.bottom - maxMenuHeight - 8);

    const stopCanvasInteraction = (event: PointerEvent | MouseEvent) => {
        event.stopPropagation();
    };
    const selectReference = (reference: CanvasResourceReference) => {
        if (selectedRef.current) return;
        selectedRef.current = true;
        onSelect(reference);
    };

    return createPortal(
        <div
            data-canvas-resource-mention-menu="true"
            className="fixed z-[120] max-h-56 w-64 overflow-y-auto rounded-xl border p-1 shadow-2xl backdrop-blur-md"
            style={{ left, top, background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.node.text }}
            onPointerDown={stopCanvasInteraction}
            onMouseDown={stopCanvasInteraction}
            onClick={(event) => event.stopPropagation()}
        >
            {references.map((reference, index) => (
                <button
                    key={reference.id}
                    type="button"
                    className="flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition"
                    style={{ background: index === activeIndex ? theme.toolbar.activeBg : "transparent", color: index === activeIndex ? theme.toolbar.activeText : theme.node.text }}
                    onPointerDown={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        selectReference(reference);
                    }}
                    onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        selectReference(reference);
                    }}
                >
                    <ReferencePreview reference={reference} />
                    <span className="min-w-0 flex-1">
                        <span className="block font-medium">{reference.label}</span>
                        <span className="block truncate opacity-65">{reference.text || reference.title}</span>
                    </span>
                </button>
            ))}
        </div>,
        document.body,
    );
}

function ReferencePreview({ reference, size = "normal" }: { reference: CanvasResourceReference; size?: "normal" | "large" }) {
    const sizeClass = size === "large" ? "size-11 rounded-xl" : "size-9 rounded-md";
    if (reference.kind === "image" && reference.previewUrl) return <img src={reference.previewUrl} alt="" className={`${sizeClass} object-cover ring-1 ring-white/10`} />;
    if (reference.kind === "video" && reference.previewUrl) return <video src={reference.previewUrl} className={`${sizeClass} bg-black object-cover ring-1 ring-white/10`} muted preload="metadata" />;
    const Icon = reference.kind === "audio" ? Music2 : reference.kind === "video" ? Video : reference.kind === "image" ? ImageIcon : FileText;
    return (
        <span className={`grid ${sizeClass} shrink-0 place-items-center bg-black/10 ring-1 ring-white/10`}>
            <Icon className="size-4" />
        </span>
    );
}

function clamp(value: number, min: number, max: number) {
    if (max < min) return min;
    return Math.min(Math.max(value, min), max);
}

function escapeRegExp(value: string) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
