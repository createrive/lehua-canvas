import type { ReferenceImage } from "@/types/image";

export function imageReferenceLabel(index: number) {
    return `图片${index + 1}`;
}

export function buildImageReferencePromptText(prompt: string, references: ReferenceImage[]) {
    const text = prompt.trim();
    if (!references.length) return text;
    const labels = references.map((_, index) => imageReferenceLabel(index));
    const mentionLabels = labels.map((label) => `@${label}`);
    return `参考图片编号：${mentionLabels.join("、")}。请按这些编号理解提示词中的图片引用。\n\n${normalizeImageReferenceMentions(text, labels)}`;
}

function normalizeImageReferenceMentions(text: string, labels: string[]) {
    return labels
        .slice()
        .sort((a, b) => b.length - a.length)
        .reduce((value, label) => value.replace(new RegExp(`(^|[^@])${escapeRegExp(label)}(?!\\d)`, "g"), `$1@${label}`), text);
}

function escapeRegExp(value: string) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
