import { ArrowRight, ChevronDown, Images, Share2, Sparkles, Wand2, Zap } from "lucide-react";
import { useRef, useState } from "react";
import { Image, Tag } from "antd";
import { useNavigate } from "react-router-dom";

import { cn } from "@/lib/utils";
import { HeroOrbit } from "./components/hero-orbit";
import { PromoFilm } from "./components/promo-film";
import showcase from "./showcase-manifest.json";

// Covers ship with the bundle (scripts/build-home-showcase.py), so the hero paints without
// waiting on ~1MB of prompt registry JSON.
const { hero: heroPrompts, wall: promptShowcase } = showcase;

const capabilities = [
    { icon: Zap, title: "无限画布", description: "自由连接创意" },
    { icon: Wand2, title: "AI 生图", description: "激发无限灵感" },
    { icon: Images, title: "素材库", description: "管理你的资源" },
    { icon: Share2, title: "协同创作", description: "与团队一起创造" },
];

export default function IndexPage() {
    const navigate = useNavigate();
    const filmRef = useRef<HTMLElement>(null);
    const [previewIndex, setPreviewIndex] = useState(0);
    const [previewOpen, setPreviewOpen] = useState(false);

    return (
        <main className="relative h-full overflow-y-auto bg-background text-stone-950 dark:text-stone-100">
            <section className="home-hero relative flex min-h-[calc(100dvh-4rem)] flex-col overflow-hidden">
                <div
                    className="pointer-events-none absolute inset-0"
                    style={{ background: "radial-gradient(120% 80% at 70% 30%, rgba(76,58,214,0.28), transparent 60%), radial-gradient(90% 70% at 20% 90%, rgba(217,70,168,0.14), transparent 65%)" }}
                />
                <div className="pointer-events-none absolute inset-0 opacity-40 [background-image:linear-gradient(rgba(255,255,255,.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.04)_1px,transparent_1px)] [background-size:56px_56px]" />

                <div className="relative mx-auto grid w-full max-w-7xl flex-1 items-center gap-8 px-6 py-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-6 lg:py-4">
                    <div>
                        <span className="inline-flex items-center gap-2 rounded-full border border-violet-400/40 bg-violet-500/10 px-3.5 py-1.5 text-xs text-violet-200">
                            <Sparkles className="size-3.5" />
                            AI 创作，无限可能
                        </span>

                        <h1 className="mt-5 text-5xl font-semibold tracking-tight sm:text-6xl xl:text-7xl">
                            <span className="relative inline-block">
                                <span className="home-hero-aurora">无限画布</span>
                                <Sparkles className="home-hero-sparkle absolute -right-8 -top-1 size-6 text-violet-200" />
                            </span>
                        </h1>

                        <p className="mt-4 text-2xl font-medium tracking-[0.12em] xl:text-3xl">
                            让
                            <span className="bg-gradient-to-r from-violet-400 to-fuchsia-400 bg-clip-text text-transparent"> 想象力 </span>
                            突破边界
                        </p>

                        <p className="mt-5 max-w-lg text-sm leading-7 text-[var(--hero-muted)] xl:text-base xl:leading-8">在无限画布中生成、连接和重组图片、文字与图形，让创作从单次生成变成连续推演。</p>

                        <div className="mt-7 flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={() => navigate("/canvas")}
                                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-3 text-sm font-medium text-white shadow-[0_10px_40px_-12px_rgba(124,92,255,0.9)] transition hover:from-violet-500 hover:to-indigo-500"
                            >
                                开始创作
                                <ArrowRight className="size-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => navigate("/image")}
                                className="rounded-xl border border-white/15 bg-white/5 px-6 py-3 text-sm font-medium text-[var(--hero-text)] transition hover:border-white/30 hover:bg-white/10"
                            >
                                生图工作台
                            </button>
                        </div>

                        <div className="mt-9 grid max-w-lg grid-cols-2 gap-x-6 gap-y-4 2xl:flex 2xl:max-w-none 2xl:flex-wrap 2xl:items-center 2xl:gap-x-5">
                            {capabilities.map((item, index) => {
                                const Icon = item.icon;
                                return (
                                    <div key={item.title} className={cn("flex items-center gap-2.5", index ? "2xl:border-l 2xl:border-white/10 2xl:pl-5" : "")}>
                                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/5">
                                            <Icon className="size-4 text-violet-200" />
                                        </span>
                                        <div>
                                            <div className="text-sm font-medium">{item.title}</div>
                                            <div className="text-xs text-[var(--hero-muted)]">{item.description}</div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div className="mx-auto w-full max-w-[340px] lg:max-w-none">
                        <HeroOrbit prompts={heroPrompts} onOpenLibrary={() => navigate("/prompts")} />
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() => filmRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
                    className="relative mx-auto flex shrink-0 items-center gap-2 pb-6 text-xs text-[var(--hero-muted)] transition hover:text-[var(--hero-text)]"
                >
                    <ChevronDown className="size-4" />
                    探索更多可能
                </button>
            </section>

            <section ref={filmRef} className="relative mx-auto max-w-6xl px-6 pt-16">
                <PromoFilm />
            </section>

            <section className="relative mx-auto max-w-6xl px-6 py-16">
                <div className="mb-8 grid gap-4 md:grid-cols-[1fr_auto_1fr] md:items-start">
                    <div />
                    <div className="max-w-2xl text-center">
                        <h2 className="text-3xl font-semibold">沉淀每一次好结果</h2>
                        <p className="mt-3 text-base leading-7 text-stone-500 dark:text-stone-400">收藏稳定出图的提示词、参考风格和结果图片，让下一次创作从已有经验开始。</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => navigate("/prompts")}
                        className="inline-flex items-center gap-1.5 justify-self-center text-sm text-violet-600 transition hover:text-violet-500 md:justify-self-end dark:text-violet-300 dark:hover:text-violet-200"
                    >
                        查看提示词库
                        <ArrowRight className="size-4" />
                    </button>
                </div>
                <div className="grid auto-rows-[210px] gap-4 md:grid-cols-4">
                    {promptShowcase.map((item, index) => (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                                setPreviewIndex(index);
                                setPreviewOpen(true);
                            }}
                            className={cn(
                                "group relative cursor-pointer overflow-hidden rounded-xl border border-stone-200 bg-stone-100 text-left dark:border-stone-800 dark:bg-stone-900",
                                index === 0 && "md:col-span-2 md:row-span-2",
                                index === 3 && "md:col-span-2",
                            )}
                        >
                            <img src={item.image} alt={item.title} loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-4 text-white">
                                <div className="mb-2 flex flex-wrap gap-1.5">
                                    {item.tags.slice(0, 2).map((tag) => (
                                        <Tag key={tag} variant="filled" className="m-0 bg-white/15 text-[11px] text-white backdrop-blur">
                                            {tag}
                                        </Tag>
                                    ))}
                                </div>
                                <h3 className="text-sm font-medium">{item.title}</h3>
                                <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/75">{item.prompt}</p>
                            </div>
                        </button>
                    ))}
                </div>
            </section>

            <Image.PreviewGroup
                preview={{
                    open: previewOpen,
                    current: previewIndex,
                    onOpenChange: setPreviewOpen,
                    onChange: setPreviewIndex,
                }}
            >
                <div className="hidden">
                    {promptShowcase.map((item) => (
                        <Image key={item.id} src={item.image} alt={item.title} />
                    ))}
                </div>
            </Image.PreviewGroup>
        </main>
    );
}
