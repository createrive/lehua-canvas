import { imageReferenceLabel } from "@/lib/image-reference-prompt";

/** 正文里的一条图片引用。写法和发请求时的归一化保持同一套：@Image 1 / image1 / 图片1 都算。 */
const MENTION_PATTERN = /@?(?:image\s*|图片)(\d+)/gi;

/** 参考图被删掉后留下的占位符。不含数字，所以既不会被重写，也不会被当成合法编号发出去。 */
export const BROKEN_IMAGE_MENTION = "@Image ?";

/**
 * 参考图增删或排序后，按新顺序重写正文里的编号。
 *
 * 编号必须永远等于参考图在数组里的位置，否则正文指向的图和实际发出去的对不上，
 * 而且错得毫无痕迹。所以托盘一变，正文就得跟着变。
 *
 * 原本就超出张数的编号不是这次操作造成的，原样留着；被删掉那张的引用换成占位符，
 * 让它显眼地断掉，而不是静默顺延到别人身上。
 */
export function remapImageReferenceMentions(text: string, previousIds: string[], nextIds: string[]) {
    const nextIndexById = new Map(nextIds.map((id, index) => [id, index]));
    let broken = 0;
    const value = text.replace(MENTION_PATTERN, (match, digits) => {
        const id = previousIds[Number(digits) - 1];
        if (id === undefined) return match;
        const index = nextIndexById.get(id);
        if (index !== undefined) return `@${imageReferenceLabel(index)}`;
        broken += 1;
        return BROKEN_IMAGE_MENTION;
    });
    return { value, broken };
}
