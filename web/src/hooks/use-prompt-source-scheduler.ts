import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { refreshDueSources } from "@/services/api/prompts";
import { usePromptSourceStore } from "@/stores/use-prompt-source-store";

const CHECK_INTERVAL_MS = 60_000;

/** Periodically update only the sources whose last successful refresh is due. */
export function usePromptSourceScheduler() {
    const queryClient = useQueryClient();
    const intervalMinutes = usePromptSourceStore((state) => state.schedule.intervalMinutes);

    useEffect(() => {
        if (!intervalMinutes) return;
        let running = false;
        const tick = async () => {
            if (running) return;
            const { updateSchedule } = usePromptSourceStore.getState();
            running = true;
            try {
                const result = await refreshDueSources(intervalMinutes * 60_000);
                if (!result.results.length) return;
                updateSchedule("lastFetchedAt", new Date().toISOString());
                await Promise.all([
                    queryClient.invalidateQueries({ queryKey: ["prompts"] }),
                    queryClient.invalidateQueries({ queryKey: ["side-panel-prompts"] }),
                    queryClient.invalidateQueries({ queryKey: ["prompt-source-statuses"] }),
                ]);
            } catch {
                // Per-source errors are stored in source state and retried during the next check cycle.
            } finally {
                running = false;
            }
        };
        // The first sweep pulls ~1MB of registry JSON. Wait for idle so it never competes with
        // first paint — the homepage ships its own covers and does not need this to render.
        const idle = window as unknown as { requestIdleCallback?: Window["requestIdleCallback"]; cancelIdleCallback?: Window["cancelIdleCallback"] };
        const start = () => void tick();
        const idleHandle = idle.requestIdleCallback ? idle.requestIdleCallback(start, { timeout: 5000 }) : window.setTimeout(start, 2000);
        const timer = window.setInterval(() => void tick(), CHECK_INTERVAL_MS);
        return () => {
            window.clearInterval(timer);
            if (idle.cancelIdleCallback) idle.cancelIdleCallback(idleHandle as number);
            else window.clearTimeout(idleHandle as number);
        };
    }, [intervalMinutes, queryClient]);
}
