import { useEffect } from "react";

/**
 * 生成没结束时拦一下刷新/关闭，并在页面离开前把待写入的状态强制落盘。
 *
 * 两件事必须一起做：同步生图渠道、Gemini、文本流式、语音这些路径天生拿不到任务 ID，刷新就是
 * 白花钱，浏览器那句确认是它们唯一的保护；而能恢复的路径则要保证任务句柄已经写进 IndexedDB。
 * visibilitychange 不能省——移动端和 Safari 上 beforeunload 经常不触发，它会。
 */
export function useUnloadGuard(isBusy: () => boolean, onFlush?: () => void) {
    useEffect(() => {
        const flush = () => onFlush?.();
        const beforeUnload = (event: BeforeUnloadEvent) => {
            onFlush?.();
            if (!isBusy()) return;
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", beforeUnload);
        document.addEventListener("visibilitychange", flush);
        return () => {
            window.removeEventListener("beforeunload", beforeUnload);
            document.removeEventListener("visibilitychange", flush);
        };
    }, [isBusy, onFlush]);
}
