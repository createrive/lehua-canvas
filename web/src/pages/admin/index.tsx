import { App, Button, Form, Input, Modal, Select, Table, Tag } from "antd";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { Plus, RefreshCw } from "lucide-react";
import { useState } from "react";

import { useSession } from "@/hooks/use-session";
import { createManagedUser, deleteManagedUser, fetchManagedUsers, updateManagedUser, type ManagedUser, type SessionRole } from "@/services/api/auth";
import { DemoAccountCard } from "./components/demo-account-card";

type CreateFormValues = { username: string; password: string; role: SessionRole };

const usersQueryKey = ["admin", "users"];

export default function AdminPage() {
    const { message, modal } = App.useApp();
    const queryClient = useQueryClient();
    const { data: session, isPending: sessionPending } = useSession();
    const [createOpen, setCreateOpen] = useState(false);
    const [passwordTarget, setPasswordTarget] = useState<string | null>(null);
    const [createForm] = Form.useForm<CreateFormValues>();
    const [passwordForm] = Form.useForm<{ password: string }>();

    const isAdmin = session?.enabled && session.role === "admin";

    const usersQuery = useQuery({
        queryKey: usersQueryKey,
        queryFn: fetchManagedUsers,
        enabled: Boolean(isAdmin),
    });

    const refresh = () => queryClient.invalidateQueries({ queryKey: usersQueryKey });

    const createMutation = useMutation({
        mutationFn: createManagedUser,
        onSuccess: async () => {
            message.success("用户已创建");
            setCreateOpen(false);
            createForm.resetFields();
            await refresh();
        },
        onError: (error: Error) => message.error(error.message),
    });

    const updateMutation = useMutation({
        mutationFn: ({ username, ...payload }: { username: string } & Parameters<typeof updateManagedUser>[1]) => updateManagedUser(username, payload),
        onSuccess: async () => {
            message.success("已更新");
            setPasswordTarget(null);
            passwordForm.resetFields();
            await refresh();
        },
        onError: (error: Error) => message.error(error.message),
    });

    const deleteMutation = useMutation({
        mutationFn: deleteManagedUser,
        onSuccess: async () => {
            message.success("用户已删除");
            await refresh();
        },
        onError: (error: Error) => message.error(error.message),
    });

    if (sessionPending) return <PageShell>正在校验权限…</PageShell>;
    if (!session?.enabled) return <PageShell>当前部署没有启用登录门禁，用户管理不可用。</PageShell>;
    if (!isAdmin) return <PageShell>只有管理员可以访问用户管理。</PageShell>;

    const columns = [
        {
            title: "用户名",
            dataIndex: "username",
            render: (username: string) => <span className="font-medium">{username}</span>,
        },
        {
            title: "角色",
            dataIndex: "role",
            width: 110,
            render: (role: SessionRole) => (role === "admin" ? <Tag color="blue">管理员</Tag> : <Tag>用户</Tag>),
        },
        {
            title: "状态",
            dataIndex: "status",
            width: 110,
            render: (status: ManagedUser["status"]) => (status === "active" ? <Tag color="green">正常</Tag> : <Tag color="red">已停用</Tag>),
        },
        {
            title: "创建时间",
            dataIndex: "created_at",
            width: 190,
            render: (createdAt: number) => dayjs(createdAt).format("YYYY-MM-DD HH:mm"),
        },
        {
            title: "操作",
            key: "actions",
            width: 240,
            render: (_: unknown, record: ManagedUser) => {
                const isSelf = record.username === session.username;
                return (
                    <div className="flex flex-wrap gap-2">
                        <Button size="small" onClick={() => setPasswordTarget(record.username)}>
                            改密码
                        </Button>
                        <Button size="small" disabled={isSelf} onClick={() => updateMutation.mutate({ username: record.username, status: record.status === "active" ? "suspended" : "active" })}>
                            {record.status === "active" ? "停用" : "恢复"}
                        </Button>
                        <Button
                            size="small"
                            danger
                            disabled={isSelf}
                            onClick={() =>
                                modal.confirm({
                                    title: `删除用户 ${record.username}？`,
                                    content: "删除后该账号会立刻失去访问权限，其浏览器本地的数据不受影响。",
                                    okText: "删除",
                                    okButtonProps: { danger: true },
                                    cancelText: "取消",
                                    onOk: () => deleteMutation.mutateAsync(record.username),
                                })
                            }
                        >
                            删除
                        </Button>
                    </div>
                );
            },
        },
    ];

    return (
        <PageShell>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">用户管理</h1>
                    <p className="mt-2 text-sm leading-6 text-stone-500 dark:text-stone-400">这里只控制谁能进入本站。用户仍需在各自浏览器里配置自己的 API Key，站点不保存任何个人设置。</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button icon={<RefreshCw className="size-4" />} onClick={() => refresh()} loading={usersQuery.isFetching}>
                        刷新
                    </Button>
                    <Button type="primary" icon={<Plus className="size-4" />} onClick={() => setCreateOpen(true)}>
                        新建用户
                    </Button>
                </div>
            </div>

            {usersQuery.isError ? <p className="mb-4 text-sm text-red-500">{(usersQuery.error as Error).message}</p> : null}

            <Table<ManagedUser> rowKey="username" size="middle" columns={columns} dataSource={usersQuery.data || []} loading={usersQuery.isPending} pagination={false} locale={{ emptyText: "还没有用户，点右上角新建一个" }} />

            <DemoAccountCard />

            <Modal title="新建用户" open={createOpen} onCancel={() => setCreateOpen(false)} onOk={() => createForm.submit()} okText="创建" cancelText="取消" confirmLoading={createMutation.isPending} destroyOnHidden>
                <Form form={createForm} layout="vertical" initialValues={{ role: "user" }} onFinish={(values) => createMutation.mutate(values)} className="pt-2">
                    <Form.Item
                        name="username"
                        label="用户名"
                        rules={[
                            { required: true, message: "请输入用户名" },
                            { pattern: /^[a-zA-Z0-9_.@-]{2,32}$/, message: "只能是 2-32 位的字母、数字或 _ . @ -" },
                        ]}
                    >
                        <Input autoComplete="off" placeholder="分配给对方的登录名" />
                    </Form.Item>
                    <Form.Item name="password" label="密码" rules={[{ required: true, min: 6, message: "密码至少 6 位" }]}>
                        <Input.Password autoComplete="new-password" placeholder="至少 6 位，创建后只有管理员能改" />
                    </Form.Item>
                    <Form.Item name="role" label="角色">
                        <Select
                            options={[
                                { value: "user", label: "用户" },
                                { value: "admin", label: "管理员" },
                            ]}
                        />
                    </Form.Item>
                </Form>
            </Modal>

            <Modal
                title={`修改 ${passwordTarget} 的密码`}
                open={Boolean(passwordTarget)}
                onCancel={() => setPasswordTarget(null)}
                onOk={() => passwordForm.submit()}
                okText="保存"
                cancelText="取消"
                confirmLoading={updateMutation.isPending}
                destroyOnHidden
            >
                <Form form={passwordForm} layout="vertical" onFinish={({ password }) => passwordTarget && updateMutation.mutate({ username: passwordTarget, password })} className="pt-2">
                    <Form.Item name="password" label="新密码" rules={[{ required: true, min: 6, message: "密码至少 6 位" }]}>
                        <Input.Password autoComplete="new-password" placeholder="改完后该账号的已登录设备会被强制重新登录" />
                    </Form.Item>
                </Form>
            </Modal>
        </PageShell>
    );
}

function PageShell({ children }: { children: React.ReactNode }) {
    return (
        <main className="h-full overflow-y-auto bg-background text-foreground">
            <div className="mx-auto max-w-5xl px-6 py-10">{children}</div>
        </main>
    );
}
