import { ArrowRight, Brush, ChevronDown, Images, Sparkles, Wand2, Workflow } from "lucide-react";
import { useRef, useState } from "react";
import { Image } from "antd";
import { useNavigate } from "react-router-dom";

import { useSession } from "@/hooks/use-session";
import { HeroOrbit } from "./components/hero-orbit";
import { PromoFilm } from "./components/promo-film";
import { ShowcaseMarquee } from "./components/showcase-marquee";
import showcase from "./showcase-manifest.json";

// Covers ship with the bundle (scripts/build-home-showcase.py), so the hero paints without
// waiting on ~1MB of prompt registry JSON.
const { hero: heroPrompts, wall: promptShowcase } = showcase;

const capabilities = [
    { icon: Workflow, title: "画布创作", description: "节点连线迭代" },
    { icon: Wand2, title: "AI 生图", description: "多款模型可选" },
    { icon: Brush, title: "局部改图", description: "圈哪里改哪里" },
    { icon: Images, title: "素材库", description: "好图随时复用" },
];

export default function IndexPage() {
    const navigate = useNavigate();
    // 体验账号点「开始创作」直接进示例画布；没设示例画布时画布库会落回列表。
    const isDemo = useSession().data?.role === "demo";
    const filmRef = useRef<HTMLElement>(null);
    const [previewIndex, setPreviewIndex] = useState(0);
    const [previewOpen, setPreviewOpen] = useState(false);

    return (
        <main id="home-scroll" className="relative h-full overflow-y-auto bg-background text-stone-950 dark:text-stone-100">
            <section className="home-hero relative flex min-h-dvh flex-col pt-12 overflow-hidden">
                <div
                    className="pointer-events-none absolute inset-0"
                    style={{ background: "radial-gradient(120% 80% at 70% 30%, rgba(76,58,214,0.28), transparent 60%), radial-gradient(90% 70% at 20% 90%, rgba(217,70,168,0.14), transparent 65%)" }}
                />
                <div className="pointer-events-none absolute inset-0 opacity-40 [background-image:linear-gradient(rgba(255,255,255,.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.04)_1px,transparent_1px)] [background-size:56px_56px]" />

                <div className="relative mx-auto grid w-full max-w-7xl flex-1 items-center gap-8 px-6 py-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-6 lg:py-4">
                    <div>
                        <span className="inline-flex items-center gap-2 rounded-full border border-violet-400/40 bg-violet-500/10 px-3.5 py-1.5 text-xs text-violet-200">
                            <Sparkles className="size-3.5" />
                            海报 · PPT 插图 · 汇报配图
                        </span>

                        {/* 容器宽度跟着口号走，标题两端对齐撑满同样的宽度；口号用负右边距抵掉末字后面的字距，右边才对得齐。 */}
                        <div className="mt-5 flex w-fit flex-col">
                            <h1 className="relative text-5xl font-semibold [text-align-last:justify] sm:text-6xl xl:text-7xl">
                                <span className="home-hero-aurora block">乐画</span>
                                <Sparkles className="home-hero-sparkle absolute -right-8 -top-1 size-6 text-violet-200" />
                            </h1>

                            <p className="mt-4 -mr-[0.12em] text-2xl font-medium tracking-[0.12em] xl:text-3xl">
                                把
                                <span className="bg-gradient-to-r from-violet-400 to-fuchsia-400 bg-clip-text text-transparent"> 想法 </span>
                                画出来
                            </p>
                        </div>

                        <p className="mt-5 max-w-lg text-sm leading-7 text-[var(--hero-muted)] xl:text-base xl:leading-8">写一句描述就出图，再把结果摆上画布：对比方案、局部修改、接着迭代，直到满意为止。</p>

                        <div className="mt-7 flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={() => navigate(isDemo ? "/canvas?mode=demo" : "/canvas")}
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

                        <div className="mt-9 grid max-w-lg grid-cols-2 gap-x-6 gap-y-4">
                            {capabilities.map((item) => {
                                const Icon = item.icon;
                                return (
                                    <div key={item.title} className="flex items-center gap-2.5">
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

                    {/* 桌面端按窗口高度限住轨道大小，矮屏上「探索更多可能」也留在首屏里。 */}
                    <div className="mx-auto w-full max-w-[340px] lg:max-w-[calc(100dvh-13rem)]">
                        <HeroOrbit prompts={heroPrompts} onOpenLibrary={() => navigate("/prompts")} />
                    </div>
                </div>

                {/* antd 的 reset 不分层，原生 button 上的 margin、字号、颜色类会被它压掉，所以用 self-center 居中，字号和颜色加 !。 */}
                <button
                    type="button"
                    onClick={() => filmRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
                    className="relative flex shrink-0 flex-col items-center gap-1 self-center pb-16 pl-[0.2em] !text-[17px] tracking-[0.2em] !text-[var(--hero-text)] opacity-75 transition hover:opacity-100"
                >
                    探索更多可能
                    <ChevronDown className="size-5 motion-safe:animate-bounce" />
                </button>
            </section>

            <section ref={filmRef} className="relative mx-auto max-w-6xl px-6 pt-16">
                <PromoFilm />
            </section>

            <section className="relative py-16">
                <div className="mx-auto mb-10 grid max-w-6xl gap-4 px-6 md:grid-cols-[1fr_auto_1fr] md:items-start">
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
                <ShowcaseMarquee
                    items={promptShowcase}
                    onOpen={(index) => {
                        setPreviewIndex(index);
                        setPreviewOpen(true);
                    }}
                />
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
