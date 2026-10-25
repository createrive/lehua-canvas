import { Menu } from "lucide-react";
import { Link, useLocation } from "react-router-dom";

import { navigationTools, type NavigationToolSlug } from "@/constant/navigation-tools";
import { useConfigStore } from "@/stores/use-config-store";
import { MobileNavDrawer } from "@/components/layout/mobile-nav-drawer";
import { UserStatusActions } from "@/components/layout/user-status-actions";
import { cn } from "@/lib/utils";
import { lazy, Suspense, useEffect, useState } from "react";

/**
 * Mounted on every page but only ever seen on demand, and it drags in antd Form/Tabs/Table plus the
 * prompt-source editors — so it only loads once someone actually opens it.
 */
const AppConfigModal = lazy(() => import("@/components/layout/app-config-modal").then((module) => ({ default: module.AppConfigModal })));

export function AppTopNav() {
    const { pathname } = useLocation();
    const [mobileNavOpen, setMobileNavOpen] = useState(false);
    const isConfigOpen = useConfigStore((state) => state.isConfigOpen);
    const hideHeader = /^\/canvas\/[^/]+/.test(pathname);
    // The homepage hero is dark in both themes, so the header rides on top of it instead of painting a bar.
    const isHome = pathname === "/";
    const [scrolled, setScrolled] = useState(false);
    // 首页往下滚后导航收成居中的悬浮胶囊；首页的滚动在页面自己的 <main> 里，scroll 不冒泡，只能在捕获阶段听。
    const floating = isHome && scrolled;
    const slug = pathname.split("/").filter(Boolean)[0];
    const activeToolSlug = navigationTools.some((tool) => tool.slug === slug) ? (slug as NavigationToolSlug) : undefined;

    useEffect(() => {
        if (!isHome) return;
        const onScroll = (event: Event) => {
            const target = event.target as HTMLElement;
            if (target.id === "home-scroll") setScrolled(target.scrollTop > 24);
        };
        document.addEventListener("scroll", onScroll, true);
        return () => {
            document.removeEventListener("scroll", onScroll, true);
            setScrolled(false);
        };
    }, [isHome]);

    return (
        <>
            {!hideHeader ? (
                <header
                    className={cn(
                        "top-0 z-20 shrink-0 border-b",
                        isHome
                            ? cn("home-nav fixed inset-x-0 transition-[padding,border-color] duration-500", floating ? "border-transparent px-4 pt-3" : "border-white/10")
                            : "sticky border-stone-200 bg-background/90 backdrop-blur-xl dark:border-stone-800",
                    )}
                >
                    <div
                        className={cn(
                            "mx-auto flex h-12 max-w-7xl items-stretch justify-between gap-5 px-6",
                            isHome && "border border-transparent transition-[max-width,border-radius,background-color,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]",
                            floating && "max-w-5xl rounded-full border-white/12 bg-[#0e0c18]/75 shadow-[0_16px_40px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl",
                        )}
                    >
                        <div className="flex min-w-0 items-center">
                            <Link to="/" className="flex h-full shrink-0 items-center gap-2 text-sm font-semibold leading-none tracking-tight text-stone-950 transition hover:text-stone-600 dark:text-stone-100 dark:hover:text-stone-300">
                                <span
                                    className="size-5 shrink-0 bg-current"
                                    style={{
                                        mask: "url(/logo.svg) center / contain no-repeat",
                                        WebkitMask: "url(/logo.svg) center / contain no-repeat",
                                    }}
                                />
                                <span className="text-base font-medium tracking-wider">乐画</span>
                            </Link>

                            <button
                                type="button"
                                className="ml-3 inline-flex size-8 shrink-0 items-center justify-center text-stone-600 transition hover:text-stone-950 md:hidden dark:text-stone-300 dark:hover:text-white"
                                onClick={() => setMobileNavOpen(true)}
                                aria-label="打开导航菜单"
                                title="导航菜单"
                            >
                                <Menu className="size-5" />
                            </button>

                            <nav className="hide-scrollbar ml-8 hidden h-12 min-w-0 items-center gap-7 overflow-x-auto md:flex">
                                {navigationTools.map((tool) => {
                                    const Icon = tool.icon;
                                    const active = tool.slug === activeToolSlug;
                                    return (
                                        <Link
                                            key={tool.slug}
                                            to={`/${tool.slug}`}
                                            aria-current={active ? "page" : undefined}
                                            className={cn(
                                                "relative flex h-12 shrink-0 items-center gap-2 text-sm leading-6 transition after:absolute after:inset-x-0 after:bottom-0 after:h-px",
                                                active
                                                    ? "font-medium text-stone-950 after:bg-stone-950 dark:text-stone-100 dark:after:bg-stone-100"
                                                    : "text-stone-500 after:bg-transparent hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100",
                                            )}
                                        >
                                            <Icon className="size-4" />
                                            <span className="truncate">{tool.label}</span>
                                        </Link>
                                    );
                                })}
                            </nav>
                        </div>

                        <div className="my-auto flex h-8 min-w-0 items-center justify-end gap-2 justify-self-end whitespace-nowrap">
                            <UserStatusActions />
                        </div>
                    </div>
                </header>
            ) : null}

            <MobileNavDrawer open={mobileNavOpen} activeToolSlug={activeToolSlug} onClose={() => setMobileNavOpen(false)} />
            {isConfigOpen ? (
                <Suspense fallback={null}>
                    <AppConfigModal />
                </Suspense>
            ) : null}
        </>
    );
}
