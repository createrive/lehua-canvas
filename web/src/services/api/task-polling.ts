import axios from "axios";

export type TaskPollState<T> = { status: "pending"; detail?: string } | { status: "completed"; result: T } | { status: "failed"; error: string };
/** 到期不是失败：任务可能只是比我们愿意等的时间慢，句柄还能用，所以交给调用方决定怎么办。 */
export type PollOutcome<T> = { status: "completed"; result: T } | { status: "deadline"; detail?: string };

/** 状态查询只是很小的一段 JSON。绝不能把它用在 /content 这类下载上——axios 的 timeout 是整个请求的上限。 */
export const TASK_POLL_TIMEOUT_MS = 20000;
const MAX_BACKOFF_MS = 30000;
const MIN_MAX_BACKOFF_MS = 10000;
const TRANSIENT_WINDOW_MS = 10 * 60 * 1000;
const NOT_FOUND_GRACE_MS = 30000;

/**
 * 上游任务能挺过去的失败：重试它，而不是让用户为一个已经付过钱、还在生成的结果买单。
 *
 * 判的只是 HTTP 传输层。上游明确报出来的失败状态（含它自己的超时）走的是 TaskPollState.failed，
 * 永远不会到这里——那种要当场结束并显示上游原文，不能被当成网络抖动重试。
 */
export function isTransientRequestError(error: unknown) {
    if (axios.isCancel(error)) return false;
    if (error instanceof DOMException && error.name === "AbortError") return false;
    if (!axios.isAxiosError(error)) return false;
    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT" || error.code === "ERR_NETWORK") return true;
    const status = error.response?.status;
    if (!status) return true; // 压根没有响应：DNS、离线、CORS、连接被重置
    return status >= 500 || status === 408 || status === 429;
}

/**
 * 轮询一个上游任务直到它结束。
 *
 * - 上游说失败 → 立刻抛，用上游的原文，不重试。
 * - 鉴权/参数错这类 4xx → 立刻抛。
 * - 网络抖动、5xx、超时 → 退避重试，连续失败满 10 分钟才放弃。
 * - 离线 → 完全挂起，等 online 事件，这段时间不计进任何计时器。
 * - deadlineMs 算的是"任务保持进行中"的时长，不含我们连问都问不到的那段（blockedMs）。
 */
export async function pollUntilSettled<T>({
    poll,
    intervalMs,
    deadlineMs,
    signal,
}: {
    poll: () => Promise<TaskPollState<T>>;
    intervalMs: number;
    deadlineMs: number;
    signal?: AbortSignal;
}): Promise<PollOutcome<T>> {
    const startedAt = Date.now();
    // 退避上限跟着轮询间隔走，不用一个固定的大数：任务本身可能一分钟就出图了，等 30 秒才去问
    // 一次，出图和看见之间就白白差半分钟。
    const maxBackoffMs = Math.min(MAX_BACKOFF_MS, Math.max(intervalMs * 4, MIN_MAX_BACKOFF_MS));
    let blockedMs = 0;
    let transientSince = 0;
    let failures = 0;
    let detail: string | undefined;
    for (;;) {
        throwIfAborted(signal);
        const offlineMs = await waitForOnline(signal);
        if (offlineMs) {
            // 断网期间我们什么都没问出来，既不该算进 10 分钟放弃窗口，也不该算进任务的等待上限。
            blockedMs += offlineMs;
            transientSince = 0;
            failures = 0;
        }
        let state: TaskPollState<T> | null = null;
        try {
            state = await poll();
        } catch (error) {
            // 刚创建时的 404 是中转站任务索引还没跟上，不是任务不存在。
            const graceful404 = axios.isAxiosError(error) && error.response?.status === 404 && Date.now() - startedAt < NOT_FOUND_GRACE_MS;
            if (!graceful404 && !isTransientRequestError(error)) throw error;
            transientSince ||= Date.now();
            if (Date.now() - transientSince > TRANSIENT_WINDOW_MS) throw new Error("网络中断时间过长，任务可能仍在生成，请恢复网络后重新打开页面查看");
            failures += 1;
        }
        if (state) {
            if (transientSince) {
                blockedMs += Date.now() - transientSince;
                transientSince = 0;
            }
            failures = 0;
            if (state.status === "completed") return state;
            if (state.status === "failed") throw new Error(state.error);
            detail = state.detail || detail;
            if (Date.now() - startedAt - blockedMs > deadlineMs) return { status: "deadline", detail };
        }
        // 第一次重试仍然按正常间隔来，从第二次失败起才翻倍——失败一次就把间隔拉长一倍，
        // 对一次转瞬即逝的抖动来说代价太大。
        const waitMs = failures ? Math.min(intervalMs * 2 ** (failures - 1), maxBackoffMs) : intervalMs;
        // 被 online / 切回前台叫醒说明刚恢复，退避立刻清零，别让用户干等完这一轮。
        if (await waitForNextPoll(waitMs, signal)) failures = 0;
    }
}

export function throwIfAborted(signal?: AbortSignal) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

/** 已知离线时不发注定失败的请求。只信 false：true 在强制门户、VPN、半死的 Wi-Fi 下都会骗人。 */
function waitForOnline(signal?: AbortSignal) {
    if (navigator.onLine !== false) return Promise.resolve(0);
    const startedAt = Date.now();
    return new Promise<number>((resolve, reject) => {
        const done = () => {
            cleanup();
            resolve(Date.now() - startedAt);
        };
        const onAbort = () => {
            cleanup();
            reject(new DOMException("Aborted", "AbortError"));
        };
        const cleanup = () => {
            window.removeEventListener("online", done);
            signal?.removeEventListener("abort", onAbort);
        };
        window.addEventListener("online", done);
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}

/** 等下一次轮询；返回 true 表示是被网络恢复 / 切回前台提前叫醒的，而不是等满了。 */
export function waitForNextPoll(ms: number, signal?: AbortSignal) {
    return new Promise<boolean>((resolve, reject) => {
        if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
        let timer = 0;
        const cleanup = () => {
            window.clearTimeout(timer);
            window.removeEventListener("online", wake);
            document.removeEventListener("visibilitychange", onVisible);
            signal?.removeEventListener("abort", onAbort);
        };
        const settle = (early: boolean) => {
            cleanup();
            resolve(early);
        };
        const wake = () => settle(true);
        const onVisible = () => {
            if (document.visibilityState === "visible") settle(true);
        };
        const onAbort = () => {
            cleanup();
            reject(new DOMException("Aborted", "AbortError"));
        };
        timer = window.setTimeout(() => settle(false), ms);
        window.addEventListener("online", wake);
        document.addEventListener("visibilitychange", onVisible);
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}
