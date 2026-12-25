// 第二幕 · 搭网站（第 16-32 拍，12-24 秒）
// 你在浏览器里画线框 → 小螃蟹敲代码，代码块飞过去把首页一块块拼出来 → 一只像素虫子捣乱，两人合力抓住 → 上线，一起跳进网站的画布里。
import { C, MONO, FONT, W, H, clamp, lerp, seg, eio, eout, eback, pulse, rng, track, camTrack, motionSfx, hopSquash } from "./lib.js";
import { BROW, TERM } from "./act1.js";

const OX = BROW.x - BROW.w / 2;
const OY = BROW.y - BROW.h / 2;
const toW = (lx, ly) => [OX + lx, OY + ly];
const T2 = (b) => ({ ...TERM, x: lerp(TERM.x, 250, eio(seg(b, 16.5, 19.5))) });
const CANVAS_C = toW(580, 270);

// ---------- 线框草图（浏览器本地坐标） ----------
const rectPath = (x, y, w, h, diag) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y], ...(diag ? [[x + w, y + h]] : [])];
const squig = (x0, x1, y, a) => Array.from({ length: 13 }, (_, i) => [lerp(x0, x1, i / 12), y + (i % 2 ? -a : a)]);
const circ = (cx, cy, r) => Array.from({ length: 15 }, (_, i) => [cx + Math.cos((i / 14) * Math.PI * 2) * r, cy + Math.sin((i / 14) * Math.PI * 2) * r]);
const SKETCH = (() => {
    const raw = [
        ["nav", rectPath(24, 46, 732, 28)],
        ["hero", rectPath(40, 98, 130, 22)],
        ["hero", squig(40, 290, 168, 12)],
        [
            "hero",
            [
                [40, 226],
                [250, 226],
            ],
        ],
        ["btn", rectPath(40, 300, 128, 40)],
        ["btn", rectPath(180, 300, 118, 40)],
        ["canvas", rectPath(410, 100, 340, 340)],
        ["canvas", rectPath(440, 130, 110, 140, true)],
        ["canvas", rectPath(590, 150, 130, 100, true)],
        ["canvas", rectPath(500, 300, 120, 110, true)],
        ...[0, 1, 2, 3].map((i) => ["feat", circ(56 + i * 84, 395, 15)]),
    ];
    const r = rng(8);
    const strokes = raw.map(([g, pts]) => ({ g, pts: pts.map(([x, y]) => [x + (r() - 0.5) * 4, y + (r() - 0.5) * 4]) }));
    // 串成一条路径：画线段 + 抬笔移动（抬笔按一半长度计时）
    const segs = [];
    let prev = null;
    for (const s of strokes) {
        if (prev) segs.push({ a: prev, b: s.pts[0], draw: false });
        for (let i = 1; i < s.pts.length; i++) segs.push({ a: s.pts[i - 1], b: s.pts[i], draw: true, s });
        prev = s.pts[s.pts.length - 1];
    }
    let total = 0;
    for (const sg of segs) {
        sg.len = Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]) * (sg.draw ? 1 : 0.5);
        sg.at = total;
        total += sg.len;
    }
    return { strokes, segs, total };
})();
const SK = [16.3, 19.0];
function sketchTip(p) {
    const L = p * SKETCH.total;
    const sg = SKETCH.segs.find((s) => L < s.at + s.len) || SKETCH.segs[SKETCH.segs.length - 1];
    const f = clamp((L - sg.at) / sg.len);
    return [lerp(sg.a[0], sg.b[0], f), lerp(sg.a[1], sg.b[1], f)];
}

// ---------- 组件拼装时间（拍） ----------
const COMP = { nav: 20.5, hero: 21, btn: 21.5, canvas: 22, feat: 23.5 };
const NODES = [
    { img: "hero-07", x: 440, y: 130, w: 110, h: 140, at: 22.25 },
    { img: "wall-05", x: 590, y: 150, w: 130, h: 100, at: 22.5 },
    { img: "wall-11", x: 500, y: 300, w: 120, h: 110, at: 22.75 },
];
const TOKENS = [
    ["<Nav />", "nav", [390, 60]],
    ["<Hero />", "hero", [160, 170]],
    ["<Button />", "btn", [170, 320]],
    ["<Canvas />", "canvas", [580, 270]],
    ["<Features />", "feat", [180, 400]],
];
const LINES = [
    [
        16,
        [
            ["> ", C.orange],
            ["一起做个画布网站吧", "#fff"],
        ],
    ],
    [
        19.6,
        [
            ["● ", C.orange],
            ["好的，照着草图搭首页", "#fff"],
        ],
    ],
    [
        20.0,
        [
            ["  <", C.muted],
            ["Nav", C.violetSoft],
            [" />", C.muted],
        ],
    ],
    [
        20.5,
        [
            ["  <", C.muted],
            ["Hero ", C.violetSoft],
            ["title", C.orange],
            ["=", C.muted],
            ['"乐画"', "#9fe0a0"],
            [" />", C.muted],
        ],
    ],
    [
        21.0,
        [
            ["  <", C.muted],
            ["Button", C.violetSoft],
            [">开始创作</", "#fff"],
            ["Button", C.violetSoft],
            [">", C.muted],
        ],
    ],
    [
        21.5,
        [
            ["  <", C.muted],
            ["Canvas ", C.violetSoft],
            ["nodes", C.orange],
            ["={works} />", C.muted],
        ],
    ],
    [
        23.0,
        [
            ["  <", C.muted],
            ["Features", C.violetSoft],
            [" />", C.muted],
        ],
    ],
    [
        23.6,
        [
            ["✓ ", C.ok],
            ["首页搭好了", C.ok],
        ],
    ],
    [
        24.3,
        [
            ["✗ ", "#ff6b6b"],
            ["有只虫子溜进来了！", "#ff9b9b"],
        ],
    ],
    [
        27.3,
        [
            ["✓ ", C.ok],
            ["抓到了，已修复", C.ok],
        ],
    ],
    [
        28.1,
        [
            ["✓ ", C.ok],
            ["已上线 → canvas.lehua.chat", C.ok],
        ],
    ],
];

// ---------- 角色轨道 ----------
const KEYB = [250, 262];
const CRAB = [
    [16, -330, 330],
    [17, -150, 270, "walk"],
    [19.3, -150, 270],
    [19.9, 250, 250, "hop", 130],
    [24.6, 250, 250],
    [25.05, -60, 180, "hop", 100],
    [25.5, -400, 40, "hop", 100],
    [25.95, -380, 0, "hop", 80],
    [26.45, -560, 170, "hop", 90],
    [26.85, -560, 170],
    [27.2, -640, 100, "hop", 110],
    [28.3, -640, 100],
    [28.75, -640, 100, "hop", 70],
    [28.9, -640, 100],
    [29.35, -640, 100, "hop", 70],
    [30.2, -640, 100],
    [30.8, -440, 60, "hop", 90],
    [31.6, -390, 10, "hop", 120],
];
const BUG = [
    [24, -215, 145],
    [24.5, -846, 40, "walk"],
    [24.9, -760, -110, "walk"],
    [25.4, -470, -230, "walk"],
    [25.9, -330, -60, "walk"],
    [26.4, -600, 120, "walk"],
    [26.7, -640, 60, "walk"],
];
const CUR_KEYS = [
    [16, -640, -20],
    [SK[0], ...toW(...sketchTip(0))],
    [SK[1], ...toW(...sketchTip(1))],
    [19.6, -880, 150],
    [24.3, -880, 150],
    [25.2, -760, 150],
    [26.6, -652, 52],
    [27.3, -652, 52],
    [27.85, -700, -30],
    [28.2, -700, -30],
    [30.4, -700, -30],
    [31.6, -345, -30],
];

export const SFX = [
    [SK[0], "scribble", SK[1] - SK[0]],
    [19.0, "nod"],
    ...Array.from({ length: 29 }, (_, i) => [20 + i * 0.125, "type"]),
    ...TOKENS.map(([, g]) => [COMP[g] - 0.5, "token"]),
    ...TOKENS.map(([, g], i) => [COMP[g], "snap", i]),
    ...NODES.map((n, i) => [n.at, "node", i]),
    [24.0, "bugpop"],
    ...Array.from({ length: 21 }, (_, i) => [24 + i * 0.125, "skitter"]),
    [24.3, "alert"],
    [24.5, "knock"],
    [24.85, "glitch"],
    [26.75, "bonk"],
    [27.2, "gotcha"],
    [27.35, "fix"],
    [27.9, "five"],
    [28, "launch"],
    [30.4, "riser2"],
    [31.6, "dive"],
    ...motionSfx(CRAB),
];

// 终端新行出现时整体上滚，保证最新一行在可视区里
function termScroll(b) {
    let s = 0;
    let prev = 0;
    LINES.forEach(([at], i) => {
        const need = Math.max(0, 352 + i * 34 - 405);
        s += (need - prev) * eout(seg(b, i ? at : 19.3, (i ? at : 19.3) + 0.25));
        prev = need;
    });
    return s;
}

export function create(kit) {
    const { ctx } = kit;
    const blink = (b) => ((b + 0.4) % 2.9 < 0.1 ? "blink" : "open");

    function cam(b) {
        const c = camTrack(
            [
                [16, -420, 10, 1.05],
                [16.9, -560, -20, 1.3],
                [19.2, -560, -20, 1.3],
                [20.1, -160, -20, 0.98],
                [23.8, -380, -30, 1.1],
                [24.6, -540, -20, 1.2],
                [27.6, -560, -20, 1.24],
                [28.4, -380, -30, 0.96],
                [30.6, -420, -20, 1.0],
                [32, -370, -10, 5.2],
            ],
            b,
        );
        const k = b >= 28 ? 0.4 * (1 - seg(b, 28, 28.4)) : 0;
        return { ...c, sx: Math.sin(b * 91) * 16 * k, sy: Math.cos(b * 77) * 12 * k };
    }

    const sq = (b) => hopSquash(CRAB, b);
    function crabAt(b) {
        const p = track(CRAB, b);
        const P = { lift: p.lift, eye: blink(b), leg: -1, sq: sq(b) };
        if (p.mode === "walk" && p.u < 1) {
            P.leg = Math.floor(b * 4) % 2;
            P.bob = P.leg === 1;
        }
        if (b < 19.3) {
            const cu = cursorAt(b);
            P.tilt = clamp((cu.x - p.x) / 2500, -0.14, 0.14);
        }
        if (b >= 19 && b < 19.3) P.sq = 1 - 0.12 * Math.abs(Math.sin((b - 19) * Math.PI * 6.6));
        // 敲键盘
        if (b >= 19.95 && b < 23.6) {
            const k = Math.floor(b * 8) % 2;
            P.armL = k ? 0.45 : 0.1;
            P.armR = k ? 0.1 : 0.45;
            P.bob = Math.floor(b * 16) % 2 === 0;
        }
        if (b >= 23.6 && b < 24.2) {
            P.armL = P.armR = eout(seg(b, 23.6, 23.8));
            P.eye = "happy";
        }
        if (b >= 24.2 && b < 26.9) P.eye = "wide";
        if (b >= 27.2 && b < 28) {
            P.armL = P.armR = 1;
            P.eye = "happy";
        }
        if (b >= 28 && b < 30.2) {
            P.armL = P.armR = 1;
            P.eye = "happy";
        }
        const s = lerp(1, 0.22, eio(seg(b, 30.8, 31.6)));
        return { x: p.x, y: p.y, s, P };
    }
    function cursorAt(b) {
        let x;
        let y;
        if (b >= SK[0] && b < SK[1]) [x, y] = toW(...sketchTip(seg(b, SK[0], SK[1])));
        else ({ x, y } = track(CUR_KEYS, b));
        const click = [26.75].find((c) => b >= c - 0.05 && b < c + 0.6);
        return {
            x,
            y,
            s: lerp(1, 0.22, eio(seg(b, 30.8, 31.6))),
            rot: b > 28.3 && b < 29.6 ? Math.sin((b - 28.3) * Math.PI * 3) * 0.3 : 0,
            press: click !== undefined ? 1 - 0.15 * pulse(b, click - 0.05, click + 0.12) : 1,
            click,
        };
    }

    // ---------- 网站组件 ----------
    function appear(k, box, fn) {
        if (k <= 0) return;
        const [x, y, w, h] = box;
        ctx.save();
        ctx.translate(x + w / 2, y + h / 2);
        const s = lerp(0.8, 1, eback(k));
        ctx.scale(s, s);
        ctx.translate(-x - w / 2, -y - h / 2);
        const a = ctx.globalAlpha;
        ctx.globalAlpha = a * clamp(k * 2.5);
        fn();
        ctx.globalAlpha = a;
        ctx.restore();
        if (k < 1) {
            ctx.strokeStyle = `rgba(200,180,255,${0.9 * (1 - k)})`;
            ctx.lineWidth = 2;
            kit.rr(x - 6, y - 6, w + 12, h + 12, 10);
            ctx.stroke();
        }
    }
    const kOf = (b, at) => seg(b, at, at + 0.35);
    function btnTilt(b) {
        return 0.2 * eout(seg(b, 24.5, 24.65)) * (1 - eback(seg(b, 27.35, 27.7))) + Math.sin(b * 30) * 0.02 * (b > 24.5 && b < 27.35);
    }
    function drawSite(b, ww) {
        const glitch = b > 24.85 && b < 27.35;
        const gr = rng(Math.floor(b * 24));
        // 导航
        appear(kOf(b, COMP.nav), [0, 36, ww, 42], () => {
            ctx.fillStyle = "rgba(255,255,255,0.035)";
            ctx.fillRect(0, 36, ww, 42);
            const g = ctx.createLinearGradient(24, 47, 44, 67);
            g.addColorStop(0, C.violet);
            g.addColorStop(1, "#d946a8");
            ctx.fillStyle = g;
            kit.rr(24, 47, 20, 20, 6);
            ctx.fill();
            kit.text("乐画", 52, 57, 15, 600, "#fff");
            ["画布", "生图", "素材", "提示词"].forEach((s, i) => kit.text(s, 520 + i * 58, 57, 13, 500, C.muted));
        });
        // 标题区
        appear(kOf(b, COMP.hero), [36, 96, 330, 176], () => {
            ctx.fillStyle = "rgba(124,92,255,0.16)";
            kit.rr(40, 98, 180, 24, 12);
            ctx.fill();
            kit.text("✦ 海报 · PPT 插图 · 汇报配图", 52, 110.5, 12, 500, "#ddd6fe");
            const title = (dx, color, a) => {
                ctx.globalAlpha *= a;
                ctx.font = `700 58px ${FONT}`;
                ctx.textBaseline = "middle";
                if (color) ctx.fillStyle = color;
                else {
                    const g = ctx.createLinearGradient(40, 0, 160, 0);
                    g.addColorStop(0, "#fff");
                    g.addColorStop(0.55, "#fff");
                    g.addColorStop(1, C.violetSoft);
                    ctx.fillStyle = g;
                }
                ctx.fillText("乐画", 38 + dx, 170);
                ctx.globalAlpha /= a;
            };
            if (glitch) {
                title(-6 - gr() * 6, "rgba(255,60,90,1)", 0.7);
                title(6 + gr() * 6, "rgba(60,220,255,1)", 0.7);
                title((gr() - 0.5) * 8, null, 0.9);
            } else title(0, null, 1);
            kit.text("把 ", 40, 226, 22, 500, "#fff");
            ctx.font = `500 22px ${FONT}`;
            let x = 40 + ctx.measureText("把 ").width;
            const g2 = ctx.createLinearGradient(x, 0, x + 46, 0);
            g2.addColorStop(0, C.violetSoft);
            g2.addColorStop(1, "#f0abfc");
            ctx.fillStyle = g2;
            ctx.fillText("想法", x, 226);
            x += ctx.measureText("想法").width;
            kit.text(" 画出来", x, 226, 22, 500, "#fff");
            kit.text("写一句描述就出图，再在画布上对比、局部修改、接着迭代", 40, 262, 12, 400, C.muted);
        });
        // 按钮
        appear(kOf(b, COMP.btn), [40, 300, 258, 40], () => {
            ctx.save();
            ctx.translate(104, 320);
            ctx.rotate(btnTilt(b));
            ctx.translate(-104, -320);
            const g = ctx.createLinearGradient(40, 0, 168, 0);
            g.addColorStop(0, "#7c3aed");
            g.addColorStop(1, "#4f46e5");
            ctx.fillStyle = g;
            ctx.shadowColor = "rgba(124,92,255,0.7)";
            ctx.shadowBlur = 20;
            kit.rr(40, 300, 128, 40, 10);
            ctx.fill();
            ctx.shadowColor = "transparent";
            kit.text("开始创作 →", 104, 320, 14, 600, "#fff", { align: "center" });
            ctx.restore();
            ctx.fillStyle = "rgba(255,255,255,0.05)";
            ctx.strokeStyle = "rgba(255,255,255,0.18)";
            ctx.lineWidth = 1;
            kit.rr(180, 300, 118, 40, 10);
            ctx.fill();
            ctx.stroke();
            kit.text("生图工作台", 239, 320, 14, 500, "#eee", { align: "center" });
        });
        // 画布区
        appear(kOf(b, COMP.canvas), [410, 100, 340, 340], () => {
            ctx.fillStyle = "#0a0911";
            kit.rr(410, 100, 340, 340, 14);
            ctx.fill();
            ctx.save();
            ctx.clip();
            ctx.fillStyle = "rgba(167,139,250,0.14)";
            for (let x = 420; x < 750; x += 20) for (let y = 110; y < 440; y += 20) ctx.fillRect(x, y, 1.6, 1.6);
            const ls = seg(b, 22.85, 23.25);
            if (ls > 0) {
                ctx.strokeStyle = `rgba(167,139,250,${0.7 * ls})`;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(550, 200);
                ctx.bezierCurveTo(570, 200, 570, 200, 590, 200);
                ctx.moveTo(495, 270);
                ctx.bezierCurveTo(495, 300, 540, 285, 540, 300);
                ctx.stroke();
            }
            for (const n of NODES) {
                const k = seg(b, n.at, n.at + 0.3);
                if (k <= 0) continue;
                ctx.save();
                ctx.translate(n.x + n.w / 2, n.y + n.h / 2);
                const s = eback(k);
                ctx.scale(s, s);
                kit.rr(-n.w / 2, -n.h / 2, n.w, n.h, 8);
                ctx.save();
                ctx.clip();
                kit.cover(kit.img(n.img), -n.w / 2, -n.h / 2, n.w, n.h);
                ctx.restore();
                ctx.strokeStyle = "rgba(255,255,255,0.2)";
                ctx.stroke();
                ctx.restore();
            }
            ctx.restore();
            ctx.strokeStyle = "rgba(255,255,255,0.12)";
            ctx.lineWidth = 1;
            kit.rr(410, 100, 340, 340, 14);
            ctx.stroke();
        });
        // 功能区
        appear(kOf(b, COMP.feat), [36, 376, 340, 56], () => {
            ["⇄", "✦", "✎", "▣"].forEach((s, i) => {
                const x = 56 + i * 84;
                ctx.fillStyle = "rgba(255,255,255,0.05)";
                ctx.strokeStyle = "rgba(255,255,255,0.14)";
                ctx.beginPath();
                ctx.arc(x, 392, 15, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                kit.text(s, x, 392, 14, 600, C.violetSoft, { align: "center" });
                kit.text(["画布创作", "AI 生图", "局部改图", "素材库"][i], x, 420, 11, 400, C.muted, { align: "center" });
            });
        });
        // 修好后的提示
        const tk = seg(b, 27.35, 27.6) * (1 - seg(b, 28.6, 28.9));
        if (tk > 0) {
            ctx.globalAlpha = tk;
            ctx.fillStyle = "rgba(52,211,153,0.16)";
            ctx.strokeStyle = "rgba(52,211,153,0.6)";
            kit.rr(ww - 150, 90, 126, 30, 15);
            ctx.fill();
            ctx.stroke();
            kit.text("✓ 已修复", ww - 87, 105, 13, 600, C.ok, { align: "center", alpha: tk });
            ctx.globalAlpha = 1;
        }
    }
    function drawSketch(b) {
        if (b < SK[0]) return;
        const L = seg(b, SK[0], SK[1]) * SKETCH.total;
        ctx.lineCap = ctx.lineJoin = "round";
        for (const pass of [0, 1]) {
            ctx.lineWidth = pass ? 1.2 : 2.6;
            ctx.beginPath();
            for (const sg of SKETCH.segs) {
                if (!sg.draw || sg.at > L) continue;
                const k = COMP[sg.s.g];
                const fade = 1 - seg(b, k - 0.1, k + 0.2);
                if (fade <= 0) continue;
                const f = clamp((L - sg.at) / sg.len);
                const o = pass ? 1.5 : 0;
                ctx.moveTo(sg.a[0] + o, sg.a[1] - o);
                ctx.lineTo(lerp(sg.a[0], sg.b[0], f) + o, lerp(sg.a[1], sg.b[1], f) - o);
            }
            ctx.strokeStyle = pass ? "rgba(221,214,254,0.5)" : "rgba(167,139,250,0.9)";
            ctx.stroke();
        }
    }
    function drawBrowser(b) {
        const live = b >= 28;
        const pop = 1 + 0.04 * pulse(b, 28, 28.6);
        kit.panel(BROW, { scale: pop, border: `rgba(167,139,250,${0.3 + 0.5 * pulse(b, 28, 30)})` }, (ww, hh) => {
            ctx.fillStyle = "rgba(255,255,255,0.06)";
            kit.rr(ww / 2 - 170, 8, 340, 20, 10);
            ctx.fill();
            kit.text("canvas.lehua.chat", ww / 2, 18, 13, 500, live ? "#fff" : C.muted, { mono: true, align: "center" });
            const dot = b > 24.3 && b < 27.35 ? "#ff6b6b" : live ? C.ok : null;
            if (dot) {
                ctx.fillStyle = dot;
                ctx.beginPath();
                ctx.arc(ww / 2 - 152, 18, 4.5, 0, Math.PI * 2);
                ctx.fill();
            }
            if (live) {
                const k = eback(seg(b, 28, 28.4));
                ctx.globalAlpha = k;
                ctx.fillStyle = "rgba(52,211,153,0.18)";
                kit.rr(ww / 2 + 180, 7, 60, 22, 11);
                ctx.fill();
                kit.text("已上线", ww / 2 + 210, 18, 12, 600, C.ok, { align: "center", alpha: k });
                ctx.globalAlpha = 1;
            }
            const blank = 1 - seg(b, 16, 16.5);
            if (blank > 0) {
                ctx.fillStyle = `rgba(167,139,250,${0.08 * blank})`;
                for (let x = 24; x < ww; x += 28) for (let y = 60; y < hh; y += 28) ctx.fillRect(x, y, 2, 2);
                kit.text("空白页面，等你来画", ww / 2, hh / 2 + 18, 18, 400, C.muted, { align: "center", alpha: 0.35 * blank });
            }
            drawSketch(b);
            drawSite(b, ww, hh);
            // 上线时扫过的一道光
            const sw = seg(b, 28, 28.7);
            if (sw > 0 && sw < 1) {
                const gx = lerp(-300, ww + 300, eio(sw));
                const g = ctx.createLinearGradient(gx - 160, 0, gx + 160, hh);
                g.addColorStop(0, "rgba(255,255,255,0)");
                g.addColorStop(0.5, "rgba(230,220,255,0.28)");
                g.addColorStop(1, "rgba(255,255,255,0)");
                ctx.fillStyle = g;
                ctx.fillRect(0, 0, ww, hh);
            }
        });
    }

    // ---------- 终端 ----------
    function drawTerminal(b) {
        const T = T2(b);
        kit.panel(T, { border: "rgba(217,119,87,0.3)" }, (ww, hh) => {
            kit.text("zsh — lehua-canvas", ww / 2, 18, 14, 500, C.muted, { mono: true, align: "center", alpha: 0.7 });
            const shown = LINES.filter(([at]) => b >= at);
            const scroll = termScroll(b);
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 40, ww, hh - 40);
            ctx.clip();
            ctx.translate(0, -scroll);
            let hx = 32;
            ctx.font = `500 24px ${MONO}`;
            ctx.textBaseline = "middle";
            for (const [s, color] of [
                ["~/lehua-canvas ", C.violetSoft],
                ["$ ", C.muted],
                ["claude", "#fff"],
            ]) {
                ctx.fillStyle = color;
                ctx.fillText(s, hx, 78);
                hx += ctx.measureText(s).width;
            }
            ctx.strokeStyle = "rgba(217,119,87,0.75)";
            ctx.lineWidth = 2;
            kit.rr(28, 112, ww - 56, 184, 12);
            ctx.stroke();
            kit.text("Claude Code", 250, 162, 32, 700, "#fff", { mono: true });
            kit.text("Opus 5.5", 250, 206, 21, 500, C.muted, { mono: true });
            kit.text("~/lehua-canvas", 250, 240, 21, 500, C.muted, { mono: true });
            if (b < 19.3) {
                kit.text(">", 36, 352, 24, 500, C.orange, { mono: true });
                kit.text('Try "一起做个画布网站吧"', 70, 352, 22, 400, C.muted, { mono: true, alpha: 0.75 });
            }
            shown.forEach(([at, parts], i) => {
                if (i === 0 && b < 19.3) return;
                const y = 352 + i * 34;
                const typing = i === 1 ? clamp((b - at) / 0.4) : 1;
                let x = 28;
                ctx.font = `500 20px ${MONO}`;
                ctx.textBaseline = "middle";
                let budget = Math.round(typing * parts.reduce((n, [s]) => n + s.length, 0));
                for (const [s, color] of parts) {
                    const piece = s.slice(0, Math.max(0, budget));
                    budget -= s.length;
                    ctx.fillStyle = i === 0 && b < 19.3 ? C.muted : color;
                    ctx.fillText(piece, x, y);
                    x += ctx.measureText(piece).width;
                }
                ctx.globalAlpha = 1 - seg(b, i ? at : 19.3, (i ? at : 19.3) + 0.3);
                ctx.fillStyle = "rgba(217,119,87,0.25)";
                ctx.fillRect(0, y - 16, ww, 32);
                ctx.globalAlpha = 1;
            });
            ctx.restore();
        });
    }
    function drawKeyboard(b) {
        const k = eout(seg(b, 19.5, 19.9)) * (1 - seg(b, 24.4, 24.7));
        if (k <= 0) return;
        const [x, y] = KEYB;
        ctx.save();
        ctx.globalAlpha = k;
        ctx.translate(x, y);
        ctx.scale(k, k);
        ctx.fillStyle = "#1c1826";
        ctx.strokeStyle = "rgba(255,255,255,0.15)";
        kit.rr(-110, -16, 220, 34, 8);
        ctx.fill();
        ctx.stroke();
        const r = rng(Math.floor(b * 16));
        for (let row = 0; row < 3; row++)
            for (let i = 0; i < 12; i++) {
                const lit = b > 19.95 && b < 23.6 && r() < 0.12;
                ctx.fillStyle = lit ? C.orange : "rgba(255,255,255,0.14)";
                ctx.fillRect(-100 + i * 17, -10 + row * 9, 13, 6);
            }
        ctx.restore();
    }

    // ---------- 代码块飞行 ----------
    function drawTokens(b) {
        const T = T2(b);
        TOKENS.forEach(([label, g, [lx, ly]]) => {
            const end = COMP[g];
            const k = seg(b, end - 0.5, end);
            if (k <= 0 || k >= 1) return;
            const line = LINES.findIndex(([at]) => Math.abs(at - (end - 0.5)) < 0.2);
            const sx = T.x - T.w / 2 + 120;
            const sy = T.y - T.h / 2 + 352 + line * 34 - termScroll(b);
            const [ex, ey] = toW(lx, ly);
            const at = (u) => {
                const e = eio(u);
                return [lerp(sx, ex, e), lerp(sy, ey, e) - Math.sin(Math.PI * u) * 180];
            };
            for (let j = 5; j >= 0; j--) {
                const u = clamp(k - j * 0.04);
                const [x, y] = at(u);
                if (j) kit.sparkle(x, y, 6 - j * 0.6, j % 2 ? C.orange : "#ffd2b8", 0.6 * (1 - j / 6));
                else {
                    kit.glow(x, y, 70, "rgba(217,119,87,A)", 0.5);
                    kit.text(label, x, y, 24, 700, "#ffd9c7", { mono: true, align: "center" });
                }
            }
        });
    }

    // ---------- 像素虫 ----------
    const BUGPIX = [".X...X.", "..XXX..", ".XXXXX.", "XXXXXXX", ".XXXXX."];
    function bugAt(b) {
        if (b < 24 || b >= 27.2) return null;
        const p = track(BUG, b);
        return { x: p.x, y: p.y, moving: p.mode === "walk" && p.u < 1, stun: b >= 26.75 };
    }
    function drawBug(b) {
        const bg = bugAt(b);
        if (!bg) return;
        const u = 6 * eback(seg(b, 24, 24.2));
        ctx.save();
        ctx.translate(bg.x, bg.y);
        if (bg.moving) ctx.rotate(Math.sin(b * 50) * 0.15);
        BUGPIX.forEach((row, j) =>
            [...row].forEach((ch, i) => {
                if (ch !== "X") return;
                ctx.fillStyle = j === 2 && (i === 2 || i === 4) ? "#10200f" : "#7ee081";
                ctx.fillRect((i - 3.5) * u, (j - 3) * u, u + 0.4, u + 0.4);
            }),
        );
        const lp = bg.moving ? Math.floor(b * 16) % 2 : 0;
        ctx.fillStyle = "#5bbf62";
        [-3, -1, 1, 3].forEach((i, k) => ctx.fillRect((i - 0.5 + ((k + lp) % 2 ? 0.3 : -0.3)) * u, 2 * u, u * 0.7, u));
        ctx.restore();
        if (bg.stun) {
            for (let i = 0; i < 3; i++) {
                const a = b * 9 + (i * Math.PI * 2) / 3;
                kit.sparkle(bg.x + Math.cos(a) * 34, bg.y - 38 + Math.sin(a) * 10, 8, "#ffe08a", 1);
            }
        }
    }

    // ---------- 上线彩带 ----------
    function drawConfetti(b) {
        const t = b - 28;
        if (t < 0 || t > 3) return;
        const r = rng(77);
        for (let i = 0; i < 110; i++) {
            const x0 = OX + r() * BROW.w;
            const vx = (r() - 0.5) * 700;
            const vy = -500 - r() * 700;
            const size = 8 + r() * 10;
            const spin = (r() - 0.5) * 10;
            const col = [C.orange, C.violetSoft, "#fff", "#f0abfc", C.ok][i % 5];
            const x = x0 + vx * t;
            const y = OY + vy * t + 520 * t * t;
            ctx.save();
            ctx.globalAlpha = 1 - seg(t, 2.2, 3);
            ctx.translate(x, y);
            ctx.rotate(spin * t);
            ctx.scale(1, Math.cos(spin * t * 1.3));
            ctx.fillStyle = col;
            ctx.fillRect(-size / 2, -size / 4, size, size / 2);
            ctx.restore();
        }
    }

    function draw(b, cm) {
        kit.world(cm, () => {
            drawTerminal(b);
            drawBrowser(b);
            drawBug(b);
            drawTokens(b);
            drawConfetti(b);
        });
        const cr = crabAt(b);
        const cu = cursorAt(b);
        {
            const [x, y] = kit.proj(cm, cr.x, cr.y);
            const s = cr.s * cm.z;
            kit.glow(x, y - 60 * s, 220 * s, "rgba(217,119,87,A)", 0.2 + 0.15 * (b > 19.9 && b < 23.6));
            kit.drawCrab(x, y, s, cr.P);
            // 小螃蟹站在键盘后面：键盘压在它身前
            if (b >= 19.5 && b < 24.7) kit.world(cm, () => drawKeyboard(b));
            if (b >= 24.2 && b < 25) kit.bang(x, y - 118 * s, 7 * s * eback(seg(b, 24.2, 24.4)), 1 - seg(b, 24.8, 25));
        }
        {
            const [x, y] = kit.proj(cm, cu.x, cu.y);
            kit.glow(x, y, 160 * cm.z * cu.s, "rgba(124,92,255,A)", 0.14);
            if (cu.click !== undefined) {
                const k = seg(b, cu.click, cu.click + 0.55);
                if (k > 0 && k < 1) {
                    ctx.strokeStyle = `rgba(167,139,250,${0.8 * (1 - k)})`;
                    ctx.lineWidth = 3;
                    ctx.beginPath();
                    ctx.arc(x, y, (8 + 50 * eout(k)) * cm.z, 0, Math.PI * 2);
                    ctx.stroke();
                }
            }
            kit.drawCursor(x, y, cm.z * cu.s, cu);
        }
        // 抓到虫子：一团绿色的小火花
        if (b >= 27.2 && b < 28.4) {
            const [x, y] = kit.proj(cm, -640, 60);
            kit.burst(12, 30, b - 27.2, 1.1, (p) => kit.sparkle(x + p.dx * 900 * cm.z, y + p.dy * 900 * cm.z, (5 + p.size * 9) * p.a * cm.z, p.i % 2 ? C.ok : "#fff", p.a));
        }
        // 击掌
        if (b >= 27.9 && b < 29) {
            const [x, y] = kit.proj(cm, -700, -30);
            kit.glow(x, y, 260, "rgba(255,200,160,A)", 0.4 * pulse(b, 27.9, 29));
            kit.burst(15, 26, b - 27.9, 1.1, (p) => kit.sparkle(x + p.dx * 700, y + p.dy * 700, (4 + p.size * 8) * p.a, p.i % 2 ? C.orange : C.violetSoft, p.a));
        }
        // 扎进画布：亮光收尾，交给第三幕
        const fl = seg(b, 31.55, 32);
        if (fl > 0) {
            const [x, y] = kit.proj(cm, ...CANVAS_C);
            kit.glow(x, y, 1400, "rgba(235,225,255,A)", 0.9 * fl);
            ctx.fillStyle = `rgba(20,16,36,${0.6 * fl})`;
            ctx.fillRect(0, 0, W, H);
        }
    }

    return {
        cam,
        draw,
        rays: () => 1,
        waves: [[28, -560, -280]],
        lights: (b) => [
            { x: T2(b).x, y: TERM.y, r: 1000, color: "rgba(217,119,87,A)", a: 0.14 + 0.08 * (b > 19.9 && b < 23.6) },
            { x: BROW.x, y: BROW.y, r: 1100, color: "rgba(124,92,255,A)", a: 0.2 + 0.25 * pulse(b, 28, 31) },
        ],
    };
}
