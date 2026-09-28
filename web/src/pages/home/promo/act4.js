// 第四幕 · 铺满（第 48-64 拍，36-48 秒）
// 镜头一路拉远，432 张作品铺开，拼成一只巨大的像素小螃蟹（眨眼、跟着前景的小螃蟹挥钳子）
// → 同样的 432 张翻飞重组成一颗像素爱心，扑通扑通 → 字幕、片尾，两人并肩坐着 → 淡出，首尾循环。
import { C, FONT, W, H, clamp, lerp, seg, eio, eout, eback, pulse, rng, camTrack } from "./lib.js";
import { OLD, ALL } from "./act3.js";

const CX = 300;
const CY = 60;
const S = 220; // 每块作品占的格子（含间隙）
const TILE = 196;
// Clawd 像素（列 1..16，行 0..4），每个像素 = 2×4 块；眼睛留空
const CLAWD = [];
for (let x = 3; x <= 14; x++) for (const r of [0, 1, 3]) if (!(r === 1 && (x === 5 || x === 12))) CLAWD.push([x, r]);
for (let x = 1; x <= 16; x++) CLAWD.push([x, 2]);
for (const x of [4, 6, 11, 13]) CLAWD.push([x, 4]);
const EYES = [
    [5, 1],
    [12, 1],
];
const HEART = [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."];
const pixTiles = (px, r) => {
    const out = [];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) out.push([CX + ((px - 9) * 2 + i + 0.5) * S, CY + ((r * 2 - 10) * 2 + j + 10 + 0.5) * S]);
    return out;
};
const T_REVEAL = 52;
const T_BLINK = 53;
const T_WAVE = 53.5;
const M0 = 54.2; // 开始变形
const T_HEART = 56.5;
const TITLE = 59.6;

export const SFX = [
    [48, "swell"],
    [T_REVEAL, "giant"],
    [T_BLINK, "blink"],
    [T_WAVE, "wave"],
    [M0, "morph"],
    [T_HEART, "heartdone"],
    [57, "beat"],
    [57.4, "beat"],
    [60, "sparkle"],
    [60.25, "pat"],
    [60.75, "pat"],
    [61.5, "beat"],
    [61.9, "beat"],
    [61.5, "heart"],
    ...Array.from({ length: 10 }, (_, i) => [48 + i * 0.25, "step"]),
];

export function create(kit) {
    const { ctx } = kit;
    const blink = (b) => ((b + 0.4) % 2.9 < 0.1 ? "blink" : "open");

    // ---------- 432 块作品：Clawd 位置 → 爱心位置 ----------
    const tiles = (() => {
        const r = rng(42);
        const from = [];
        CLAWD.forEach(([px, row]) => pixTiles(px, row).forEach(([x, y]) => from.push({ x, y, arm: row === 2 && (px <= 2 || px >= 15) })));
        const to = [];
        HEART.forEach((row, j) =>
            [...row].forEach((ch, c) => {
                if (ch !== "X") return;
                for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) to.push([CX + (c * 4 + i - 14 + 0.5) * S, CY + (j * 4 + k - 12 + 0.5) * S]);
            }),
        );
        const key = ([x, y]) => x + y * 0.15;
        from.sort((a, c) => key([a.x, a.y]) - key([c.x, c.y]));
        to.sort((a, c) => key(a) - key(c));
        const xs = from.map((f) => f.x);
        const x0 = Math.min(...xs);
        const x1 = Math.max(...xs);
        return from.map((f, i) => {
            const d = Math.hypot(f.x - CX, (f.y - CY) * 1.4) / 3800;
            return {
                ...f,
                tx: to[i][0],
                ty: to[i][1],
                name: kit.names[Math.floor(r() * kit.names.length)],
                at: 48.4 + clamp(d) * 2.7 + r() * 0.25,
                mv: M0 + ((f.x - x0) / (x1 - x0)) * 1.3 + r() * 0.15,
                bend: (r() - 0.5) * 1400,
                spin: r() < 0.5 ? 1 : -1,
            };
        });
    })();
    const eyeTiles = EYES.flatMap(([px, r]) => pixTiles(px, r));

    function cam(b) {
        return camTrack(
            [
                [48, 700, 0, 0.62],
                [52.3, 300, 520, 0.19],
                [54.2, 300, 530, 0.185],
                [56.3, 300, 620, 0.108],
                [64, 300, 640, 0.1],
            ],
            b,
        );
    }

    function tile(x, y, s, name, tint, tintColor, alpha, flip = 1) {
        const w = TILE * s;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(flip, 1);
        ctx.globalAlpha = alpha;
        ctx.drawImage(kit.thumb(name), -w / 2, -w / 2, w, w);
        if (tint > 0) {
            ctx.globalAlpha = alpha * tint;
            ctx.fillStyle = tintColor;
            ctx.fillRect(-w / 2, -w / 2, w, w);
        }
        ctx.restore();
    }

    function drawWorld(b) {
        // 第三幕的作品：被铺开的作品墙盖住
        const fade = 1 - seg(b, 49, 50.5);
        if (fade > 0) {
            for (const n of [...OLD, ...ALL()]) {
                ctx.globalAlpha = fade;
                ctx.save();
                kit.rr(n.x - n.w / 2, n.y - n.h / 2, n.w, n.h, 14);
                ctx.clip();
                kit.cover(kit.img(n.img), n.x - n.w / 2, n.y - n.h / 2, n.w, n.h);
                ctx.restore();
            }
            ctx.globalAlpha = 1;
        }
        const orange = seg(b, 51.3, T_REVEAL) * (1 - seg(b, M0, M0 + 1.2));
        const pink = seg(b, M0 + 0.6, T_HEART);
        const beat = 1 + 0.06 * pulse(b, 57, 57.3) + 0.05 * pulse(b, 57.4, 57.75) + 0.05 * pulse(b, 61.5, 61.8) + 0.04 * pulse(b, 61.9, 62.25) + 0.012 * Math.sin((b - 57.75) * Math.PI * 0.8) * seg(b, 57.75, 58.5);
        const wave = Math.max(pulse(b, T_WAVE, T_WAVE + 0.4), pulse(b, T_WAVE + 0.4, T_WAVE + 0.8));
        // 爱心整体随心跳缩放
        ctx.save();
        ctx.translate(CX, CY);
        ctx.scale(beat, beat);
        ctx.translate(-CX, -CY);
        for (const t of tiles) {
            if (b < t.at) continue;
            const k = seg(b, t.at, t.at + 0.45);
            const u = seg(b, t.mv, t.mv + 1.0);
            let x = t.x;
            let y = t.y - (t.arm ? wave * 4 * S : 0);
            let s = lerp(0.5, 1, eback(k));
            let flip = 1;
            if (u > 0) {
                const e = eio(u);
                const mx = (t.x + t.tx) / 2 + t.bend;
                const my = (t.y + t.ty) / 2 - Math.abs(t.bend) * 0.4;
                x = (1 - e) ** 2 * t.x + 2 * (1 - e) * e * mx + e * e * t.tx;
                y = (1 - e) ** 2 * t.y + 2 * (1 - e) * e * my + e * e * t.ty;
                flip = Math.cos(Math.PI * 2 * e * t.spin) || 0.001;
                s = 1 - 0.25 * Math.sin(Math.PI * u);
            }
            const tintA = u > 0.5 || b >= T_HEART ? 0.3 * pink : 0.36 * orange;
            const tintC = u > 0.5 || b >= T_HEART ? "#ff7a94" : C.orange;
            tile(x, y, s, t.name, tintA, tintC, clamp(k * 2), flip);
        }
        ctx.restore();
        // 巨型螃蟹眨眼：眼睛那几格暂时被填上
        const bl = pulse(b, T_BLINK, T_BLINK + 0.3);
        if (bl > 0.05) eyeTiles.forEach(([x, y], i) => tile(x, y, bl, tiles[i].name, 0.36 * orange, C.orange, 1));
    }

    // 两个小家伙来到画面前方，最后坐下
    const CRAB_T = [W / 2 + 85, 1020];
    const CUR_T = [W / 2 - 105, 948];
    function crabAt(b, cm) {
        const [px, py] = kit.proj(cm, 1350, -10);
        const m = eio(seg(b, 48, 50.5));
        const P = { eye: blink(b), leg: -1, sit: eio(seg(b, 56.8, 57.3)) };
        if (m < 1 && m > 0) {
            P.leg = Math.floor(b * 4) % 2;
            P.bob = P.leg === 1;
        }
        if (b >= 51.8 && b < 52.6) P.eye = "wide";
        if (b >= 52.6 && b < 56) P.eye = "happy";
        if (b >= T_WAVE && b < T_WAVE + 0.8) {
            const w = Math.max(pulse(b, T_WAVE, T_WAVE + 0.4), pulse(b, T_WAVE + 0.4, T_WAVE + 0.8));
            P.armL = P.armR = w;
        }
        const pat = Math.max(pulse(b, 60.25, 60.55), pulse(b, 60.75, 61.05));
        P.sq = 1 - 0.1 * pat;
        if (b >= 60.25) P.eye = "happy";
        P.tilt = -0.07 * eio(seg(b, 61.4, 61.8));
        return { x: lerp(px, CRAB_T[0], m), y: lerp(py, CRAB_T[1], m), s: lerp(cm.z, 1.1, m), P };
    }
    function cursorAt(b, cm) {
        const [px, py] = kit.proj(cm, 1500, -20);
        const m = eio(seg(b, 48, 50.5));
        let x = lerp(px, CUR_T[0], m);
        let y = lerp(py, CUR_T[1], m);
        // 拍拍头
        const k = eio(seg(b, 59.85, 60.2)) * (1 - eio(seg(b, 61.1, 61.45)));
        x = lerp(x, CRAB_T[0] - 18, k);
        y = lerp(y, CRAB_T[1] - 112, k) + 22 * (pulse(b, 60.25, 60.55) + pulse(b, 60.75, 61.05));
        return { x, y, s: lerp(cm.z, 1.1, m) };
    }

    function endTitle(b) {
        const a = eio(seg(b, TITLE, TITLE + 0.8));
        if (a <= 0) return;
        const y = 118 + 16 * (1 - a);
        const parts = [
            ["无限画布", 600, "#fff"],
            ["  ·  ", 400, C.muted],
            ["createrive", 500, C.violetSoft],
            ["  ×  ", 400, C.muted],
            ["LOGO"],
            ["Claude", 600, C.orange],
        ];
        const size = 48;
        ctx.letterSpacing = "2px";
        const widths = parts.map(([s, wt]) => {
            if (s === "LOGO") return 54;
            ctx.font = `${wt} ${size}px ${FONT}`;
            return ctx.measureText(s).width;
        });
        let x = W / 2 - widths.reduce((q, v) => q + v, 0) / 2;
        ctx.textBaseline = "middle";
        parts.forEach(([s, wt, color], k) => {
            if (s === "LOGO") {
                const lk = eback(seg(b, 60, 60.7));
                kit.glow(x + 23, y, 90, "rgba(217,119,87,A)", 0.35 * a);
                ctx.save();
                ctx.globalAlpha = a;
                ctx.translate(x + 23, y);
                ctx.rotate((1 - lk) * -1.6 + (b - 60) * 0.05);
                ctx.scale((lk * 42) / 24, (lk * 42) / 24);
                ctx.translate(-12, -12);
                ctx.fillStyle = C.orange;
                ctx.fill(kit.logo);
                ctx.restore();
            } else {
                ctx.globalAlpha = a;
                ctx.font = `${wt} ${size}px ${FONT}`;
                ctx.fillStyle = color;
                ctx.shadowColor = "rgba(0,0,0,0.7)";
                ctx.shadowBlur = 24;
                ctx.fillText(s, x, y);
                ctx.shadowColor = "transparent";
            }
            x += widths[k];
        });
        ctx.letterSpacing = "0px";
        ctx.globalAlpha = 1;
    }

    function draw(b, cm) {
        // 巨型螃蟹 / 爱心背后的光
        const [gx, gy] = kit.proj(cm, CX, CY);
        kit.glow(gx, gy, 900, "rgba(217,119,87,A)", 0.3 * seg(b, 51, 52.5) * (1 - seg(b, M0, M0 + 1)));
        kit.glow(gx, gy + 40, 800, "rgba(255,120,150,A)", (0.28 + 0.12 * (pulse(b, 57, 57.3) + pulse(b, 57.4, 57.75))) * seg(b, 55.5, T_HEART));
        kit.world(cm, () => drawWorld(b));

        // 爱心表面的点点闪光
        if (b >= T_HEART + 0.5) {
            const r = rng(Math.floor(b * 6));
            for (let i = 0; i < 7; i++) {
                const [tx, ty] = kit.proj(cm, tiles[Math.floor(r() * tiles.length)].tx, tiles[Math.floor(r() * tiles.length)].ty);
                const ph = (b * 6) % 1;
                kit.sparkle(tx, ty, 10 * Math.sin(Math.PI * ph), "#fff", 0.8 * Math.sin(Math.PI * ph));
            }
        }
        // 爱心完成时的一圈火花
        if (b >= T_HEART && b < T_HEART + 1.6) {
            kit.burst(88, 60, b - T_HEART, 1.6, (p) => kit.sparkle(gx + p.dx * 2200, gy + p.dy * 1600, (6 + p.size * 12) * p.a, p.i % 3 ? "#ffc2cf" : "#fff", p.a));
        }

        // 顶部压暗，给字幕留出干净的底
        const topDim = seg(b, 56, 57);
        if (topDim > 0) {
            const g = ctx.createLinearGradient(0, 0, 0, 260);
            g.addColorStop(0, `rgba(7,6,13,${0.75 * topDim})`);
            g.addColorStop(1, "rgba(7,6,13,0)");
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, W, 260);
        }
        // 底部压暗，让两个小家伙站在干净的前景里
        const fl = seg(b, 48.5, 50.5);
        if (fl > 0) {
            const g = ctx.createLinearGradient(0, 760, 0, H);
            g.addColorStop(0, "rgba(7,6,13,0)");
            g.addColorStop(1, `rgba(7,6,13,${0.85 * fl})`);
            ctx.fillStyle = g;
            ctx.fillRect(0, 760, W, H - 760);
        }

        const cr = crabAt(b, cm);
        const cu = cursorAt(b, cm);
        kit.glow(cr.x, cr.y - 50 * cr.s, 240 * cr.s, "rgba(217,119,87,A)", 0.22);
        kit.drawCrab(cr.x, cr.y, cr.s, cr.P);
        kit.drawCursor(cu.x, cu.y, cu.s, {});
        const hk = seg(b, 61.5, 63);
        if (hk > 0 && hk < 1) kit.heart((cr.x + cu.x) / 2 - 10, cr.y - 175 - 60 * eout(hk), 9 * eback(seg(b, 61.5, 61.75)), 1 - seg(hk, 0.65, 1));

        // 字幕 → 片尾
        const s1 = eio(seg(b, 56.8, 57.6)) * (1 - seg(b, 59, 59.5));
        if (s1 > 0) kit.text("一起，把想象铺满画布", W / 2, 118 + 14 * (1 - eio(seg(b, 56.8, 57.6))), 46, 400, C.text, { align: "center", spacing: 8, alpha: s1, shadow: 24 });
        endTitle(b);

        // 淡出，接回开头
        const out = seg(b, 62.8, 64);
        if (out > 0) {
            ctx.fillStyle = `rgba(7,6,13,${out})`;
            ctx.fillRect(0, 0, W, H);
        }
    }

    return {
        cam,
        draw,
        rays: (b) => 1 - seg(b, 50, 54) * 0.6,
        lights: () => [],
        dim: (b) => 0.35 * seg(b, 50, 54),
    };
}
