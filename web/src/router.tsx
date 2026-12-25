import { lazy, Suspense } from "react";
import { createBrowserRouter, Outlet } from "react-router-dom";
import { Spin } from "antd";

import UserLayout from "@/layouts/user-layout";
import HomePage from "@/pages/home";

/**
 * The landing page stays in the entry chunk — it is the first thing most visitors see, and a lazy
 * chunk would cost it an extra round trip. Every workbench route splits out, which keeps the canvas
 * engine, the ProComponents tables and the editors off the initial download.
 */
const AdminPage = lazy(() => import("@/pages/admin"));
const AssetsPage = lazy(() => import("@/pages/assets"));
const CanvasPage = lazy(() => import("@/pages/canvas"));
const CanvasProjectPage = lazy(() => import("@/pages/canvas/project"));
const CasePage = lazy(() => import("@/pages/case"));
const GuidePage = lazy(() => import("@/pages/guide"));
const ImagePage = lazy(() => import("@/pages/image"));
const NotFound = lazy(() => import("@/pages/not-found"));
const PromptsPage = lazy(() => import("@/pages/prompts"));
const VideoPage = lazy(() => import("@/pages/video"));

function RouteFallback() {
    return (
        <div className="flex h-full items-center justify-center">
            <Spin />
        </div>
    );
}

function LazyRoutes() {
    return (
        <Suspense fallback={<RouteFallback />}>
            <Outlet />
        </Suspense>
    );
}

export const router = createBrowserRouter([
    {
        element: (
            <UserLayout>
                <LazyRoutes />
            </UserLayout>
        ),
        children: [
            { path: "/", element: <HomePage /> },
            { path: "/image", element: <ImagePage /> },
            { path: "/video", element: <VideoPage /> },
            { path: "/assets", element: <AssetsPage /> },
            { path: "/prompts", element: <PromptsPage /> },
            { path: "/canvas", element: <CanvasPage /> },
            { path: "/canvas/:id", element: <CanvasProjectPage /> },
            { path: "/admin", element: <AdminPage /> },
            { path: "/case", element: <CasePage /> },
            { path: "/guide", element: <GuidePage /> },
        ],
    },
    {
        path: "*",
        element: (
            <Suspense fallback={<RouteFallback />}>
                <NotFound />
            </Suspense>
        ),
    },
]);
