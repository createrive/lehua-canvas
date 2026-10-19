import { App, Button, Input, Modal, Table } from "antd";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { Copy } from "lucide-react";
import { useState } from "react";

import { useCopyText } from "@/hooks/use-copy-text";
import { demoCanvasQueryKey } from "@/lib/canvas/demo-canvas";
import { formatBytes } from "@/lib/image-utils";
import { deleteDemoSettings, fetchDemoSettings, saveDemoSettings, type DemoSettings } from "@/services/api/auth";
import { deleteDemoCanvas, fetchDemoCanvas } from "@/services/api/image-sync";
import { DEMO_CONFIG_KEYS, useConfigStore, type DemoConfig } from "@/stores/use-config-store";

const demoQueryKey = ["admin", "demo"];

export function DemoAccountCard() {
    const { message, modal } = App.useApp();
    const queryClient = useQueryClient();
    const copyText = useCopyText();
    const config = useConfigStore((state) => state.config);
    const [open, setOpen] = useState(false);
    const [keys, setKeys] = useState<Record<string, string>>({});
    const demoQuery = useQuery({ queryKey: demoQueryKey, queryFn: fetchDemoSettings });
    const demo = demoQuery.data;
    const canvasQuery = useQuery({ queryKey: demoCanvasQueryKey, queryFn: fetchDemoCanvas });
    const canvas = canvasQuery.data;
    const link = demo ? `${window.location.origin}/demo/${demo.token}` : "";

    const mutation = useMutation({
        mutationFn: ({ run }: { run: () => Promise<unknown>; done: string }) => run(),
        onSuccess: async (_, { done }) => {
            message.success(done);
            setOpen(false);
            setKeys({});
            await queryClient.invalidateQueries({ queryKey: demoQueryKey });
        },
        onError: (error: Error) => message.error(error.message),
    });

    // 照搬本机的渠道和模型选择；Key 没填时，保存过的让服务端沿用上次的，没保存过的用本机这条渠道的。
    const saveChannels = () => {
        const channels = config.channels.map((channel) => ({ ...channel, apiKey: keys[channel.id]?.trim() || (savedChannel(demo, channel.id)?.hasKey ? "" : channel.apiKey) }));
        const demoConfig = { ...Object.fromEntries(DEMO_CONFIG_KEYS.map((key) => [key, config[key]])), channels } as DemoConfig;
        mutation.mutate({ run: () => saveDemoSettings({ config: demoConfig }), done: demo ? "体验渠道已更新" : "体验账号已开通" });
    };

    return (
        <section className="mt-12">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h2 className="text-lg font-semibold tracking-tight">体验账号</h2>
                    <p className="mt-2 text-sm leading-6 text-stone-500 dark:text-stone-400">给作品演示用：打开体验链接就自动登录，渠道和模型照搬你本机的配置。Key 只存在服务端，体验账号的请求由本站代发，浏览器里看不到；体验账号不同步生图记录。</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {demo ? (
                        <>
                            <Button
                                onClick={() =>
                                    modal.confirm({
                                        title: "换一个体验链接？",
                                        content: "旧链接立刻失效，已经用旧链接登录的设备也会被退出。",
                                        okText: "换新链接",
                                        cancelText: "取消",
                                        onOk: () => mutation.mutateAsync({ run: () => saveDemoSettings({ rotate: true }), done: "已换新链接" }),
                                    })
                                }
                            >
                                换新链接
                            </Button>
                            <Button
                                danger
                                onClick={() =>
                                    modal.confirm({
                                        title: "停用体验账号？",
                                        content: "链接失效、已登录的体验设备被退出，服务端保存的体验 Key 一并删除。",
                                        okText: "停用",
                                        okButtonProps: { danger: true },
                                        cancelText: "取消",
                                        onOk: () => mutation.mutateAsync({ run: deleteDemoSettings, done: "体验账号已停用" }),
                                    })
                                }
                            >
                                停用
                            </Button>
                        </>
                    ) : null}
                    <Button type="primary" disabled={demoQuery.isPending} onClick={() => setOpen(true)}>
                        {demo ? "更新渠道" : "开通体验账号"}
                    </Button>
                </div>
            </div>

            {demoQuery.isError ? <p className="mb-4 text-sm text-red-500">{(demoQuery.error as Error).message}</p> : null}

            {demo ? (
                <>
                    <div className="mb-4 flex gap-2">
                        <Input readOnly value={link} />
                        <Button icon={<Copy className="size-4" />} onClick={() => copyText(link, "体验链接已复制")}>
                            复制
                        </Button>
                    </div>
                    <Table
                        rowKey="id"
                        size="middle"
                        pagination={false}
                        dataSource={demo.channels}
                        columns={[
                            { title: "渠道", dataIndex: "name", render: (name: string) => <span className="font-medium">{name}</span> },
                            { title: "Base URL", dataIndex: "baseUrl" },
                            { title: "模型", dataIndex: "models", width: 90, render: (models: string[]) => `${models.length} 个` },
                        ]}
                    />
                    <p className="mt-3 text-xs text-stone-500 dark:text-stone-400">更新于 {dayjs(demo.updatedAt).format("YYYY-MM-DD HH:mm")}。本机的渠道或模型改了之后，点「更新渠道」同步过去。</p>
                    {canvasQuery.isSuccess ? (
                        <p className="mt-1 text-xs leading-6 text-stone-500 dark:text-stone-400">
                            {canvas ? (
                                <>
                                    示例画布「{canvas.title}」：{canvas.images.length} 张图约 {formatBytes(canvas.bytes)}，更新于 {dayjs(canvas.updatedAt).format("YYYY-MM-DD HH:mm")}，访客打开体验链接直接进入这份画布。到画布左上角菜单里更新，或
                                    <Button type="link" size="small" className="!px-1" onClick={() => mutation.mutate({ run: deleteDemoCanvas, done: "已取消体验示例画布" })}>
                                        取消示例画布
                                    </Button>
                                </>
                            ) : (
                                "还没有示例画布：在画布左上角菜单里点「设为体验示例画布」，访客打开体验链接就直接进入它。"
                            )}
                        </p>
                    ) : null}
                </>
            ) : demoQuery.isSuccess ? (
                <p className="text-sm text-stone-500 dark:text-stone-400">还没有开通。</p>
            ) : null}

            <Modal title="体验渠道" open={open} onCancel={() => setOpen(false)} onOk={saveChannels} okText="保存" cancelText="取消" confirmLoading={mutation.isPending} destroyOnHidden>
                <p className="mb-4 text-sm leading-6 text-stone-500 dark:text-stone-400">
                    照搬本机的 {config.channels.length} 条渠道和各类模型的可选列表。每条渠道填一把体验专用的 Key；留空时，保存过的沿用上次的 Key，没保存过的沿用本机这条渠道的 Key（不受体验额度限制）；本机也没有 Key 的渠道不会带过去。
                </p>
                <div className="flex flex-col gap-4">
                    {config.channels.map((channel) => (
                        <div key={channel.id}>
                            <div className="mb-1 text-sm">
                                <span className="font-medium">{channel.name}</span>
                                <span className="ml-2 text-xs text-stone-500 dark:text-stone-400">
                                    {channel.baseUrl} · {channel.models.length} 个模型
                                </span>
                            </div>
                            <Input.Password
                                autoComplete="new-password"
                                placeholder={savedChannel(demo, channel.id)?.hasKey ? "已保存，留空沿用上次的 Key" : "体验专用 Key，留空沿用本机的 Key"}
                                value={keys[channel.id] || ""}
                                onChange={(event) => setKeys((current) => ({ ...current, [channel.id]: event.target.value }))}
                            />
                        </div>
                    ))}
                </div>
            </Modal>
        </section>
    );
}

function savedChannel(demo: DemoSettings | null | undefined, id: string) {
    return demo?.channels.find((channel) => channel.id === id);
}
