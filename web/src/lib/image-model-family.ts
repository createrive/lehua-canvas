import { modelOptionName } from "@/stores/use-config-store";

export type ImageModelFamilyGroup = { key: string; label: string; models: string[] };

/**
 * 生图模型按系列分组：下拉里先选系列，再选系列下的具体模型。新增一个系列只要在这张表里加一行，
 * 表的顺序就是下拉里的展示顺序。
 *
 * `match` 拿到的是去掉渠道前缀、转小写后的模型名。gpt-image-2 这一行必须把 gpt-image-2.5 排除掉
 * ——后者的名字里含有前者（gpt-image-2.5-flare-2k 之类），否则会被前一行吃掉。
 */
const imageModelFamilies = [
    { key: "gpt-image-2", label: "gpt-image-2", match: (model: string) => model.includes("gpt-image-2") && !model.includes("gpt-image-2.5") },
    { key: "gpt-image-2.5", label: "gpt-image-2.5", match: (model: string) => model.includes("gpt-image-2.5") },
    { key: "nano-banana", label: "nano-banana", match: (model: string) => model.includes("nano-banana") },
    { key: "midjourney", label: "Midjourney", match: (model: string) => model.includes("midjourney") },
];

/** 表里匹配不到的模型（自填的 seedream、flux 等）归到这里，分组不能让它们从列表里消失。 */
const otherImageModelFamily = { key: "other", label: "其他" };

/** 没有选中模型时（或选中的模型已不在可选项里）默认展开的系列。 */
const defaultImageModelFamily = "gpt-image-2";

export function imageModelFamilyKey(model: string) {
    const name = modelOptionName(model).toLowerCase();
    return imageModelFamilies.find((family) => family.match(name))?.key || otherImageModelFamily.key;
}

/** 按上表顺序把可选模型分组，只保留真的有模型的系列，「其他」永远排在最后。 */
export function imageModelFamilyGroups(models: string[]): ImageModelFamilyGroup[] {
    const grouped = new Map<string, string[]>();
    for (const model of models) {
        const key = imageModelFamilyKey(model);
        grouped.set(key, [...(grouped.get(key) || []), model]);
    }
    return [...imageModelFamilies, otherImageModelFamily].filter((family) => grouped.get(family.key)?.length).map((family) => ({ key: family.key, label: family.label, models: grouped.get(family.key) || [] }));
}

/** 当前应该展开哪个系列：跟着选中的模型走；模型为空或不在可选项里时退回默认系列。 */
export function activeImageModelFamily(groups: ImageModelFamilyGroup[], model: string) {
    const owning = model ? groups.find((group) => group.models.includes(model)) : undefined;
    return owning?.key || groups.find((group) => group.key === defaultImageModelFamily)?.key || groups[0]?.key || "";
}
