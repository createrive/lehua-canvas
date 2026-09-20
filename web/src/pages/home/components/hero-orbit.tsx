import { ArrowRight } from "lucide-react";
import { useEffect, useRef } from "react";

export type ShowcaseItem = { id: string; title: string; prompt: string; tags: string[]; image: string };

/** Polar placement around the ring. `depth` drives scale, opacity, blur and parallax amplitude together. */
type Slot = { top: string; left: string; width: string; ratio: string; depth: number };

const SLOTS: Slot[] = [
    { top: "6%", left: "30%", width: "17%", ratio: "3 / 4", depth: 0.55 },
    { top: "2%", left: "52%", width: "21%", ratio: "4 / 5", depth: 0.95 },
    { top: "11%", left: "74%", width: "18%", ratio: "3 / 4", depth: 0.8 },
    { top: "18%", left: "11%", width: "13%", ratio: "4 / 3", depth: 0.4 },
    { top: "24%", left: "86%", width: "12%", ratio: "4 / 3", depth: 0.35 },
    { top: "30%", left: "2%", width: "16%", ratio: "3 / 4", depth: 0.7 },
    { top: "34%", left: "63%", width: "22%", ratio: "4 / 3", depth: 1 },
    { top: "40%", left: "24%", width: "15%", ratio: "3 / 4", depth: 0.75 },
    { top: "47%", left: "83%", width: "16%", ratio: "3 / 4", depth: 0.6 },
    { top: "56%", left: "8%", width: "13%", ratio: "1 / 1", depth: 0.45 },
    { top: "62%", left: "70%", width: "17%", ratio: "4 / 3", depth: 0.85 },
    { top: "70%", left: "38%", width: "14%", ratio: "3 / 4", depth: 0.5 },
    { top: "76%", left: "56%", width: "12%", ratio: "4 / 3", depth: 0.35 },
    { top: "80%", left: "20%", width: "11%", ratio: "1 / 1", depth: 0.3 },
];

/** Slots kept below `md`, where the parallax is off and the array has to stay legible. */
const MOBILE_SLOT_INDEXES = [1, 2, 6, 7, 10, 11];

export function HeroOrbit({ prompts, onOpenLibrary }: { prompts: ShowcaseItem[]; onOpenLibrary: () => void }) {
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        if (!window.matchMedia("(hover: hover) and (min-width: 768px)").matches) return;

        let frame = 0;
        let pending: { x: number; y: number } | null = null;
        const apply = () => {
            frame = 0;
            if (!pending) return;
            // Written straight to CSS variables so the parallax never re-renders React.
            container.style.setProperty("--px", pending.x.toFixed(3));
            container.style.setProperty("--py", pending.y.toFixed(3));
            pending = null;
        };
        const onMove = (event: PointerEvent) => {
            const rect = container.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            pending = { x: ((event.clientX - rect.left) / rect.width) * 2 - 1, y: ((event.clientY - rect.top) / rect.height) * 2 - 1 };
            if (!frame) frame = window.requestAnimationFrame(apply);
        };
        const onLeave = () => {
            pending = { x: 0, y: 0 };
            if (!frame) frame = window.requestAnimationFrame(apply);
        };

        container.addEventListener("pointermove", onMove);
        container.addEventListener("pointerleave", onLeave);
        return () => {
            container.removeEventListener("pointermove", onMove);
            container.removeEventListener("pointerleave", onLeave);
            if (frame) window.cancelAnimationFrame(frame);
        };
    }, []);

    // The card shows the prompt body, so prefer a Chinese one on a Chinese landing page.
    const featured = prompts.find((item) => /[一-龥]/.test(item.prompt)) || prompts[0];
    const styleRefs = prompts.filter((item) => item !== featured).slice(0, 3);

    return (
        <div ref={containerRef} className="relative aspect-square w-full [perspective:1200px]">
            <div className="pointer-events-none absolute left-1/2 top-1/2 size-[66%] -translate-x-1/2 -translate-y-1/2 rounded-full home-hero-ring" />
            <div className="pointer-events-none absolute left-1/2 top-1/2 size-[52%] -translate-x-1/2 -translate-y-1/2 rounded-full home-hero-ring-inner" />
            <div
                className="pointer-events-none absolute bottom-[6%] left-1/2 h-[16%] w-[70%] -translate-x-1/2 rounded-[50%] blur-2xl"
                style={{ background: "radial-gradient(ellipse at center, rgba(124,92,255,0.5), transparent 70%)" }}
            />

            {/* Sits above the ring but below the cards, so the figure reads as standing inside the portal. */}
            <img
                src="/hero-figure.webp"
                alt=""
                aria-hidden="true"
                width={412}
                height={1200}
                className="home-hero-figure pointer-events-none absolute bottom-0 left-1/2 h-[62%] w-auto -translate-x-1/2"
            />

            {SLOTS.map((slot, index) => {
                const prompt = prompts[index];
                const hiddenOnMobile = !MOBILE_SLOT_INDEXES.includes(index);
                return (
                    <div
                        key={slot.left + slot.top}
                        className={`home-hero-card pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 ${hiddenOnMobile ? "hidden md:block" : ""}`}
                        style={{ top: slot.top, left: slot.left, width: slot.width, ["--depth" as string]: slot.depth }}
                    >
                        <div className="home-hero-card-float" style={{ ["--dur" as string]: `${6 + (index % 5) * 1.3}s`, ["--delay" as string]: `-${index * 0.7}s` }}>
                            <div
                                className="overflow-hidden rounded-xl border border-white/10 bg-white/5 shadow-[0_18px_50px_-20px_rgba(0,0,0,0.9)]"
                                style={{ aspectRatio: slot.ratio }}
                            >
                                {prompt ? (
                                    <img src={prompt.image} alt={prompt.title} width={480} height={640} loading="eager" decoding="async" fetchPriority={slot.depth >= 0.75 ? "high" : "auto"} className="size-full object-cover" />
                                ) : (
                                    <div className="size-full bg-gradient-to-br from-violet-500/25 via-indigo-500/15 to-transparent" />
                                )}
                            </div>
                        </div>
                    </div>
                );
            })}

            {featured ? (
                <button
                    type="button"
                    onClick={onOpenLibrary}
                    className="absolute right-[3%] top-[30%] z-10 hidden w-[34%] rounded-2xl border border-white/25 bg-[rgba(14,11,28,0.82)] p-3 text-left shadow-[0_18px_50px_-18px_rgba(0,0,0,0.95)] backdrop-blur-xl transition hover:border-violet-400/70 lg:block"
                >
                    <div className="text-[11px] text-[var(--hero-muted)]">提示词</div>
                    <p className="mt-1.5 line-clamp-3 text-xs leading-5 text-[var(--hero-text)]">{featured.prompt}</p>
                    <ArrowRight className="mt-2 size-3.5 text-[var(--hero-muted)]" />
                </button>
            ) : null}

            {styleRefs.length === 3 ? (
                <div className="absolute bottom-[13%] left-[2%] z-10 hidden w-[36%] rounded-2xl border border-white/25 bg-[rgba(14,11,28,0.82)] p-3 shadow-[0_18px_50px_-18px_rgba(0,0,0,0.95)] backdrop-blur-xl lg:block">
                    <div className="mb-2 text-[11px] text-[var(--hero-muted)]">风格参考</div>
                    <div className="flex items-center gap-2">
                        {styleRefs.map((item) => (
                            <img key={item.id} src={item.image} alt={item.title} loading="eager" decoding="async" className="aspect-square w-1/4 rounded-md object-cover" />
                        ))}
                        <span className="text-sm text-[var(--hero-muted)]">···</span>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
