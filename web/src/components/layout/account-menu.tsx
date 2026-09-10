import type { CSSProperties } from "react";
import { Dropdown } from "antd";
import { LogOut, UserRound, Users } from "lucide-react";
import { Link } from "react-router-dom";

import { useSession } from "@/hooks/use-session";
import { logout } from "@/services/api/auth";

type AccountMenuProps = {
    className?: string;
    style?: CSSProperties;
};

export function AccountMenu({ className, style }: AccountMenuProps) {
    const { data: session } = useSession();

    // 站点没开门禁时不显示任何账号入口。
    if (!session?.enabled) return null;

    const isAdmin = session.role === "admin";

    return (
        <Dropdown
            trigger={["click"]}
            placement="bottomRight"
            menu={{
                items: [
                    { key: "username", label: session.username, disabled: true },
                    { type: "divider" as const },
                    // 标签用 Link，点在文字上也能跳转。
                    ...(isAdmin ? [{ key: "admin", label: <Link to="/admin">用户管理</Link>, icon: <Users className="size-4" /> }] : []),
                    { key: "logout", label: "退出登录", icon: <LogOut className="size-4" /> },
                ],
                onClick: async ({ key }) => {
                    if (key !== "logout") return;
                    await logout();
                    window.location.reload();
                },
            }}
        >
            <button type="button" className={className} style={style} aria-label="账号" title={session.username}>
                <UserRound className="size-4" />
            </button>
        </Dropdown>
    );
}
