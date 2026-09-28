// 第三幕 · 第一张图（第 32-48 拍，24-36 秒）
// 扎进网站的画布 → 你输入第一个想法 → 几千颗像素粒子从小螃蟹身上飞出，在空中拼成那张画
// → 快节奏连出多张作品（它生成、你连线）→ 卡片歪倒、一起扶正 → 它比心，你也画一颗心，两颗心合成一颗。
import { C, FONT, W, H, clamp, lerp, seg, eio, eout, esine, eback, pulse, rng, track, camTrack, motionSfx, hopSquash } from "./lib.js";

// 画布里已有的作品（第二幕网站画布里的那三张）
export const OLD = [
    { img: "hero-07", x: -840, y: -190, w: 180, h: 230 },
    { img: "wall-05", x: -580, y: -240, w: 180, h: 270 },
    { img: "wall-11", x: -700, y: 170, w: 180, h: 270 },
];
const FIRST = { img: "hero-12", x: 0, y: -110, w: 300, h: 450, cols: 40, rows: 60 };
const G0 = 35.3; // 开始喷粒子
const G1 = 38.6; // 最后一颗落位
const REVEAL = 39;
// 连出来的作品：g 为生成拍，stand 为小螃蟹落脚点
export const MONT = [
    { img: "hero-09", x: 470, y: -250, w: 250, h: 250, g: 39.75, stand: [470, -10], from: -1 },
    { img: "hero-04", x: 820, y: -60, w: 230, h: 230, g: 40.5, stand: [820, 170], from: 0 },
    { img: "wall-01", x: 470, y: 200, w: 250, h: 250, g: 41.25, stand: [660, 300], from: -1 },
    { img: "wall-09", x: 1160, y: -240, w: 240, h: 240, g: 42, stand: [1345, -110], from: 1 },
    { img: "hero-00", x: 1160, y: 170, w: 220, h: 330, g: 42.75, stand: [1350, 300], from: 1 },
].map((n) => ({ ...n, cols: 14, rows: Math.round((14 * n.h) / n.w) }));
export const ALL = () => [FIRST, ...MONT];
const BAR = { x: 0, y: 330, w: 640, h: 66 };
const PROMPT = "一根装着海底世界的冰棍";
const TYPE0 = 33.5;
const TYPE_STEP = 0.11;

// 第四张卡片歪倒、被扶正
const WOB = MONT[3];
function tilt(b) {
    const fall = eout(seg(b, 43.25, 43.75)) * 0.22;
    const fix = eback(seg(b, 44.1, 44.5));
    const shake = Math.sin(b * 38) * 0.02 * seg(b, 43.25, 43.4) * (1 - seg(b, 44.0, 44.15));
    return lerp(fall, 0, fix) + shake;
}
function wobCorner(b) {
    const th = tilt(b);
    return [WOB.x + WOB.w / 2 + WOB.h * Math.sin(th), WOB.y + WOB.h / 2 - WOB.h * Math.cos(th)];
}
const REST = [1500, -20];
const HEART_AT = [1490, -140];
const anchor = (n, side) => [n.x + (side === "r" ? n.w / 2 : -n.w / 2), n.y];

const CRAB = (() => {
    const k = [
        [32, -140, 40],
        [32.6, -400, 240, "hop", 140],
        [35.0, -400, 240],
        [35.3, -400, 240, "hop", 60],
        [39.0, -400, 240],
        [39.3, -400, 240, "hop", 60],
    ];
    let prev = [-400, 240];
    MONT.forEach((n) => {
        k.push([n.g - 0.55, ...prev], [n.g, ...n.stand, "hop", 150]);
        prev = n.stand;
    });
    k.push([43.5, ...prev], [43.8, 1360, -130, "hop", 90], [44.5, 1360, -130], [44.9, 1350, -10, "hop", 60]);
    return k;
})();
// 光标：输入框 → 生成按钮 → 每张新作品出来后从上一张拉线过去
const CURSOR = (() => {
    const k = [
        [32, 80, -60],
        [33.15, -250, 330],
        [34.75, -250, 330],
        [35.0, 262, 330],
        [38.8, 262, 330],
    ];
    MONT.forEach((n) => {
        const src = n.from < 0 ? FIRST : MONT[n.from];
        k.push([n.g + 0.4, ...anchor(src, "r")], [n.g + 0.7, ...anchor(n, "l")]);
    });
    k.push([43.6, 1050, 170], [44.05, ...wobCorner(44.1)], [44.1, ...wobCorner(44.1)], [44.5, ...wobCorner(44.5)], [45.1, ...REST]);
    return k;
})();
const heartPt = (t) => [16 * Math.sin(t) ** 3 * 3.6, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 3.6];

export const SFX = [
    [32, "arrive"],
    [33.25, "tap"],
    ...PROMPT.split("").map((_, i) => [TYPE0 + i * TYPE_STEP, "key2"]),
    [35, "press"],
    [G0, "stream"],
    [REVEAL, "reveal"],
    ...MONT.flatMap((n, i) => [
        [n.g, "gen", i],
        [n.g + 0.4, "link"],
        [n.g + 0.75, "npop", i],
    ]),
    [43.25, "uhoh"],
    [43.35, "alert"],
    [44.5, "rescue"],
    [45, "heart"],
    [45.25, "scribble", 0.65],
    [46.6, "merge"],
    [46.4, "riser3"],
    ...motionSfx(CRAB),
];

export function create(kit) {
    const { ctx } = kit;
    const blink = (b) => ((b + 0.4) % 2.9 < 0.1 ? "blink" : "open");

    // ---------- 粒子数据 ----------
    function particles(n, t0, spread, flight, seed) {
        const colors = kit.sample(n.img, n.cols, n.rows);
        const r = rng(seed);
        const cw = n.w / n.cols;
        const ch = n.h / n.rows;
        return colors.map((c, i) => {
            const col = i % n.cols;
            const row = Math.floor(i / n.cols);
            const tx = n.x - n.w / 2 + (col + 0.5) * cw;
            const ty = n.y - n.h / 2 + (row + 0.5) * ch;
            const d = Math.hypot((col + 0.5) / n.cols - 0.5, ((row + 0.5) / n.rows - 0.5) * (n.rows / n.cols)) / 0.8;
            const order = clamp(d * 0.75 + r() * 0.35);
            const launch = t0 + order * spread;
            return { c, tx, ty, launch, arrive: launch + flight * (0.85 + r() * 0.3), ox: (r() - 0.5) * 120, oy: -r() * 80, bend: (r() - 0.5) * 520, lift: 120 + r() * 260 };
        });
    }
    const P0 = particles(FIRST, G0, G1 - G0 - 0.9, 0.9, 5);
    const PM = MONT.map((n, i) => particles(n, n.g, 0.25, 0.35, 20 + i));

    function cam(b) {
        const c = camTrack(
            [
                [32, -100, 60, 1.3],
                [33.2, 0, 20, 0.95],
                [39.0, 0, 20, 0.95],
                [39.75, 420, 0, 0.88],
                [40.5, 640, 20, 0.86],
                [41.25, 620, 60, 0.86],
                [42.0, 900, -40, 0.84],
                [42.75, 950, 60, 0.82],
                [43.4, 1150, -80, 0.98],
                [46.3, 1150, -90, 1.0],
                [48, 700, 0, 0.62],
            ],
            b,
        );
        const k = b >= REVEAL ? 0.3 * (1 - seg(b, REVEAL, REVEAL + 0.35)) : 0;
        return { ...c, sx: Math.sin(b * 91) * 14 * k, sy: Math.cos(b * 77) * 10 * k };
    }

    function crabAt(b) {
        const p = track(CRAB, b);
        const P = { lift: p.lift, eye: blink(b), leg: -1, sq: hopSquash(CRAB, b) };
        if (b >= 35.3 && b < G1 + 0.2) {
            P.armL = P.armR = 1;
            P.eye = "happy";
            P.dx = Math.sin(b * 55) * 1.5;
        }
        if (b >= REVEAL && b < 39.6) {
            P.armL = P.armR = 1;
            P.eye = "happy";
        }
        for (const n of MONT)
            if (b >= n.g && b < n.g + 0.45) {
                P.armL = P.armR = 1;
                P.eye = "happy";
            }
        if (b >= 43.35 && b < 44.3) P.eye = "wide";
        if (b >= 43.8 && b < 44.5) {
            P.armL = 1;
            P.tilt = -0.12;
            P.dx = Math.sin(b * 60) * 1.5;
        }
        if (b >= 44.9) {
            P.tilt = 0.1 * eio(seg(b, 44.9, 45.1));
            P.eye = "happy";
            P.armL = P.armR = b >= 45 && b < 46.2 ? eout(seg(b, 45, 45.15)) : 0;
        }
        return { x: p.x, y: p.y, P };
    }
    function cursorAt(b) {
        const p = track(CURSOR, b);
        let [x, y] = [p.x, p.y];
        if (b >= 44.1 && b < 44.5) [x, y] = wobCorner(b);
        // 画爱心
        if (b >= 45.25 && b < 45.9) {
            const [hx, hy] = heartPt(seg(b, 45.25, 45.9) * Math.PI * 2);
            [x, y] = [HEART_AT[0] + hx, HEART_AT[1] + hy - 40];
        } else if (b >= 45.1 && b < 45.25) {
            const [hx, hy] = heartPt(0);
            [x, y] = [lerp(REST[0], HEART_AT[0] + hx, eio(seg(b, 45.1, 45.25))), lerp(REST[1], HEART_AT[1] + hy - 40, eio(seg(b, 45.1, 45.25)))];
        } else if (b >= 45.9) {
            const [hx, hy] = heartPt(Math.PI * 2);
            [x, y] = [lerp(HEART_AT[0] + hx, REST[0], eio(seg(b, 45.9, 46.3))), lerp(HEART_AT[1] + hy - 40, REST[1], eio(seg(b, 45.9, 46.3)))];
        }
        const clicks = [33.25, 35, ...MONT.map((n) => n.g + 0.4)];
        const click = clicks.find((c) => b >= c - 0.05 && b < c + 0.5);
        return { x, y, press: click !== undefined ? 1 - 0.15 * pulse(b, click - 0.05, click + 0.12) : 1, click };
    }

    // ---------- 绘制 ----------
    function card(n, o = {}) {
        const { w, h } = n;
        ctx.save();
        if (o.tilt) {
            ctx.translate(n.x + w / 2, n.y + h / 2);
            ctx.rotate(o.tilt);
            ctx.translate(-w / 2, -h / 2);
        } else ctx.translate(n.x, n.y);
        const s = o.scale ?? 1;
        ctx.scale(s, s);
        ctx.globalAlpha = o.alpha ?? 1;
        ctx.shadowColor = "rgba(0,0,0,0.5)";
        ctx.shadowBlur = 30;
        ctx.shadowOffsetY = 12;
        ctx.fillStyle = "#16131f";
        kit.rr(-w / 2, -h / 2, w, h, 14);
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.save();
        ctx.clip();
        if (o.draw) o.draw();
        else kit.cover(kit.img(n.img), -w / 2, -h / 2, w, h);
        if (o.shine > 0 && o.shine < 1) {
            const gx = lerp(-w * 1.3, w * 1.3, eio(o.shine));
            const g = ctx.createLinearGradient(gx - 100, -h / 2, gx + 100, h / 2);
            g.addColorStop(0, "rgba(255,255,255,0)");
            g.addColorStop(0.5, "rgba(255,245,230,0.4)");
            g.addColorStop(1, "rgba(255,255,255,0)");
            ctx.fillStyle = g;
            ctx.fillRect(-w / 2, -h / 2, w, h);
        }
        ctx.restore();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        kit.rr(-w / 2, -h / 2, w, h, 14);
        ctx.stroke();
        if (o.check) {
            const k = eback(o.check);
            ctx.translate(w / 2 - 6, -h / 2 + 6);
            ctx.scale(k, k);
            ctx.fillStyle = C.ok;
            ctx.beginPath();
            ctx.arc(0, 0, 20, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#fff";
            ctx.lineWidth = 4;
            ctx.lineCap = ctx.lineJoin = "round";
            ctx.beginPath();
            ctx.moveTo(-8, 0);
            ctx.lineTo(-2, 6);
            ctx.lineTo(9, -6);
            ctx.stroke();
        }
        ctx.restore();
        ctx.globalAlpha = 1;
    }
    function frame(n, a, b) {
        if (a <= 0) return;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.setLineDash([14, 10]);
        ctx.lineDashOffset = -b * 30;
        ctx.strokeStyle = "rgba(167,139,250,0.8)";
        ctx.lineWidth = 2.5;
        kit.rr(n.x - n.w / 2, n.y - n.h / 2, n.w, n.h, 14);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        ctx.globalAlpha = 1;
    }
    function link(a, c, p, alpha = 0.85) {
        if (p <= 0) return;
        const dx = (c[0] - a[0]) * 0.5;
        const pts = Array.from({ length: 31 }, (_, k) => {
            const t = (k / 30) * p;
            const mt = 1 - t;
            return [mt ** 3 * a[0] + 3 * mt * mt * t * (a[0] + dx) + 3 * mt * t * t * (c[0] - dx) + t ** 3 * c[0], mt ** 3 * a[1] + 3 * mt * mt * t * a[1] + 3 * mt * t * t * c[1] + t ** 3 * c[1]];
        });
        const g = ctx.createLinearGradient(a[0], a[1], c[0], c[1]);
        g.addColorStop(0, `rgba(124,92,255,${alpha})`);
        g.addColorStop(1, `rgba(217,119,87,${alpha})`);
        ctx.strokeStyle = g;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
        ctx.fillStyle = `rgba(167,139,250,${alpha})`;
        ctx.beginPath();
        ctx.arc(a[0], a[1], 6, 0, Math.PI * 2);
        ctx.fill();
        if (p >= 1) {
            ctx.fillStyle = `rgba(217,119,87,${alpha})`;
            ctx.beginPath();
            ctx.arc(c[0], c[1], 6, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    // 粒子：从小螃蟹身上飞出，沿弧线飞向自己的格子，颜色从橙色渐变成原图的颜色
    function drawParticles(list, n, b, crabPos, resolve) {
        const cw = n.w / n.cols + 0.7;
        const ch = n.h / n.rows + 0.7;
        const [cx, cy] = crabPos;
        for (const p of list) {
            if (b < p.launch) continue;
            if (b >= p.arrive) {
                if (resolve >= 1) continue;
                ctx.fillStyle = `rgb(${p.c[0]},${p.c[1]},${p.c[2]})`;
                ctx.fillRect(p.tx - cw / 2, p.ty - ch / 2, cw, ch);
                continue;
            }
            const u = (b - p.launch) / (p.arrive - p.launch);
            const e = eio(u);
            const sx = cx + p.ox;
            const sy = cy - 50 + p.oy;
            const mx = (sx + p.tx) / 2 + p.bend;
            const my = Math.min(sy, p.ty) - p.lift;
            const x = (1 - e) ** 2 * sx + 2 * (1 - e) * e * mx + e * e * p.tx;
            const y = (1 - e) ** 2 * sy + 2 * (1 - e) * e * my + e * e * p.ty;
            const k = eout(u);
            const r = Math.round(lerp(255, p.c[0], k));
            const g = Math.round(lerp(170, p.c[1], k));
            const bl = Math.round(lerp(120, p.c[2], k));
            const s = lerp(9, Math.max(cw, ch), u);
            ctx.fillStyle = `rgb(${r},${g},${bl})`;
            ctx.fillRect(x - s / 2, y - s / 2, s, s);
        }
    }
    function drawBar(b) {
        const k = eout(seg(b, 32.8, 33.3));
        if (k <= 0) return;
        const { x, y, w, h } = BAR;
        ctx.save();
        ctx.globalAlpha = k;
        ctx.translate(x, y + 60 * (1 - k));
        ctx.shadowColor = "rgba(0,0,0,0.5)";
        ctx.shadowBlur = 40;
        ctx.fillStyle = "rgba(22,19,33,0.92)";
        kit.rr(-w / 2, -h / 2, w, h, 20);
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.strokeStyle = `rgba(167,139,250,${0.35 + 0.4 * (b > 33.25 && b < 35.2)})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        kit.sparkle(-w / 2 + 34, 0, 10, C.violetSoft, 1);
        const n = b < TYPE0 ? 0 : Math.min(PROMPT.length, Math.floor((b - TYPE0) / TYPE_STEP) + 1);
        const txt = PROMPT.slice(0, n);
        if (n) kit.text(txt, -w / 2 + 60, 0, 22, 500, "#fff");
        else kit.text("描述你想要的画面…", -w / 2 + 60, 0, 22, 400, C.muted, { alpha: 0.7 });
        if (b > 33.25 && b < 35.2 && b % 0.6 < 0.35) {
            ctx.font = `500 22px ${FONT}`;
            ctx.fillStyle = C.violetSoft;
            ctx.fillRect(-w / 2 + 62 + (n ? ctx.measureText(txt).width : 0), -13, 2.5, 26);
        }
        const pressed = pulse(b, 34.95, 35.2);
        const g = ctx.createLinearGradient(w / 2 - 110, 0, w / 2 - 12, 0);
        g.addColorStop(0, "#7c3aed");
        g.addColorStop(1, "#4f46e5");
        ctx.fillStyle = g;
        ctx.shadowColor = "rgba(124,92,255,0.8)";
        ctx.shadowBlur = 16 + 30 * pressed;
        kit.rr(w / 2 - 112, -22, 100, 44, 14);
        ctx.fill();
        ctx.shadowColor = "transparent";
        kit.text("生成", w / 2 - 62, 0, 18, 600, "#fff", { align: "center" });
        ctx.restore();
    }

    function draw(b, cm) {
        const cr = crabAt(b);
        const crabPos = [cr.x, cr.y - cr.P.lift];
        kit.world(cm, () => {
            // 已有的作品和连线
            link(anchor(OLD[0], "r"), anchor(OLD[1], "l"), 1, 0.6);
            link([OLD[0].x, OLD[0].y + OLD[0].h / 2], [OLD[2].x - OLD[2].w / 2, OLD[2].y], 1, 0.6);
            OLD.forEach((n) => card(n));
            drawBar(b);

            // 第一张：虚线框 → 粒子 → 原图
            const glowK = seg(b, 36, G1) * (1 - 0.5 * seg(b, 40, 42));
            kit.glow(FIRST.x, FIRST.y, 560, "rgba(80,200,230,A)", 0.35 * glowK);
            frame(FIRST, seg(b, 35, 35.3) * (1 - seg(b, G1, REVEAL)), b);
            const res0 = seg(b, G1, REVEAL);
            if (b >= G0) {
                if (res0 > 0) card(FIRST, { alpha: eio(res0), shine: seg(b, REVEAL, REVEAL + 0.6) });
                if (res0 < 1) drawParticles(P0, FIRST, b, crabPos, res0);
            }
            // 连出来的作品 + 连线
            MONT.forEach((n, i) => {
                if (b < n.g - 0.05) return;
                const src = n.from < 0 ? FIRST : MONT[n.from];
                const lp = eio(seg(b, n.g + 0.4, n.g + 0.7));
                const isW = n === WOB;
                const a1 = isW ? rot(anchor(n, "l"), b) : anchor(n, "l");
                link(anchor(src, "r"), a1, lp);
                frame(n, seg(b, n.g, n.g + 0.1) * (1 - seg(b, n.g + 0.6, n.g + 0.75)), b);
                const res = seg(b, n.g + 0.6, n.g + 0.75);
                if (res > 0) card(n, { alpha: eio(res), scale: lerp(0.94, 1, eback(res)), shine: seg(b, n.g + 0.75, n.g + 1.2), tilt: isW ? tilt(b) : 0, check: isW && b >= 44.5 ? seg(b, 44.5, 44.8) : 0 });
                if (res < 1) drawParticles(PM[i], n, b, crabPos, res);
            });
        });

        // 角色
        const [x, y] = kit.proj(cm, cr.x, cr.y);
        const s = cm.z;
        const emit = b >= G0 && b < G1 ? 1 : 0;
        kit.glow(x, y - 60 * s, (220 + 160 * emit) * s, "rgba(217,119,87,A)", 0.2 + 0.25 * emit);
        kit.drawCrab(x, y, s, cr.P);
        if (b >= 43.35 && b < 44.1) kit.bang(x, y - 118 * s, 7 * s * eback(seg(b, 43.35, 43.55)), 1 - seg(b, 43.9, 44.1));

        const cu = cursorAt(b);
        const [ux, uy] = kit.proj(cm, cu.x, cu.y);
        kit.glow(ux, uy, 160 * s, "rgba(124,92,255,A)", 0.14);
        if (cu.click !== undefined) {
            const k = seg(b, cu.click, cu.click + 0.5);
            if (k > 0 && k < 1) {
                ctx.strokeStyle = `rgba(167,139,250,${0.8 * (1 - k)})`;
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(ux, uy, (8 + 46 * eout(k)) * s, 0, Math.PI * 2);
                ctx.stroke();
            }
        }

        // 两颗心：它的像素心 + 你画的线条心 → 飘起来合成一颗
        const merge = eio(seg(b, 46.2, 46.6));
        const meet = kit.proj(cm, 1420, -310);
        if (b >= 45 && b < 46.6) {
            const [hx, hy] = kit.proj(cm, 1350, -175);
            const k = eback(seg(b, 45, 45.25));
            kit.heart(lerp(hx, meet[0], merge), lerp(hy, meet[1], merge), 8 * s * k, 1);
        }
        if (b >= 45.25 && b < 46.6) {
            const p = seg(b, 45.25, 45.9);
            const [bx, by] = kit.proj(cm, HEART_AT[0], HEART_AT[1] - 40);
            const ox = lerp(bx, meet[0], merge);
            const oy = lerp(by, meet[1], merge);
            const sc = s * lerp(1, 0.4, merge);
            ctx.save();
            ctx.translate(ox, oy);
            ctx.scale(sc, sc);
            ctx.beginPath();
            for (let k = 0; k <= 60 * p; k++) {
                const [hx, hy] = heartPt((k / 60) * Math.PI * 2);
                k ? ctx.lineTo(hx, hy) : ctx.moveTo(hx, hy);
            }
            ctx.strokeStyle = C.violetSoft;
            ctx.lineWidth = 5;
            ctx.lineJoin = ctx.lineCap = "round";
            ctx.stroke();
            if (p >= 1) {
                ctx.fillStyle = `rgba(167,139,250,${0.35 * seg(b, 45.9, 46.1)})`;
                ctx.fill();
            }
            ctx.restore();
        }
        if (b >= 46.6 && b < 48) {
            const k = seg(b, 46.6, 48);
            kit.glow(meet[0], meet[1], 320 * s, "rgba(255,160,180,A)", 0.5 * (1 - k));
            kit.heart(meet[0], meet[1] - 40 * eout(k), 13 * s * eback(seg(b, 46.6, 46.85)), 1 - seg(k, 0.6, 1));
            kit.burst(66, 36, b - 46.6, 1.3, (p) => kit.sparkle(meet[0] + p.dx * 1100 * s, meet[1] + p.dy * 1100 * s, (5 + p.size * 10) * p.a * s, p.i % 2 ? C.heart : C.violetSoft, p.a));
        }

        kit.drawCursor(ux, uy, s, cu);

        // 第一张图完成时的光爆
        if (b >= REVEAL && b < REVEAL + 1.2) {
            const [fx, fy] = kit.proj(cm, FIRST.x, FIRST.y);
            kit.glow(fx, fy, 700 * s, "rgba(200,240,255,A)", 0.45 * (1 - seg(b, REVEAL, REVEAL + 1.2)));
            kit.burst(44, 40, b - REVEAL, 1.2, (p) => kit.sparkle(fx + p.dx * 1600 * s, fy + p.dy * 1600 * s, (6 + p.size * 12) * p.a * s, p.i % 3 ? "#bdf3ff" : C.orange, p.a));
        }
        // 甩镜头时的速度线
        const c1 = cam(b - 0.03);
        const c2 = cam(b + 0.03);
        const v = Math.hypot(c2.x - c1.x, c2.y - c1.y) * cm.z;
        const sp = clamp((v - 25) / 60);
        if (sp > 0) {
            const r = rng(Math.floor(b * 30));
            const ang = Math.atan2(c2.y - c1.y, c2.x - c1.x);
            ctx.save();
            ctx.translate(W / 2, H / 2);
            ctx.rotate(ang);
            for (let i = 0; i < 26; i++) {
                const yy = (r() - 0.5) * H * 1.4;
                const len = 200 + r() * 500;
                const xx = (r() - 0.5) * W * 1.2;
                ctx.fillStyle = `rgba(230,220,255,${0.12 * sp * r()})`;
                ctx.fillRect(xx - len / 2, yy, len, 2);
            }
            ctx.restore();
        }
        // 从上一幕的亮光里淡出
        const fl = 1 - seg(b, 32, 32.7);
        if (fl > 0) {
            kit.glow(W / 2, H / 2, 1400, "rgba(235,225,255,A)", 0.9 * fl);
            ctx.fillStyle = `rgba(20,16,36,${0.6 * fl})`;
            ctx.fillRect(0, 0, W, H);
        }
    }
    function rot(pt, b) {
        const th = tilt(b);
        const px = WOB.x + WOB.w / 2;
        const py = WOB.y + WOB.h / 2;
        const vx = pt[0] - px;
        const vy = pt[1] - py;
        return [px + vx * Math.cos(th) - vy * Math.sin(th), py + vx * Math.sin(th) + vy * Math.cos(th)];
    }

    return {
        cam,
        draw,
        rays: () => 1,
        waves: [[REVEAL, FIRST.x, FIRST.y]],
        lights: (b) => [
            { x: FIRST.x, y: FIRST.y, r: 1100, color: "rgba(80,190,230,A)", a: 0.16 * seg(b, 36, 39) },
            { x: 1420, y: -150, r: 1100, color: "rgba(255,150,170,A)", a: 0.2 * pulse(b, 45, 48) },
        ],
    };
}
