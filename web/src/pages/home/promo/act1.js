// 第一幕 · 破壁相遇（第 0-16 拍，0-12 秒）
// 终端里敲下 claude → 字符画小螃蟹活过来、破窗而出 → 画布世界展开 → 你的光标从浏览器里出来 → 两人相遇、指尖一碰，整张画布亮起来。
import { C, MONO, W, H, lerp, seg, eio, eout, esine, eback, pulse, track, camTrack, motionSfx, hopSquash } from "./lib.js";

export const TERM = { x: 380, y: -40, w: 720, h: 440 };
export const BROW = { x: -560, y: -40, w: 780, h: 480 };
const SPRITE = { x: TERM.x - TERM.w / 2 + 130, y: TERM.y - TERM.h / 2 + 236 };
const LAND = [300, 330];
const TOUCH = 12;

// 相遇时小螃蟹举起的左钳子尖（脚底 (-20, 330)，身体朝光标歪 0.12）
const CLAW = (() => {
    const th = -0.12;
    const [lx, ly] = [-70, -120];
    return [-20 + lx * Math.cos(th) - ly * Math.sin(th), 330 + lx * Math.sin(th) + ly * Math.cos(th)];
})();

const CAM = [
    [0, TERM.x, TERM.y + 10, 2.05],
    [3, TERM.x, TERM.y + 10, 2.05],
    [5.6, -10, 30, 0.93],
    [10, -40, 60, 1.0],
    [12.4, -60, 100, 1.12],
    [16, -420, 10, 1.05],
];
const CRAB = [
    [4.25, ...LAND],
    [8.2, ...LAND],
    [8.7, 140, 330, "hop", 70],
    [8.85, 140, 330],
    [9.35, -20, 330, "hop", 70],
    [13.1, -20, 330],
    [15.6, -330, 330, "walk"],
];
const CURSOR = [
    [6.8, -720, 0],
    [7.8, -130, 90],
    [9.6, -205, 300],
    [10.9, -205, 300],
    [11.95, ...CLAW],
    [12.6, ...CLAW],
    [13.4, -440, 150],
    [16, -640, -20],
];

export const SFX = [
    [0, "drone"],
    [0.45, "unfold"],
    ..."claude".split("").map((_, i) => [1 + i * 0.16, "key"]),
    [2, "enter"],
    ...[2.05, 2.15, 2.25, 2.35].map((b) => [b, "print"]),
    [2.4, "riser"],
    [3, "impact"],
    [4.25, "bigland"],
    [6, "pop"],
    [7.25, "alert"],
    [7.5, "zip"],
    [10.1, "hi"],
    [TOUCH, "touch"],
    ...motionSfx(CRAB),
];

export function create(kit) {
    const { ctx } = kit;
    const blink = (b) => ((b + 0.4) % 2.9 < 0.1 ? "blink" : "open");

    function cam(b) {
        const c = camTrack(CAM, b);
        const shake = b >= 3 ? 1 - seg(b, 3, 3.6) : 0;
        const thud = b >= 4.25 ? 0.35 * (1 - seg(b, 4.25, 4.5)) : 0;
        const k = Math.max(shake, thud);
        return { ...c, sx: Math.sin(b * 91) * 20 * k, sy: Math.cos(b * 77) * 14 * k };
    }

    function crabAt(b) {
        if (b < 2.05) return null;
        if (b < 3) {
            return {
                x: SPRITE.x,
                y: SPRITE.y,
                s: 0.7,
                P: { rows: Math.min(5, Math.floor((b - 2.05) / 0.05) + 1), eye: b > 2.55 && b < 2.63 ? "blink" : "open", sq: 1 - 0.18 * eio(seg(b, 2.65, 3)), noShadow: true },
            };
        }
        if (b < 4.25) {
            const u = seg(b, 3, 4.25);
            const k = 1 + 1.15 * Math.pow(Math.sin(Math.PI * u), 1.3);
            return {
                x: lerp(SPRITE.x, LAND[0], esine(u)),
                y: lerp(SPRITE.y, LAND[1], esine(u)),
                s: lerp(0.7, 1, u) * k,
                P: { lift: (Math.sin(Math.PI * u) * 260) / k, tilt: Math.sin(u * Math.PI * 2) * 0.22, sq: 1.08, armL: 1, armR: 1, eye: u < 0.3 ? "wide" : "happy", noShadow: u < 0.85 },
            };
        }
        const p = track(CRAB, b);
        const P = { lift: p.lift, eye: blink(b), leg: -1, sq: hopSquash(CRAB, b) };
        if (b < 4.5) P.sq = 1 - 0.2 * (1 - seg(b, 4.25, 4.5));
        if (p.mode === "walk" && p.u < 1) {
            P.leg = Math.floor(b * 4) % 2;
            P.bob = P.leg === 1;
        }
        P.tilt = -0.15 * pulse(b, 4.6, 5.2) + 0.15 * pulse(b, 5.2, 5.8);
        if (b > 5.85 && b < 6.2) P.dx = Math.sin(b * 70) * 2.5;
        if (b >= 7.25 && b < 8.1) {
            P.eye = "wide";
            P.tilt = -0.1 * pulse(b, 7.25, 8.1);
        }
        if (b >= 10 && b < 12.8) P.tilt = -0.12 * eio(seg(b, 10, 10.3)) * (1 - seg(b, 12.5, 12.8));
        if (b >= 10.5 && b < 11.4) P.armL = 0.5 - 0.5 * Math.cos((b - 10.5) * Math.PI * 4.44);
        if (b >= 11.4) P.armL = 1 - seg(b, 12.6, 12.9);
        if (b >= TOUCH && b < 13) P.eye = "happy";
        return { x: p.x, y: p.y, s: 1, P };
    }

    function cursorAt(b) {
        if (b < 6.8) return null;
        const p = track(CURSOR, b);
        const rot = b > 10.1 && b < 10.9 ? Math.sin((b - 10.1) * Math.PI * 5) * 0.24 * pulse(b, 10.1, 10.9) : 0;
        return { x: p.x, y: p.y, rot, tag: seg(b, 7.45, 7.9), alpha: seg(b, 6.8, 7.0), press: 1 - 0.14 * pulse(b, 11.9, 12.15) };
    }

    // ---------- 终端 ----------
    function mono(parts, x, y, size) {
        ctx.font = `500 ${size}px ${MONO}`;
        ctx.textBaseline = "middle";
        for (const [s, color] of parts) {
            ctx.fillStyle = color;
            ctx.fillText(s, x, y);
            x += ctx.measureText(s).width;
        }
        return x;
    }
    function drawTerminal(b) {
        if (b < 0.45) {
            if (b % 0.3 < 0.17) {
                ctx.fillStyle = C.orange;
                ctx.fillRect(TERM.x - 9, TERM.y - 16, 18, 32);
            }
            return;
        }
        const sw = eout(seg(b, 0.45, 0.75));
        const sh = eout(seg(b, 0.65, 1.0));
        const caret = (x, y) => {
            if (b % 0.8 < 0.45) {
                ctx.fillStyle = C.orange;
                ctx.fillRect(x + 2, y - 14, 14, 28);
            }
        };
        kit.panel(TERM, { sw, sh, border: `rgba(217,119,87,${0.18 + 0.2 * pulse(b, 2.9, 3.4)})` }, (ww) => {
            kit.text("zsh — lehua-canvas", ww / 2, 18, 14, 500, C.muted, { mono: true, align: "center", alpha: 0.7 });
            const typed = "claude".slice(0, b < 1 ? 0 : Math.min(6, Math.floor((b - 1) / 0.16) + 1));
            const end = mono(
                [
                    ["~/lehua-canvas ", C.violetSoft],
                    ["$ ", C.muted],
                    [typed, "#fff"],
                ],
                32,
                78,
                24,
            );
            if (b < 2) caret(end, 78);
            if (b >= 2.05) {
                ctx.strokeStyle = `rgba(217,119,87,${0.75 * seg(b, 2.05, 2.3)})`;
                ctx.lineWidth = 2;
                kit.rr(28, 112, ww - 56, 184, 12);
                ctx.stroke();
                // 小螃蟹跳走后留下的余温
                kit.glow(130, 200, 90, "rgba(217,119,87,A)", 0.35 * pulse(b, 2.9, 5));
            }
            if (b >= 2.15) kit.text("Claude Code", 250, 162, 32, 700, "#fff", { mono: true });
            if (b >= 2.25) kit.text("Opus 5.5", 250, 206, 21, 500, C.muted, { mono: true });
            if (b >= 2.35) kit.text("~/lehua-canvas", 250, 240, 21, 500, C.muted, { mono: true });
            if (b >= 2.4) {
                const e = mono([["> ", C.orange]], 36, 352, 24);
                caret(e - 6, 352);
                kit.text('Try "一起做个画布网站吧"', e + 20, 352, 22, 400, C.muted, { mono: true, alpha: 0.75 * seg(b, 2.4, 2.7) });
            }
        });
    }

    // ---------- 浏览器 ----------
    function drawBrowser(b) {
        if (b < 6) return;
        const e = eout(seg(b, 6, 6.6));
        kit.panel({ ...BROW, y: BROW.y + 40 * (1 - e) }, { alpha: e, border: `rgba(167,139,250,${0.25 + 0.3 * pulse(b, 12, 14)})`, scale: lerp(0.94, 1, eback(seg(b, 6, 6.6))) }, (ww, hh) => {
            ctx.fillStyle = "rgba(255,255,255,0.06)";
            kit.rr(ww / 2 - 170, 8, 340, 20, 10);
            ctx.fill();
            kit.text("canvas.lehua.chat", ww / 2, 18, 13, 500, C.muted, { mono: true, align: "center" });
            ctx.fillStyle = "rgba(167,139,250,0.08)";
            for (let x = 24; x < ww; x += 28) for (let y = 60; y < hh; y += 28) ctx.fillRect(x, y, 2, 2);
            kit.text("空白页面，等你来画", ww / 2, hh / 2 + 18, 18, 400, C.muted, { align: "center", alpha: 0.35 });
        });
    }

    // ---------- 破窗时飞散的像素和字符 ----------
    const GLYPHS = ["▐", "▛", "█", "▜", "▌", "{", "}", "<", "/>", "*", "=>", "()"];
    function drawDebris(b) {
        const ox = SPRITE.x;
        const oy = SPRITE.y - 40;
        kit.burst(31, 80, b - 3, 2.4, (p) => {
            const x = ox + p.dx * 1500;
            const y = oy + p.dy * 1100;
            const s = 5 + p.size * 16;
            ctx.save();
            ctx.globalAlpha = Math.pow(p.a, 1.3);
            ctx.translate(x, y);
            ctx.rotate(p.rot);
            ctx.fillStyle = p.hue < 0.65 ? C.orange : p.hue < 0.85 ? "#ffd2b8" : C.violetSoft;
            ctx.fillRect(-s / 2, -s / 2, s, s);
            ctx.restore();
        });
        kit.burst(57, 22, b - 3, 2.2, (p) => {
            ctx.save();
            ctx.globalAlpha = p.a * 0.85;
            ctx.translate(ox + p.dx * 1300, oy + p.dy * 1000);
            ctx.rotate(p.rot * 0.3);
            ctx.font = `600 ${18 + p.size * 16}px ${MONO}`;
            ctx.fillStyle = p.hue < 0.5 ? C.orange : C.muted;
            ctx.fillText(GLYPHS[p.i % GLYPHS.length], 0, 0);
            ctx.restore();
        });
        const k = seg(b, 3, 3.9);
        if (k > 0 && k < 1) {
            ctx.strokeStyle = `rgba(255,170,120,${0.7 * (1 - k)})`;
            ctx.lineWidth = 8 * (1 - k) + 1;
            ctx.beginPath();
            ctx.arc(ox, oy, 60 + eout(k) * 900, 0, Math.PI * 2);
            ctx.stroke();
        }
    }

    function drawDrift(b) {
        const k = seg(b, 3.5, 5);
        if (k <= 0) return;
        for (let i = 0; i < 16; i++) {
            const ph = (b * 0.22 + i / 16) % 1;
            const x = TERM.x - TERM.w / 2 - 60 + ((i * 97) % (TERM.w + 120));
            const y = TERM.y + TERM.h / 2 + 40 - ph * (TERM.h + 260);
            ctx.globalAlpha = k * 0.5 * Math.sin(Math.PI * ph);
            ctx.font = `600 ${16 + (i % 3) * 6}px ${MONO}`;
            ctx.fillStyle = i % 3 ? C.orange : C.muted;
            ctx.fillText(GLYPHS[i % GLYPHS.length], x, y);
        }
        const kb = seg(b, 6.4, 7.5);
        for (let i = 0; i < 14 && kb > 0; i++) {
            const ph = (b * 0.18 + i / 14) % 1;
            const x = BROW.x - BROW.w / 2 - 40 + ((i * 131) % (BROW.w + 80));
            const y = BROW.y + BROW.h / 2 + 30 - ph * (BROW.h + 220);
            kit.sparkle(x, y, 7 + (i % 3) * 3, i % 2 ? C.violetSoft : "#fff", kb * 0.55 * Math.sin(Math.PI * ph));
        }
        ctx.globalAlpha = 1;
    }

    function draw(b, cm) {
        kit.world(cm, () => {
            drawDrift(b);
            drawBrowser(b);
            drawTerminal(b);
            drawDebris(b);
            // 光波本身的一圈亮环
            const k = seg(b, TOUCH, TOUCH + 2.6);
            if (k > 0 && k < 1) {
                ctx.strokeStyle = `rgba(230,200,255,${0.35 * (1 - k)})`;
                ctx.lineWidth = 3 / cm.z;
                ctx.beginPath();
                ctx.arc(CLAW[0], CLAW[1], (b - TOUCH) * 1500, 0, Math.PI * 2);
                ctx.stroke();
            }
        });

        const cr = crabAt(b);
        const cu = cursorAt(b);
        let crabScreen;
        if (cr) {
            const [x, y] = kit.proj(cm, cr.x, cr.y);
            const s = cr.s * cm.z;
            crabScreen = [x, y, s];
            if (b >= 3) kit.glow(x, y - 60 * s, 220 * s, "rgba(217,119,87,A)", 0.2);
            kit.drawCrab(x, y, s, cr.P);
            if (b >= 7.25 && b < 8.3) kit.bang(x, y - 118 * s, 7 * s * eback(seg(b, 7.25, 7.45)), 1 - seg(b, 8.0, 8.3));
        }
        if (cu) {
            const [x, y] = kit.proj(cm, cu.x, cu.y);
            if (b >= 6.8) kit.glow(x, y, 180 * cm.z, "rgba(124,92,255,A)", 0.16 * cu.alpha);
            kit.drawCursor(x, y, cm.z, cu);
        }

        // 破窗的闪光
        if (b >= 3 && b < 3.5 && crabScreen) {
            kit.glow(crabScreen[0], crabScreen[1] - 80, 900, "rgba(255,190,140,A)", 0.55 * (1 - seg(b, 3, 3.45)));
            ctx.fillStyle = `rgba(255,236,220,${0.12 * (1 - seg(b, 3, 3.15))})`;
            ctx.fillRect(0, 0, W, H);
        }

        // 指尖相碰：火花 + 光圈 + 暖光
        if (b >= TOUCH && b < TOUCH + 2.5) {
            const [x, y] = kit.proj(cm, CLAW[0], CLAW[1]);
            kit.glow(x, y, 520, "rgba(255,190,150,A)", 0.4 * pulse(b, TOUCH, TOUCH + 2.2));
            kit.burst(99, 52, b - TOUCH, 1.8, (p) => kit.sparkle(x + p.dx * 1000, y + p.dy * 1000, (4 + p.size * 11) * p.a, p.i % 2 ? C.orange : C.violetSoft, p.a));
            const k = seg(b, TOUCH, TOUCH + 0.9);
            if (k < 1) {
                ctx.strokeStyle = `rgba(255,220,200,${0.8 * (1 - k)})`;
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(x, y, eout(k) * 300, 0, Math.PI * 2);
                ctx.stroke();
            }
        }
    }

    return {
        cam,
        draw,
        dim: (b) => 0.94 * (1 - eio(seg(b, 2.9, 4.4))),
        rays: (b) => seg(b, 3.2, 5.2),
        waves: [[TOUCH, CLAW[0], CLAW[1]]],
        lights: (b) => [
            { x: TERM.x, y: TERM.y, r: 1000, color: "rgba(217,119,87,A)", a: 0.07 + 0.12 * seg(b, 3, 4) },
            { x: BROW.x, y: BROW.y, r: 1000, color: "rgba(124,92,255,A)", a: 0.2 * seg(b, 6, 7) },
        ],
    };
}
