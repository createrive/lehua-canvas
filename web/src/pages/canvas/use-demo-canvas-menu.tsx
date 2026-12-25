import { useQuery, useQueryClient } from "@tanstack/react-query";
import { App, type MenuProps } from "antd";
import { Presentation, X } from "lucide-react";
import { useParams } from "react-router-dom";

import { useSession } from "@/hooks/use-session";
import { demoCanvasQueryKey, prepareDemoCanvas, publishDemoCanvas } from "@/lib/canvas/demo-canvas";
import { formatBytes } from "@/lib/image-utils";
import { deleteDemoCanvas, fetchDemoCanvas } from "@/services/api/image-sync";
import { useCanvasStore } from "@/stores/canvas/use-canvas-store";

/** 画布菜单里的「设为 / 更新 / 取消体验示例画布」：要把图传上云端，只给开了同步的管理员。 */
export function useDemoCanvasMenu(): NonNullable<MenuProps["items"]> {
    const { message, modal } = App.useApp();
    const queryClient = useQueryClient();
    const { id = "" } = useParams<{ id: string }>();
    const session = useSession().data;
    const enabled = session?.role === "admin" && Boolean(session.sync);
    const demo = useQuery({ queryKey: demoCanvasQueryKey, queryFn: fetchDemoCanvas, enabled }).data;
    if (!enabled) return [];
    const current = demo?.sourceId === id;
    const done = (text: string) => {
        message.success(text);
        return queryClient.invalidateQueries({ queryKey: demoCanvasQueryKey });
    };

    const publish = async () => {
        const project = useCanvasStore.getState().openProject(id);
        if (!project) return;
        const hide = message.loading("正在压缩画布里的图片...", 0);
        const prepared = await prepareDemoCanvas(project)
            .finally(hide)
            .catch((error: Error) => void message.error(error.message));
        if (!prepared) return;
        modal.confirm({
            title: current ? "更新体验示例画布？" : "设为体验示例画布？",
            content: [
                `共 ${prepared.images.length} 张图，压到长边 2560 后约 ${formatBytes(prepared.bytes)}，访客打开体验链接时要下载这些图。`,
                prepared.skippedMedia ? `画布里的 ${prepared.skippedMedia} 个视频、音频不会带过去。` : "",
                demo && !current ? `会替换掉现在的示例画布「${demo.title}」。` : "",
                "画布助手的对话不会发布。",
            ].join(""),
            okText: current ? "更新" : "设为示例",
            cancelText: "取消",
            onOk: () =>
                publishDemoCanvas(project, prepared).then(
                    () => done(current ? "体验示例画布已更新" : "已设为体验示例画布"),
                    (error: Error) => void message.error(error.message),
                ),
        });
    };

    const items: NonNullable<MenuProps["items"]> = [{ type: "divider" }, { key: "demo-canvas", icon: <Presentation className="size-4" />, label: current ? "更新体验示例画布" : "设为体验示例画布", onClick: () => void publish() }];
    if (current)
        items.push({
            key: "demo-canvas-off",
            icon: <X className="size-4" />,
            label: "取消体验示例画布",
            onClick: () =>
                void deleteDemoCanvas().then(
                    () => done("已取消体验示例画布"),
                    (error: Error) => void message.error(error.message),
                ),
        });
    return items;
}
