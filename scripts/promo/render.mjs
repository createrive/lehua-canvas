/**
 * Export the homepage promo film (web/src/pages/home/promo) as an mp4 and regenerate its soundtrack.
 *
 * The film is a pure function of time, so this steps it frame by frame in headless Chrome instead of
 * screen-recording it: every frame lands exactly on its timestamp however slow the machine is. The
 * soundtrack is synthesised by music.py against the sound cues each act exports, then written both next
 * to the video and to web/public/promo/theme.m4a, which the homepage plays.
 *
 * Requires Node 20+, a local Chrome, and Python 3 with numpy + scipy. Not part of `npm run build`.
 *
 * Usage (from this folder, after `npm install`):
 *   node render.mjs                                    full 48 s film -> out/promo.mp4, plus theme.m4a
 *   node render.mjs --from 12 --to 24 --out act2.mp4   one stretch only (soundtrack still regenerated)
 *   node render.mjs --stills 3,9.5,40                  still frames at those seconds -> out/stills/
 */
import { chromium } from "playwright-core";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ffmpeg from "ffmpeg-static";
import { SFX, BPM, BEATS, DURATION } from "../../web/src/pages/home/promo/scene.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const home = path.join(here, "../../web/src/pages/home");
const pub = path.join(here, "../../web/public");
const out = path.join(here, "out");
const FPS = 60;
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const stills = argv.includes("--stills") ? arg("--stills").split(",").map(Number) : null;
const from = Number(arg("--from", 0));
const to = Number(arg("--to", DURATION));
fs.mkdirSync(out, { recursive: true });

// The page sees the film source under /engine/ and the showcase exactly where the site serves it.
const ROUTES = [
    ["/engine/", path.join(home, "promo")],
    ["/showcase/", path.join(pub, "showcase")],
    ["/showcase-manifest.json", path.join(home, "showcase-manifest.json")],
    ["/", here],
];
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.route("http://promo.local/**", (route) => {
    const p = decodeURIComponent(new URL(route.request().url()).pathname);
    const [prefix, target] = ROUTES.find(([prefix]) => p.startsWith(prefix));
    route.fulfill({ path: prefix.endsWith("/") ? path.join(target, p.slice(prefix.length)) : target });
});
page.on("pageerror", (e) => console.error("page error:", e.message));
await page.goto("http://promo.local/index.html");
await page.waitForFunction(() => window.ready === true);

const frame = (t) =>
    page.evaluate((t) => {
        window.render(t);
        return document.getElementById("c").toDataURL("image/png");
    }, t);

if (stills) {
    fs.mkdirSync(path.join(out, "stills"), { recursive: true });
    for (const t of stills) fs.writeFileSync(path.join(out, "stills", `t${t.toFixed(2)}.png`), Buffer.from((await frame(t)).split(",")[1], "base64"));
    console.log("stills:", stills.join(", "));
} else {
    fs.writeFileSync(path.join(out, "cues.json"), JSON.stringify({ bpm: BPM, beats: BEATS, sfx: SFX }));
    execFileSync("python", [path.join(here, "music.py")], { stdio: "inherit", cwd: out });
    execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-i", "music.wav", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", path.join(pub, "promo/theme.m4a")], { stdio: "inherit", cwd: out });
    const file = path.join(out, arg("--out", "promo.mp4"));
    const ff = spawn(
        ffmpeg,
        ["-y", "-f", "image2pipe", "-framerate", String(FPS), "-i", "-", "-ss", String(from), "-t", String(to - from), "-i", "music.wav", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", file],
        { cwd: out, stdio: ["pipe", "inherit", "inherit"] },
    );
    const total = Math.round((to - from) * FPS);
    const started = Date.now();
    for (let i = 0; i < total; i++) {
        const data = await frame(from + i / FPS);
        if (!ff.stdin.write(Buffer.from(data.split(",")[1], "base64"))) await new Promise((r) => ff.stdin.once("drain", r));
        if (i % 240 === 0) console.log(`frame ${i}/${total} ${((Date.now() - started) / 1000).toFixed(0)}s`);
    }
    ff.stdin.end();
    await new Promise((r) => ff.on("close", r));
    console.log("done:", file);
}
await browser.close();
