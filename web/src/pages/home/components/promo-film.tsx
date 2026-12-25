import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";

import { cn } from "@/lib/utils";
// Only the constants load with the homepage; the film itself is fetched once the section nears the viewport.
import { DURATION, H, W } from "../promo/lib.js";
import showcase from "../showcase-manifest.json";

// Keyed by short name (hero-12, wall-05…) so the film survives the showcase being rebuilt with new content hashes.
const SOURCES = Object.fromEntries([...showcase.hero, ...showcase.wall].map((item) => [item.image.split("/").pop()!.split(".")[0], item.image]));
// With reduced motion the film waits, paused, on its closing frame: the heart, the title and the two of them side by side.
const POSTER = 45.6;

const loadImage = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = src;
    });

/**
 * The homepage film, drawn live from ../promo (a pure function of time, shared with the mp4 export).
 * Assets load only as the section nears the viewport, frames run only while it is on screen and not paused, and the
 * soundtrack downloads on the first unmute; while it plays, the audio clock drives the picture so they stay in sync.
 * The progress fill is written straight to the DOM each frame so playback never re-renders React.
 */
export function PromoFilm() {
    const wrapRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const barRef = useRef<HTMLDivElement>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const api = useRef({ sync: () => {}, seek: (_t: number) => {} });
    const [reduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const posterRef = useRef(reduced);
    const pausedRef = useRef(reduced);
    const [paused, setPaused] = useState(reduced);
    const [sound, setSound] = useState(false);

    useEffect(() => {
        const wrap = wrapRef.current;
        const canvas = canvasRef.current;
        if (!wrap || !canvas) return;
        let render: ((t: number) => void) | null = null;
        let visible = false;
        let clock = reduced ? POSTER : 0;
        let last = 0;
        let frame = 0;
        let disposed = false;

        const show = (t: number) => {
            clock = t;
            render?.(t);
            if (barRef.current) barRef.current.style.width = `${(t / DURATION) * 100}%`;
        };
        const tick = (now: number) => {
            const audio = audioRef.current;
            show(audio && !audio.paused ? audio.currentTime % DURATION : (clock + (now - last) / 1000) % DURATION);
            last = now;
            frame = requestAnimationFrame(tick);
        };
        const sync = () => {
            const playing = visible && !document.hidden && !!render && !pausedRef.current;
            cancelAnimationFrame(frame);
            if (playing) {
                last = performance.now();
                frame = requestAnimationFrame(tick);
            }
            const audio = audioRef.current;
            if (!audio) return;
            if (playing) {
                audio.currentTime = clock;
                void audio.play().catch(() => {});
            } else audio.pause();
        };
        api.current = {
            sync,
            seek: (t) => {
                show(t);
                if (audioRef.current) audioRef.current.currentTime = t;
            },
        };

        const resize = () => {
            const width = Math.min(W, Math.round(wrap.clientWidth * window.devicePixelRatio));
            if (!width || width === canvas.width) return;
            canvas.width = width;
            canvas.height = Math.round((width * H) / W);
            render?.(clock);
        };
        const loader = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting) return;
                loader.disconnect();
                Promise.all([import("../promo/scene.js"), ...Object.entries(SOURCES).map(async ([name, src]) => [name, await loadImage(src)] as const)])
                    .then(([{ createScene }, ...pairs]) => {
                        if (disposed) return;
                        render = createScene(canvas.getContext("2d")!, Object.fromEntries(pairs as [string, HTMLImageElement][]));
                        show(clock);
                        sync();
                    })
                    .catch(() => {});
            },
            { rootMargin: "400px 0px" },
        );
        const watcher = new IntersectionObserver(
            ([entry]) => {
                visible = entry.isIntersecting;
                sync();
            },
            { threshold: 0.3 },
        );
        const sizer = new ResizeObserver(resize);
        loader.observe(wrap);
        watcher.observe(wrap);
        sizer.observe(wrap);
        document.addEventListener("visibilitychange", sync);
        return () => {
            disposed = true;
            cancelAnimationFrame(frame);
            loader.disconnect();
            watcher.disconnect();
            sizer.disconnect();
            document.removeEventListener("visibilitychange", sync);
            audioRef.current?.pause();
        };
    }, [reduced]);

    const togglePlay = () => {
        pausedRef.current = !paused;
        setPaused(!paused);
        // Pressing play on the reduced-motion poster starts the film from the top rather than a second before the end.
        if (paused && posterRef.current) api.current.seek(0);
        posterRef.current = false;
        api.current.sync();
    };
    const toggleSound = () => {
        let audio = audioRef.current;
        if (!audio) {
            audio = audioRef.current = new Audio("/promo/theme.m4a");
            audio.loop = true;
        }
        audio.muted = sound;
        setSound(!sound);
        api.current.sync();
    };
    const seekTo = (event: PointerEvent<HTMLDivElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        posterRef.current = false;
        api.current.seek(Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 0.999) * DURATION);
    };

    return (
        <div ref={wrapRef} className="group relative aspect-video overflow-hidden rounded-2xl border border-stone-200 bg-[#07060d] shadow-[0_30px_80px_-30px_rgba(76,58,214,0.45)] dark:border-stone-800">
            <canvas ref={canvasRef} onClick={togglePlay} className="block h-full w-full cursor-pointer" />
            <div
                className={cn(
                    "absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/70 to-transparent px-3 pb-2.5 pt-10 text-white/85 transition-opacity duration-300 group-hover:opacity-100 [@media(hover:none)]:opacity-100",
                    paused ? "opacity-100" : "opacity-0",
                )}
            >
                <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={paused ? "播放" : "暂停"}
                    title={paused ? "播放" : "暂停"}
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-full transition hover:bg-white/15 hover:text-white"
                >
                    {paused ? <Play className="size-4 fill-current" /> : <Pause className="size-4 fill-current" />}
                </button>
                <div
                    onPointerDown={(event) => {
                        event.currentTarget.setPointerCapture(event.pointerId);
                        seekTo(event);
                    }}
                    onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && seekTo(event)}
                    title="拖动调整进度"
                    className="flex h-6 flex-1 cursor-pointer touch-none items-center"
                >
                    <div className="h-1 w-full overflow-hidden rounded-full bg-white/20">
                        <div ref={barRef} className="h-full w-0 rounded-full bg-gradient-to-r from-violet-400 to-orange-300" />
                    </div>
                </div>
                <button
                    type="button"
                    onClick={toggleSound}
                    aria-label={sound ? "关闭声音" : "打开声音"}
                    title={sound ? "关闭声音" : "打开声音"}
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-full transition hover:bg-white/15 hover:text-white"
                >
                    {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
                </button>
            </div>
        </div>
    );
}
