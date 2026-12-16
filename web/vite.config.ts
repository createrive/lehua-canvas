import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

import { parseChangelog } from "./src/lib/release";

const webDir = dirname(fileURLToPath(import.meta.url));
const localVersion = readFileSync(resolve(webDir, "../VERSION"), "utf8").trim() || "dev";
const localChangelog = readFileSync(resolve(webDir, "../CHANGELOG.md"), "utf8");

/**
 * The app's /api/* endpoints are Cloudflare Pages Functions, so they only exist once deployed. The
 * dev server would otherwise answer them from the SPA fallback — index.html handed back as whatever
 * the caller asked for, which is how a broken image arrives as a 1.2KB "picture" instead of an error.
 *
 * Rather than reimplement them, this runs the real function modules, with the two bits of the
 * Cloudflare runtime they touch stubbed out: the edge cache (a no-op here, dev doesn't need it) and
 * waitUntil. Only the pure-fetch functions are wired up; anything needing real bindings is left to
 * the SPA fallback exactly as before.
 */
const DEV_PAGES_FUNCTIONS = ["image-proxy", "prompt-source"];

function cloudflarePagesFunctions(): Plugin {
    return {
        name: "cloudflare-pages-functions",
        apply: "serve",
        configureServer(server) {
            server.middlewares.use((req, res, next) => {
                const path = (req.originalUrl || req.url || "/").split("?")[0];
                const name = path.startsWith("/api/") ? path.slice("/api/".length) : "";
                if (req.method !== "GET" || !DEV_PAGES_FUNCTIONS.includes(name)) return next();
                void (async () => {
                    try {
                        const globals = globalThis as unknown as { caches?: unknown };
                        globals.caches ??= { default: { match: async () => undefined, put: async () => undefined } };
                        const modulePath = resolve(webDir, "../functions/api", `${name}.js`);
                        const { onRequestGet } = await import(pathToFileURL(modulePath).href);
                        const request = new Request(`http://localhost${req.originalUrl || req.url}`);
                        const response: Response = await onRequestGet({ request, env: {}, params: {}, waitUntil: (promise: Promise<unknown>) => void promise });
                        res.statusCode = response.status;
                        response.headers.forEach((value, key) => {
                            // The body is buffered below, so upstream framing headers no longer apply.
                            if (key !== "content-encoding" && key !== "content-length") res.setHeader(key, value);
                        });
                        res.end(Buffer.from(await response.arrayBuffer()));
                    } catch (error) {
                        res.statusCode = 500;
                        res.end(`Pages Function ${name} failed: ${error instanceof Error ? error.message : String(error)}`);
                    }
                })();
            });
        },
    };
}

export default defineConfig({
    plugins: [react(), cloudflarePagesFunctions()],
    // 龙虾不放行浏览器跨域，线上由 functions/api/relay 代发；本地没有 Pages Functions，由 dev server 直接转发。
    server: {
        proxy: {
            "/api/relay/api.longxiadev.store": { target: "https://api.longxiadev.store", changeOrigin: true, rewrite: (path) => path.slice("/api/relay/api.longxiadev.store".length) },
        },
    },
    resolve: {
        alias: {
            "@": resolve(webDir, "src"),
        },
    },
    define: {
        __APP_VERSION__: JSON.stringify(localVersion),
        __APP_RELEASES__: JSON.stringify(parseChangelog(localChangelog)),
    },
});
