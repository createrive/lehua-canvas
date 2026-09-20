import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { CSSProperties, TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";

import { BROKEN_IMAGE_MENTION } from "@/lib/image-reference-mentions";

export type ImageReferenceMention = { id: string; label: string; previewUrl?: string; name?: string };
export type ImageReferenceMentionHandle = { insertLabel: (label: string) => void };

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & {
    value: string;
    references: ImageReferenceMention[];
    onChange: (value: string) => void;
};

/**
 * 光标前那段待补全的 @xxx。
 *
 * 不要求 @ 前面是空格或行首——中文提示词里本来就不带空格，"把@" 也得能唤起菜单。
 * 查询本身允许空格，因为标签自己就带一个（"Image 1"）。真正决定菜单关不关的是下面的前缀匹配：
 * 一旦不再是任何标签的前缀，候选为空，菜单自己就没了，邮箱地址之类也就不会误触发。
 */
const MENTION_QUERY = /@([^@\n]{0,24})$/;
const FIELD_CLASS = "w-full resize-none rounded-lg border border-stone-300 px-3 py-2 text-sm leading-6 outline-none transition-colors focus:border-stone-500 dark:border-stone-700 dark:focus:border-stone-500";

export const ImageReferenceMentionTextarea = forwardRef<ImageReferenceMentionHandle, Props>(function ImageReferenceMentionTextarea({ value, references, onChange, className, style, placeholder, ...props }, forwardedRef) {
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const overlayRef = useRef<HTMLDivElement | null>(null);
    const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
    const [activeIndex, setActiveIndex] = useState(0);
    const [hasSelection, setHasSelection] = useState(false);

    const candidates = useMemo(() => {
        if (!mention) return [];
        const query = mention.query.toLowerCase();
        if (!query.trim()) return references;
        return references.filter((item) => item.label.toLowerCase().startsWith(query) || (item.name || "").toLowerCase().includes(query.trim()));
    }, [mention, references]);

    // 长的排前面，"@Image 10" 才不会先被 "@Image 1" 截胡。
    const labels = useMemo(() => [...references.map((item) => `@${item.label}`), BROKEN_IMAGE_MENTION].sort((a, b) => b.length - a.length), [references]);

    const closeMention = () => {
        setMention(null);
        setActiveIndex(0);
    };

    const commit = (next: string, caret: number) => {
        onChange(next);
        closeMention();
        requestAnimationFrame(() => {
            textareaRef.current?.focus();
            textareaRef.current?.setSelectionRange(caret, caret);
        });
    };

    const syncMention = (next: string, caret: number) => {
        const match = MENTION_QUERY.exec(next.slice(0, caret));
        if (!match || !references.length) {
            closeMention();
            return;
        }
        setMention({ start: caret - match[1].length - 1, query: match[1] });
        setActiveIndex(0);
    };

    // 替换范围从 mention 自己推算（start 是 @ 的下标，后面跟着 query），不读实时光标：
    // 那两者可能不同步，一旦光标落在别处，slice 会把后半段重复插一遍。
    const replaceMention = (label: string) => {
        if (!mention) return;
        const insert = `@${label} `;
        commit(`${value.slice(0, mention.start)}${insert}${value.slice(mention.start + mention.query.length + 1)}`, mention.start + insert.length);
    };

    const insertLabel = (label: string) => {
        const start = textareaRef.current?.selectionStart ?? value.length;
        const end = textareaRef.current?.selectionEnd ?? start;
        const insert = `${start > 0 && !/\s$/.test(value.slice(0, start)) ? " " : ""}@${label} `;
        commit(`${value.slice(0, start)}${insert}${value.slice(end)}`, start + insert.length);
    };

    useImperativeHandle(forwardedRef, () => ({ insertLabel }));

    const activeCandidate = Math.min(activeIndex, candidates.length - 1);
    const showOverlay = references.length > 0 && !hasSelection;
    const fieldClass = `${FIELD_CLASS} ${className || ""}`;
    // 正文透明、由高亮层来显示，所以光标颜色必须单独给一个实色：currentColor 会跟着一起变透明。
    const mergedStyle: CSSProperties = { ...(style || {}), ...(showOverlay ? { color: "transparent" } : {}) };

    return (
        <div className="relative">
            {showOverlay ? (
                <div ref={overlayRef} className={`${fieldClass} pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words !border-transparent`} aria-hidden>
                    {/* 正文被设成透明由这层来显示，placeholder 也一起没了，所以空值时这层要把它顶上。
                        同时下面会摘掉 textarea 自己的 placeholder：两层各画一份、换行宽度又不完全一致，叠出来就是残影。 */}
                    {value ? <HighlightedText value={value} labels={labels} /> : <span className="opacity-40">{placeholder}</span>}
                </div>
            ) : null}
            <textarea
                {...props}
                ref={textareaRef}
                value={value}
                placeholder={showOverlay ? undefined : placeholder}
                aria-placeholder={placeholder}
                className={`${fieldClass} relative bg-transparent caret-stone-900 dark:caret-stone-100`}
                style={mergedStyle}
                onChange={(event) => {
                    onChange(event.target.value);
                    syncMention(event.target.value, event.target.selectionStart);
                }}
                onSelect={(event) => {
                    const target = event.currentTarget;
                    setHasSelection(target.selectionStart !== target.selectionEnd);
                }}
                onScroll={(event) => {
                    if (overlayRef.current) overlayRef.current.scrollTop = event.currentTarget.scrollTop;
                }}
                onKeyDown={(event) => {
                    if (!mention || !candidates.length) return;
                    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                        event.preventDefault();
                        const step = event.key === "ArrowDown" ? 1 : candidates.length - 1;
                        setActiveIndex((index) => (index + step) % candidates.length);
                        return;
                    }
                    if (event.key === "Enter" || event.key === "Tab") {
                        event.preventDefault();
                        replaceMention(candidates[activeCandidate].label);
                        return;
                    }
                    if (event.key === "Escape") {
                        event.preventDefault();
                        closeMention();
                    }
                }}
                onBlur={() => {
                    setHasSelection(false);
                    window.setTimeout(closeMention, 120);
                }}
            />
            {mention && candidates.length && textareaRef.current ? <MentionMenu textarea={textareaRef.current} candidates={candidates} activeIndex={activeCandidate} onSelect={replaceMention} /> : null}
        </div>
    );
});

/** 提示词面板整个在滚动容器里，菜单挂在原地会被裁掉，所以走 portal 按输入框的位置定位。 */
function MentionMenu({ textarea, candidates, activeIndex, onSelect }: { textarea: HTMLTextAreaElement; candidates: ImageReferenceMention[]; activeIndex: number; onSelect: (label: string) => void }) {
    const rect = textarea.getBoundingClientRect();
    const maxHeight = 224;
    const showAbove = rect.bottom + 4 + maxHeight > window.innerHeight && rect.top - 4 - maxHeight >= 0;
    const style: CSSProperties = {
        left: rect.left,
        width: rect.width,
        maxHeight,
        ...(showAbove ? { top: rect.top - 4 - maxHeight } : { top: rect.bottom + 4 }),
    };
    return createPortal(
        <div className="fixed z-[1100] overflow-y-auto rounded-lg border border-stone-200 bg-white p-1 shadow-lg dark:border-stone-700 dark:bg-stone-900" style={style}>
            {candidates.map((item, index) => (
                <button
                    key={item.id}
                    type="button"
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${index === activeIndex ? "bg-stone-100 dark:bg-stone-800" : ""}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => onSelect(item.label)}
                >
                    {item.previewUrl ? <img src={item.previewUrl} alt="" className="size-8 shrink-0 rounded object-cover" /> : null}
                    <span className="font-medium">{item.label}</span>
                    <span className="min-w-0 flex-1 truncate text-xs text-stone-500">{item.name}</span>
                </button>
            ))}
        </div>,
        document.body,
    );
}

function HighlightedText({ value, labels }: { value: string; labels: string[] }) {
    const pattern = new RegExp(`(${labels.map(escapeRegExp).join("|")})`, "g");
    return (
        <>
            {value.split(pattern).map((part, index) => {
                if (part === BROKEN_IMAGE_MENTION) {
                    return (
                        <span key={index} className="rounded bg-red-500/15 text-red-500 outline outline-1 outline-red-500/25">
                            {part}
                        </span>
                    );
                }
                if (labels.includes(part)) {
                    return (
                        <span key={index} className="rounded bg-blue-500/15 text-blue-500 outline outline-1 outline-blue-500/25">
                            {part}
                        </span>
                    );
                }
                return <span key={index}>{part}</span>;
            })}
        </>
    );
}

function escapeRegExp(value: string) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
