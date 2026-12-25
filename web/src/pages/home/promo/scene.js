// 首页宣传动画总装：画面是时间 t 的纯函数，首页实时播放和逐帧导出 mp4 共用这一份代码。
// images 以展示图短名（hero-12、wall-05…）为键，由调用方从 showcase-manifest.json 加载好传进来。
// 80 BPM、一拍 0.75s，四幕各 16 拍（12 秒），共 48 秒；每幕导出自己的音效时间点给配乐对拍。
import { BPM, BEAT, BEATS, DURATION, W, H, C, clamp, seg, rng, createKit } from "./lib.js";
import * as act1 from "./act1.js";
import * as act2 from "./act2.js";
import * as act3 from "./act3.js";
import * as act4 from "./act4.js";

export { BPM, BEAT, BEATS, DURATION, W, H };
const ACTS = [act1, act2, act3, act4];
export const SFX = ACTS.flatMap((a) => a.SFX).sort((x, y) => x[0] - y[0]);

export function createScene(ctx, images) {
    const kit = createKit(ctx, images);
    const acts = ACTS.map((a) => a.create(kit));

    // 远景：虚化的作品卡片，慢慢漂浮
    const far = (() => {
        const r = rng(21);
        const names = [...kit.names].sort(() => r() - 0.5);
        const cards = [];
        for (let i = 0; i < names.length; i++) {
            const col = i % 7;
            const row = Math.floor(i / 7);
            cards.push({ name: names[i], x: -2700 + col * 900 + (r() - 0.5) * 380, y: -1500 + row * 1000 + (r() - 0.5) * 420, w: 190 + r() * 110, rot: (r() - 0.5) * 0.12, a: 0.26 + r() * 0.16, ph: r() * 6 });
        }
        return cards;
    })();
    const dust = (() => {
        const r = rng(5);
        return Array.from({ length: 30 }, () => ({ x: r() * W, y: r() * H, r: 2 + r() * 6, v: 8 + r() * 18, warm: r() < 0.5, a: 0.06 + r() * 0.14, ph: r() * 6, depth: 0.6 + r() * 1.2 }));
    })();

    function waveAt(act, b, cm, sx, sy) {
        let k = 0;
        for (const [b0, wx, wy] of act.waves || []) {
            if (b < b0 || b > b0 + 3) continue;
            const [cx, cy] = kit.proj(cm, wx, wy);
            const d = Math.hypot(sx - cx, sy - cy);
            const r = (b - b0) * 1500 * cm.z;
            k = Math.max(k, Math.exp(-(((d - r) / 110) ** 2)) * (1 - seg(b, b0, b0 + 3)));
        }
        return k;
    }

    function background(act, b, cm, t) {
        // 场景按 1920×1080 绘制，按画布实际宽度整体缩放
        const k = ctx.canvas.width / W;
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = C.ink;
        ctx.fillRect(0, 0, W, H);
        kit.glow(W * 0.72, H * 0.28, 1150, "rgba(76,58,214,A)", 0.3);
        kit.glow(W * 0.16, H * 0.95, 950, "rgba(217,70,168,A)", 0.13);
        for (const l of act.lights?.(b) || []) {
            const [x, y] = kit.proj(cm, l.x, l.y);
            kit.glow(x, y, l.r * cm.z, l.color, l.a);
        }

        // 远景卡片（视差）
        const fz = 0.5 * Math.pow(cm.z, 0.3);
        for (const c of far) {
            const bl = kit.blurred(c.name);
            const w = c.w * fz;
            const h = (w * bl.height) / bl.width;
            const x = (c.x - cm.x * 0.25) * fz + W / 2;
            const y = (c.y + Math.sin(t * 0.35 + c.ph) * 26 - cm.y * 0.25) * fz + H / 2;
            if (x + w < -50 || x - w > W + 50 || y + h < -50 || y - h > H + 50) continue;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(c.rot + Math.sin(t * 0.2 + c.ph) * 0.02);
            ctx.globalAlpha = Math.min(0.75, c.a + 0.45 * waveAt(act, b, cm, x, y));
            kit.rr(-w / 2, -h / 2, w, h, 10 * fz);
            ctx.clip();
            ctx.drawImage(bl, -w / 2, -h / 2, w, h);
            ctx.restore();
        }
        ctx.globalAlpha = 1;

        // 斜射的光束
        const rays = act.rays?.(b) || 0;
        if (rays > 0) {
            ctx.save();
            ctx.globalCompositeOperation = "screen";
            [
                [0.62, 2600, 260, "rgba(190,170,255,A)"],
                [0.8, 2400, 180, "rgba(255,200,160,A)"],
                [0.98, 2200, 320, "rgba(170,150,255,A)"],
            ].forEach(([ang, len, wid, color], i) => {
                ctx.save();
                ctx.translate(-260, -320);
                ctx.rotate(ang + Math.sin(t * 0.25 + i * 2) * 0.03);
                ctx.scale(1, wid / len);
                kit.glow(len * 0.5, 0, len * 0.55, color, 0.11 * rays);
                ctx.restore();
            });
            ctx.restore();
        }

        // 画布网格 + 碰触后扩散开的光波
        kit.world(cm, () => {
            const x0 = cm.x - W / 2 / cm.z;
            const x1 = cm.x + W / 2 / cm.z;
            const y0 = cm.y - H / 2 / cm.z;
            const y1 = cm.y + H / 2 / cm.z;
            for (const [step, alpha] of [
                [64, 0.04 * clamp((64 * cm.z - 12) / 24)],
                [256, 0.05],
            ]) {
                if (alpha <= 0.002) continue;
                ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
                ctx.lineWidth = 1 / cm.z;
                ctx.beginPath();
                for (let x = Math.floor(x0 / step) * step; x < x1; x += step) {
                    ctx.moveTo(x, y0);
                    ctx.lineTo(x, y1);
                }
                for (let y = Math.floor(y0 / step) * step; y < y1; y += step) {
                    ctx.moveTo(x0, y);
                    ctx.lineTo(x1, y);
                }
                ctx.stroke();
            }
            if ((act.waves || []).some(([b0]) => b >= b0 && b < b0 + 3)) {
                for (let x = Math.floor(x0 / 64) * 64; x < x1; x += 64)
                    for (let y = Math.floor(y0 / 64) * 64; y < y1; y += 64) {
                        const [sx, sy] = kit.proj(cm, x, y);
                        const k = waveAt(act, b, cm, sx, sy);
                        if (k < 0.02) continue;
                        const r = (2.5 + 4.5 * k) / cm.z;
                        ctx.fillStyle = `rgba(${Math.round(167 + 50 * k)},${Math.round(139 - 20 * k)},${Math.round(250 - 120 * k)},${k})`;
                        ctx.fillRect(x - r, y - r, r * 2, r * 2);
                    }
            }
        });

        const dim = act.dim?.(b) || 0;
        if (dim > 0) {
            ctx.fillStyle = `rgba(7,6,13,${dim})`;
            ctx.fillRect(0, 0, W, H);
        }
    }

    function foreground(act, b, cm, t) {
        // 近景光尘（视差比画布更大）
        const dim = act.dim?.(b) || 0;
        for (const p of dust) {
            const x = (((p.x - cm.x * cm.z * 0.5 * p.depth + Math.sin(t * 0.3 + p.ph) * 30) % W) + W) % W;
            const y = (((p.y - p.v * t - cm.y * cm.z * 0.5 * p.depth) % H) + H) % H;
            kit.glow(x, y, p.r * 3 * p.depth, p.warm ? "rgba(255,190,140,A)" : "rgba(180,160,255,A)", p.a * (1 - dim));
        }
        const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.72);
        v.addColorStop(0, "rgba(0,0,0,0)");
        v.addColorStop(1, "rgba(0,0,0,0.5)");
        ctx.fillStyle = v;
        ctx.fillRect(0, 0, W, H);
    }

    return function render(t) {
        t = ((t % DURATION) + DURATION) % DURATION;
        const b = t / BEAT;
        const act = acts[Math.min(acts.length - 1, Math.floor(b / 16))];
        const cm = act.cam(b);
        background(act, b, cm, t);
        act.draw(b, cm, t);
        foreground(act, b, cm, t);
    };
}
