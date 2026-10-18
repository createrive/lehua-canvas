import { deleteDemo, findDemo, json, now, saveDemo } from "../../../functions-shared/auth.js";
import { failed, guardAdmin } from "../../../functions-shared/admin.js";

const MODEL_LISTS = ["imageModels", "videoModels", "textModels", "audioModels"];
const MODEL_FIELDS = ["model", "imageModel", "videoModel", "textModel", "audioModel"];

// 管理员看到的体验配置：Key 只告诉有没有，不回传。
export async function onRequestGet(context) {
    const guard = guardAdmin(context);
    if (guard.error) return guard.error;
    try {
        const demo = await findDemo(context.env);
        if (!demo) return json({ demo: null });
        const channels = demo.config.channels.map(({ apiKey, ...channel }) => ({ ...channel, hasKey: Boolean(apiKey) }));
        return json({ demo: { token: demo.token, updatedAt: demo.updatedAt, channels } });
    } catch (error) {
        return failed(error);
    }
}

// body.config：管理员本机的渠道和模型选择，Key 留空就沿用上次保存的，仍然没有 Key 的渠道不带过去；
// body.rotate：换一个体验链接。
// 第一次保存或换链接时生成新口令，旧链接和已经登录的体验会话随即失效。
export async function onRequestPut(context) {
    const guard = guardAdmin(context);
    if (guard.error) return guard.error;
    const { env, request } = context;

    let body;
    try {
        body = await request.json();
    } catch {
        return json({ error: "请求格式错误" }, 400);
    }

    try {
        const saved = await findDemo(env);
        const config = body?.config ? normalizeConfig(body.config, saved?.config) : saved?.config;
        if (!config) return json({ error: "体验渠道配置无效" }, 400);
        if (!config.channels.length) return json({ error: "没有可用的渠道：每条渠道都没有 Key" }, 400);
        const rotate = !saved || body?.rotate === true;
        await saveDemo(env, { token: rotate ? crypto.randomUUID().replace(/-/g, "") : saved.token, config, tokenChangedAt: rotate ? now() : saved.tokenChangedAt });
        return json({ ok: true });
    } catch (error) {
        return failed(error);
    }
}

export async function onRequestDelete(context) {
    const guard = guardAdmin(context);
    if (guard.error) return guard.error;
    try {
        await deleteDemo(context.env);
        return json({ ok: true });
    } catch (error) {
        return failed(error);
    }
}

function normalizeConfig(config, saved) {
    if (!Array.isArray(config?.channels) || !config.channels.length) return null;
    const channels = [];
    for (const channel of config.channels) {
        const baseUrl = String(channel?.baseUrl || "").trim();
        if (!channel?.id || !/^https?:\/\/[^/]+/i.test(baseUrl)) return null;
        const previous = saved?.channels.find((item) => item.id === channel.id);
        channels.push({
            id: String(channel.id),
            name: String(channel.name || ""),
            baseUrl,
            apiFormat: channel.apiFormat === "gemini" ? "gemini" : "openai",
            models: Array.isArray(channel.models) ? channel.models.map(String) : [],
            apiKey: String(channel.apiKey || "").trim() || previous?.apiKey || "",
        });
    }
    const usable = channels.filter((channel) => channel.apiKey);
    // 模型值是 `渠道id::模型名`，指向被去掉的渠道的要一起去掉，否则前端会把它落到第一条渠道上请求。
    const ids = new Set(usable.map((channel) => channel.id));
    const valid = (value) => ids.has(String(value).split("::")[0]);
    return {
        ...Object.fromEntries(MODEL_LISTS.map((key) => [key, Array.isArray(config[key]) ? config[key].map(String).filter(valid) : []])),
        ...Object.fromEntries(MODEL_FIELDS.map((key) => [key, valid(config[key] || "") ? String(config[key]) : ""])),
        channels: usable,
    };
}
