import { describe, expect, it } from "vitest";

import { applyCanvasAgentOps, type CanvasAgentSnapshot } from "@/lib/canvas/canvas-agent-ops";
import { collectStorageKeys } from "@/lib/canvas/canvas-export";
import { nodeSizeFromRatio } from "@/lib/canvas/canvas-node-size";
import { BROKEN_IMAGE_MENTION, remapImageReferenceMentions } from "@/lib/image-reference-mentions";
import { createZip, readZip } from "@/lib/zip";
import { CanvasNodeType } from "@/types/canvas";

const empty: CanvasAgentSnapshot = { projectId: "p1", title: "画布", nodes: [], connections: [], selectedNodeIds: [], viewport: { x: 0, y: 0, k: 1 } };
const flow = applyCanvasAgentOps(empty, [
    { type: "add_node", id: "text", nodeType: CanvasNodeType.Text, metadata: { content: "一座山" } },
    { type: "add_node", id: "config", nodeType: CanvasNodeType.Config },
    { type: "connect_nodes", fromNodeId: "text", toNodeId: "config" },
]);

describe("Agent 操作画布", () => {
    it("添加节点并连线", () => {
        expect(flow.nodes.map((node) => node.id)).toEqual(["text", "config"]);
        expect(flow.nodes[0].metadata?.content).toBe("一座山");
        expect(flow.connections).toHaveLength(1);
        expect(empty.nodes).toEqual([]);
    });

    it("重复的连线和指向不存在节点的连线都忽略", () => {
        const next = applyCanvasAgentOps(flow, [
            { type: "connect_nodes", fromNodeId: "text", toNodeId: "config" },
            { type: "connect_nodes", fromNodeId: "text", toNodeId: "missing" },
        ]);
        expect(next.connections).toHaveLength(1);
    });

    it("删除节点时一起删掉它的连线和选中状态", () => {
        const next = applyCanvasAgentOps(flow, [{ type: "delete_node", id: "config" }]);
        expect(next).toMatchObject({ connections: [], selectedNodeIds: [] });
        expect(next.nodes.map((node) => node.id)).toEqual(["text"]);
    });
});

describe("提示词里的参考图编号", () => {
    it("调换顺序后编号跟着换", () => {
        expect(remapImageReferenceMentions("把 @Image 1 放进 图片2", ["a", "b"], ["b", "a"])).toEqual({ value: "把 @Image 2 放进 @Image 1", broken: 0 });
    });

    it("删掉的图留下占位，不会错指到别的图", () => {
        expect(remapImageReferenceMentions("@Image 1 和 @Image 2", ["a", "b"], ["b"])).toEqual({ value: `${BROKEN_IMAGE_MENTION} 和 @Image 1`, broken: 1 });
    });
});

describe("导出和尺寸", () => {
    it("收集画布里所有图片，重复的只算一次", () => {
        expect(collectStorageKeys({ nodes: [{ metadata: { storageKey: "image:1", mask: { storageKey: "image:2" } } }, { metadata: { storageKey: "image:1" } }] })).toEqual(["image:1", "image:2"]);
    });

    it("打包再解开，内容不变", async () => {
        const files = await readZip(await createZip([{ name: "projects.json", data: "乐画" }]));
        expect(await files.get("projects.json")?.text()).toBe("乐画");
    });

    it("节点按宽高比缩放，太长的图用默认尺寸", () => {
        expect(nodeSizeFromRatio("16:9", 320, 320)).toEqual({ width: 320, height: 180 });
        expect(nodeSizeFromRatio("1024x2048", 320, 320)).toEqual({ width: 160, height: 320 });
        expect(nodeSizeFromRatio("8:1", 320, 240)).toEqual({ width: 320, height: 240 });
    });
});
