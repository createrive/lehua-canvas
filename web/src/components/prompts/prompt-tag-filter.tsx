import { useMemo, useState } from "react";
import { Tag } from "antd";
import { ChevronDown, ChevronUp } from "lucide-react";

import { ALL_PROMPTS_OPTION } from "@/services/api/prompts";
import { cn } from "@/lib/utils";

const COLLAPSED_TAG_COUNT = 24;

/** Tags arrive frequency-ranked and run into the hundreds, so only the head is shown until expanded. */
export function PromptTagFilter({ tags, selectedTags, onToggle }: { tags: string[]; selectedTags: string[]; onToggle: (tag: string) => void }) {
    const [expanded, setExpanded] = useState(false);
    const visibleTags = useMemo(() => {
        if (expanded || tags.length <= COLLAPSED_TAG_COUNT) return tags;
        const head = tags.slice(0, COLLAPSED_TAG_COUNT);
        // Keep an active tag reachable even when it ranks below the cut.
        return [...head, ...selectedTags.filter((tag) => !head.includes(tag))];
    }, [expanded, tags, selectedTags]);

    return (
        <div className="flex flex-wrap items-center gap-2">
            {visibleTags.map((tag) => {
                const checked = tag === ALL_PROMPTS_OPTION ? selectedTags.length === 0 : selectedTags.includes(tag);
                return (
                    <Tag.CheckableTag key={tag} checked={checked} className={cn("prompt-filter-tag", checked && "is-active")} onChange={() => onToggle(tag)}>
                        {tag}
                    </Tag.CheckableTag>
                );
            })}
            {tags.length > COLLAPSED_TAG_COUNT ? (
                <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded-md px-2 py-[5px] text-sm leading-none text-stone-500 transition hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                    onClick={() => setExpanded((value) => !value)}
                >
                    {expanded ? "收起" : `展开全部 ${tags.length - 1} 个标签`}
                    {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                </button>
            ) : null}
        </div>
    );
}
