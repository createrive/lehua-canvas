import axios from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createEditTask, createGenerationTask, imageRequestBatches, imageResultSlotCount, supportsMaskEdit } from "@/services/api/image";
import { buildApiUrl, defaultConfig, type AiConfig } from "@/stores/use-config-store";

const MODELS = ["gpt-image-2", "gpt-image-2.5-flare", "gemini-nano-banana-2.1", "midjourney"];
const channel = (id: string, baseUrl: string, apiFormat: "openai" | "gemini" = "openai") => ({ id, name: id, baseUrl, apiKey: `key-${id}`, apiFormat, models: MODELS });
const channels = [channel("cy", "https://api.cangyuansuanli.cn/v1"), channel("eaheng", "https://api.eaheng.com"), channel("lx", "https://api.longxiadev.store/v1"), channel("gemini", "https://generativelanguage.googleapis.com", "gemini")];
const config = (model: string, extra: Partial<AiConfig> = {}): AiConfig => ({ ...defaultConfig, channels, model, imageModel: model, size: "16:9", imageResolution: "2K", quality: "high", ...extra });
const references = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `r${index}`, name: `r${index}.png`, type: "image/png", dataUrl: "data:image/png;base64,AA==" }));

// 测试不联网：异步渠道回一个任务编号，同步渠道直接回图片。
const post = vi.spyOn(axios, "post");
vi.spyOn(axios, "get").mockRejectedValue(new Error("测试里不应该发出查询请求"));
vi.mock("localforage", () => {
    const store = { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined };
    return { default: { ...store, createInstance: () => store } };
});

async function send(model: string, extra?: Partial<AiConfig>, prompt = "一座山") {
    const created = await createGenerationTask(config(model, extra), prompt);
    const [url, body] = post.mock.calls[0];
    return { url, body: body as Record<string, unknown>, created };
}

beforeEach(() => {
    post.mockReset().mockImplementation(async (_url, body) => ({ data: (body as { async?: boolean }).async ? { id: "task-1", status: "queued" } : { data: [{ url: "https://img.example/1.png" }] } }));
});
afterEach(() => vi.unstubAllGlobals());

describe("同一个模型名，按渠道发不同的请求", () => {
    it("沧源：异步任务，宽高比和分辨率换算成像素", async () => {
        const { url, body, created } = await send("cy::gpt-image-2");
        expect(url).toBe("https://api.cangyuansuanli.cn/v1/images/generations");
        expect(created).toEqual({ task: { id: "task-1", kind: "generations", model: "cy::gpt-image-2" } });
        expect(body).toMatchObject({ model: "gpt-image-2", n: 1, size: "2560x1440", quality: "high", output_format: "png", async: true, response_format: "url" });
    });

    it("沧源的 gpt-image-2 只有三档画质，更高的回到 high", async () => {
        expect((await send("cy::gpt-image-2", { quality: "max" })).body.quality).toBe("high");
    });

    it("怪兽AI：同步出图，不带异步字段", async () => {
        const { url, body, created } = await send("eaheng::gpt-image-2.5-flare", { quality: "max" });
        expect(created).toMatchObject({ images: [{ dataUrl: "https://img.example/1.png" }] });
        expect(url).toBe("https://api.eaheng.com/v1/images/generations");
        expect(body).toMatchObject({ size: "2560x1440", quality: "max", response_format: "url" });
        expect(body).not.toHaveProperty("async");
    });

    it("龙虾：经本站转发，不带 response_format", async () => {
        const { url, body } = await send("lx::gpt-image-2", { quality: "max" });
        expect(url).toBe("/api/relay/api.longxiadev.store/v1/images/generations");
        expect(body.quality).toBe("max");
        expect(body).not.toHaveProperty("response_format");
    });

    it("nano-banana：发比例和档位，不发背景", async () => {
        const { body } = await send("cy::gemini-nano-banana-2.1", { imageBackground: "transparent" });
        expect(body).toMatchObject({ size: "16:9", quality: "2k" });
        expect(body).not.toHaveProperty("background");
    });

    it("透明背景要同时指定 png，否则没有透明通道", async () => {
        expect((await send("cy::gpt-image-2", { imageBackground: "transparent" })).body).toMatchObject({ background: "transparent", output_format: "png" });
    });
});

describe("Midjourney", () => {
    it("面板选的版本、比例、分辨率写进请求", async () => {
        expect((await send("cy::midjourney", { imageVersion: "9", imageResolution: "4K" })).body).toMatchObject({ version: "9", size: "16:9", resolution: "4k" });
    });

    it("提示词里写了的参数优先，对应字段不再发", async () => {
        const { body } = await send("cy::midjourney", { imageVersion: "9" }, "一座山 --v 7 --ar 3:2");
        expect(body.prompt).toBe("一座山 --v 7 --ar 3:2");
        for (const field of ["version", "size", "resolution", "quality"]) expect(body).not.toHaveProperty(field);
    });

    it("一次出 4 张，V9 的 4K 只出 1 张", () => {
        const v9 = (imageResolution: string): AiConfig => ({ ...config("midjourney"), imageVersion: "9", imageResolution });
        expect(imageResultSlotCount(2, v9("2K"), "")).toBe(8);
        expect(imageResultSlotCount(2, v9("4K"), "")).toBe(2);
        expect(imageRequestBatches(8, v9("2K"), "")).toEqual([
            [0, 1, 2, 3],
            [4, 5, 6, 7],
        ]);
    });
});

describe("发请求之前就拦下的情况", () => {
    it.each([
        ["cy::midjourney", 6, "最多支持 5 张参考图"],
        ["cy::gpt-image-2.5-flare", 10, "最多支持 9 张参考图"],
        ["cy::gemini-nano-banana-2.1", 15, "最多支持 14 张参考图"],
    ])("%s 放 %i 张参考图", async (model, count, message) => {
        await expect(createEditTask(config(model), "改一下", references(count))).rejects.toThrow(message);
        expect(post).not.toHaveBeenCalled();
    });

    it("断网时不发请求", async () => {
        vi.stubGlobal("navigator", { onLine: false });
        await expect(createGenerationTask(config("cy::gpt-image-2"), "一座山")).rejects.toThrow("网络已断开");
        expect(post).not.toHaveBeenCalled();
    });
});

it.each([
    ["cy::gpt-image-2", true],
    ["cy::gpt-image-2.5-flare", false],
    ["cy::gemini-nano-banana-2.1", false],
    ["cy::midjourney", false],
    ["eaheng::gpt-image-2.5-flare", true],
    ["lx::gpt-image-2", true],
    ["gemini::gemini-nano-banana-2.1", false],
])("%s 能不能局部编辑：%s", (model, expected) => {
    expect(supportsMaskEdit(config(model), model)).toBe(expected);
});

it("补全接口地址，已经带版本号的不重复加", () => {
    expect(buildApiUrl("https://api.example.com/", "/models")).toBe("https://api.example.com/v1/models");
    expect(buildApiUrl("https://api.example.com/v1", "/models")).toBe("https://api.example.com/v1/models");
});
