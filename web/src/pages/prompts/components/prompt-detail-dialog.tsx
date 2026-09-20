import { Copy, ExternalLink, FolderPlus } from "lucide-react";
import { Button, Modal, Space, Tag } from "antd";

import { formatPromptDate, type Prompt } from "@/services/api/prompts";
import { PromptImage } from "@/components/prompts/prompt-image";

export function PromptDetailDialog({ prompt, onClose, onCopy, onSaveAsset }: { prompt: Prompt | null; onClose: () => void; onCopy: (prompt: string) => void; onSaveAsset?: (prompt: Prompt) => void }) {
    // A cover often repeats as the first reference image; only show the extras.
    const referenceImages = (prompt?.referenceImageUrls || []).filter((url) => url && url !== prompt?.coverUrl);
    const promptDate = formatPromptDate(prompt?.updatedAt || prompt?.createdAt || "");

    return (
        <>
            <Modal title={prompt?.title} open={Boolean(prompt)} onCancel={onClose} footer={null} width={860}>
                {prompt ? (
                    <>
                        <div className="grid gap-5 md:grid-cols-[300px_minmax(0,1fr)]">
                            <div className="space-y-3">
                                <PromptImage src={prompt.coverUrl} alt={prompt.title} eager className="aspect-[4/3] w-full rounded-lg object-cover" />
                                {referenceImages.length ? (
                                    <div>
                                        <div className="mb-1.5 text-xs text-stone-500 dark:text-stone-400">参考图</div>
                                        <div className="grid grid-cols-3 gap-2">
                                            {referenceImages.map((url) => (
                                                <PromptImage key={url} src={url} alt={`${prompt.title}参考图`} className="aspect-square w-full rounded-md object-cover" />
                                            ))}
                                        </div>
                                    </div>
                                ) : null}
                                {prompt.preview ? <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded-lg bg-stone-100 p-3 text-xs leading-5 text-stone-600 dark:bg-stone-900 dark:text-stone-300">{prompt.preview}</pre> : null}
                            </div>
                            <div className="min-w-0">
                                <div className="flex flex-wrap gap-1.5">
                                    {prompt.tags.map((tag) => (
                                        <Tag key={tag} className="m-0">
                                            {tag}
                                        </Tag>
                                    ))}
                                </div>
                                {prompt.description ? <p className="mt-3 text-sm leading-6 text-stone-600 dark:text-stone-400">{prompt.description}</p> : null}
                                <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-stone-800 dark:text-stone-300">{prompt.prompt}</p>
                                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                                    <span>{prompt.category}</span>
                                    {prompt.author ? <span>{prompt.author}</span> : null}
                                    {promptDate ? <span>{promptDate}</span> : null}
                                    {prompt.imageModel ? <span>{prompt.imageModel}</span> : null}
                                    {prompt.sourceUrl ? (
                                        <a href={prompt.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-stone-800 hover:underline dark:hover:text-stone-200">
                                            原始出处
                                            <ExternalLink className="size-3" />
                                        </a>
                                    ) : null}
                                </div>
                                <Space wrap className="mt-5">
                                    <Button type="primary" icon={<Copy className="size-4" />} onClick={() => onCopy(prompt.prompt)}>
                                        复制提示词
                                    </Button>
                                    {onSaveAsset ? (
                                        <Button icon={<FolderPlus className="size-4" />} onClick={() => onSaveAsset(prompt)}>
                                            加入我的素材
                                        </Button>
                                    ) : null}
                                </Space>
                            </div>
                        </div>
                    </>
                ) : null}
            </Modal>
        </>
    );
}
