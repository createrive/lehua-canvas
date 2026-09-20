import type { ReferenceImage } from "@/types/image";

/** 标号必须等于 references 下标 + 1：接口的 images[] 只有顺序没有名字，位置是模型唯一能对上的线索。 */
export function imageReferenceLabel(index: number) {
    return `Image ${index + 1}`;
}

export function buildImageReferencePromptText(prompt: string, references: ReferenceImage[]) {
    const text = prompt.trim();
    if (!references.length) return text;
    const labels = references.map((_, index) => `@${imageReferenceLabel(index)}`);
    return `Reference images, in order: ${labels.join(", ")}. Resolve any image reference in the prompt by these labels.\n\n${normalizeImageReferenceMentions(text, references.length)}`;
}

/**
 * 把手打的各种写法统一成 @Image N：Image 1 / image1 / 图片1 都认，带不带 @ 都行。
 *
 * 单次扫描，不按标签逐个替换——那样 Image 1 会被改成 Image 2 再被改成 Image 3。
 * 超出实际张数的编号原样留着，不凭空造一个不存在的引用。
 */
function normalizeImageReferenceMentions(text: string, count: number) {
    return text.replace(/@?(?:image\s*|图片)(\d+)/gi, (match, digits) => {
        const index = Number(digits);
        return index >= 1 && index <= count ? `@${imageReferenceLabel(index - 1)}` : match;
    });
}
