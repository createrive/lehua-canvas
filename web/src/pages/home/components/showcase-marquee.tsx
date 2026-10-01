import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

type Item = { id: string; title: string; prompt: string; image: string; width: number; height: number };

// px/s at rest: the top row drifts right, the bottom row left, at slightly different paces for depth.
const ROWS = [
    { direction: 1, speed: 116 },
    { direction: -1, speed: 98 },
];

/**
 * Two endless rows of covers. Hovering a row eases it to a stop; scrolling the page pushes both rows
 * along (down) or briefly back (up). Frames only run while the rows are on screen.
 */
export function ShowcaseMarquee({ items, onOpen }: { items: Item[]; onOpen: (index: number) => void }) {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const half = Math.ceil(items.length / 2);
    const rows = [items.slice(0, half), items.slice(half)];
    const rootRef = useRef<HTMLDivElement>(null);
    const trackRefs = useRef<(HTMLDivElement | null)[]>([]);
    const hovered = useRef([false, false]);
    const [near, setNear] = useState(false);
    const [active, setActive] = useState<string | null>(null);

    useEffect(() => {
        const root = rootRef.current;
        if (!root) return;
        let visible = false;
        let frame = 0;
        let last = 0;
        let boost = 0;
        let scroller: EventTarget | null = null;
        let lastTop = 0;
        const rowState = ROWS.map(() => ({ offset: 0, factor: 1 }));

        const tick = (now: number) => {
            const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
            last = now;
            boost *= Math.exp(-dt * 2.5);
            rowState.forEach((row, index) => {
                const track = trackRefs.current[index];
                // Each track holds two identical copies; wrapping at one copy's width makes the loop seamless.
                const width = (track?.firstElementChild as HTMLElement | null)?.offsetWidth;
                if (!track || !width) return;
                row.factor += ((hovered.current[index] ? 0 : 1) - row.factor) * (1 - Math.exp(-dt * 5));
                row.offset = (((row.offset + (ROWS[index].speed + boost) * row.factor * dt) % width) + width) % width;
                track.style.transform = `translate3d(${ROWS[index].direction > 0 ? row.offset - width : -row.offset}px, 0, 0)`;
            });
            frame = visible ? requestAnimationFrame(tick) : 0;
        };

        const observer = new IntersectionObserver(
            ([entry]) => {
                visible = entry.isIntersecting;
                if (visible) setNear(true);
                if (visible && !still && !frame) {
                    last = 0;
                    frame = requestAnimationFrame(tick);
                }
            },
            { rootMargin: "300px 0px" },
        );
        observer.observe(root);

        // The page scrolls inside <main>, not the window; scroll events don't bubble, so listen in capture.
        const onScroll = (event: Event) => {
            const target = event.target === document ? document.scrollingElement : (event.target as Element);
            if (!target) return;
            if (target !== scroller) {
                scroller = target;
                lastTop = target.scrollTop;
                return;
            }
            boost = Math.max(-240, Math.min(900, boost + (target.scrollTop - lastTop) * 3));
            lastTop = target.scrollTop;
        };
        if (!still) document.addEventListener("scroll", onScroll, { capture: true, passive: true });

        return () => {
            cancelAnimationFrame(frame);
            observer.disconnect();
            document.removeEventListener("scroll", onScroll, { capture: true });
        };
    }, [still]);

    return (
        <div ref={rootRef} className="flex flex-col gap-4 [mask-image:linear-gradient(to_right,transparent,#000_7%,#000_93%,transparent)]">
            {rows.map((row, rowIndex) => (
                <div
                    key={rowIndex}
                    className={cn("h-[150px] md:h-[190px] xl:h-[220px]", still ? "hide-scrollbar overflow-x-auto" : "overflow-hidden")}
                    onPointerEnter={(event) => {
                        if (event.pointerType === "mouse") hovered.current[rowIndex] = true;
                    }}
                    onPointerLeave={() => {
                        hovered.current[rowIndex] = false;
                        setActive(null);
                    }}
                >
                    <div ref={(element) => void (trackRefs.current[rowIndex] = element)} className="flex h-full w-max will-change-transform">
                        {(still ? [0] : [0, 1]).map((copy) => (
                            <div key={copy} aria-hidden={copy ? true : undefined} className="flex h-full gap-4 pr-4">
                                {row.map((item, itemIndex) => {
                                    const index = rowIndex ? half + itemIndex : itemIndex;
                                    const key = `${copy}-${index}`;
                                    return (
                                        <button
                                            key={key}
                                            type="button"
                                            tabIndex={copy ? -1 : undefined}
                                            onClick={() => onOpen(index)}
                                            onPointerEnter={(event) => event.pointerType === "mouse" && setActive(key)}
                                            className={cn(
                                                "group relative h-full shrink-0 cursor-pointer overflow-hidden rounded-xl bg-stone-100 text-left transition-opacity duration-500 dark:bg-stone-900",
                                                active && active !== key && "opacity-45",
                                            )}
                                            style={{ aspectRatio: `${item.width} / ${item.height}` }}
                                        >
                                            {near ? <img src={item.image} alt={item.title} decoding="async" className="size-full object-cover transition duration-700 group-hover:scale-[1.04]" /> : null}
                                            <div className="absolute inset-x-0 bottom-0 translate-y-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 pt-10 text-white opacity-0 transition duration-300 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
                                                <h3 className="line-clamp-1 text-sm font-medium">{item.title}</h3>
                                                {/* Some registry prompts are templates; show the default instead of the placeholder syntax. */}
                                                <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/75">{item.prompt.replace(/\{argument name="[^"]*" default="([^"]*)"\}/g, "$1")}</p>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        ))}
                    </div>
                </div>
            ))}
        </div>
    );
}
