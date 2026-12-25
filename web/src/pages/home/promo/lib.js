// 各幕共用的常量、数学工具和绘制原语。

export const BPM = 80;
export const BEAT = 60 / BPM;
export const BEATS = 64;
export const DURATION = BEATS * BEAT;
export const W = 1920;
export const H = 1080;

export const C = {
    ink: "#07060d",
    orange: "#D97757",
    violet: "#7c5cff",
    violetSoft: "#a78bfa",
    text: "#f5f3ff",
    muted: "#a09bbb",
    note: "#fff3d6",
    pen: "#5b3fd0",
    eye: "#16101a",
    heart: "#ff8a9a",
    ok: "#34d399",
    panel: "#0e0c15",
    panelBar: "#191623",
};
export const FONT = '"PingFang SC","Microsoft YaHei UI","Microsoft YaHei","Noto Sans SC",sans-serif';
export const MONO = '"SF Mono","Cascadia Mono",Consolas,Menlo,monospace';
export const CLAUDE_LOGO =
    "m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z";

// ---------- 数学 ----------
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const seg = (b, a, c) => clamp((b - a) / (c - a));
export const eio = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const eout = (t) => 1 - Math.pow(1 - t, 3);
export const esine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
export const eback = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2));
export const pulse = (b, a, c) => Math.sin(Math.PI * seg(b, a, c));
export function rng(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// 关键帧轨道：[拍, x, y, 模式, 跳跃高度]，walk 匀速、hop 抛物线、默认缓动；位置不变即停留。
export function track(keys, b) {
    let prev = keys[0];
    if (b <= prev[0]) return { x: prev[1], y: prev[2], lift: 0, mode: null, u: 1 };
    for (let i = 1; i < keys.length; i++) {
        const k = keys[i];
        if (b < k[0]) {
            const u = (b - prev[0]) / (k[0] - prev[0]);
            const mode = k[3] || "ease";
            const e = mode === "walk" ? u : mode === "hop" ? esine(u) : eio(u);
            return { x: lerp(prev[1], k[1], e), y: lerp(prev[2], k[2], e), lift: mode === "hop" ? Math.sin(Math.PI * u) * k[4] : 0, mode, u };
        }
        prev = k;
    }
    return { x: prev[1], y: prev[2], lift: 0, mode: null, u: 1 };
}
// 相机轨道：[拍, x, y, 缩放]，缩放按对数插值
export function camTrack(keys, b) {
    for (let i = 1; i < keys.length; i++) {
        if (b < keys[i][0] || i === keys.length - 1) {
            const [b0, x0, y0, z0] = keys[i - 1];
            const [b1, x1, y1, z1] = keys[i];
            const e = eio(seg(b, b0, b1));
            return { x: lerp(x0, x1, e), y: lerp(y0, y1, e), z: Math.exp(lerp(Math.log(z0), Math.log(z1), e)) };
        }
    }
}
// 轨道里的步行 / 跳跃 → 音效时间点
export function motionSfx(keys) {
    const s = [];
    for (let i = 1; i < keys.length; i++) {
        const [a] = keys[i - 1];
        const [e, , , mode] = keys[i];
        if (mode === "walk") for (let x = a; x < e - 0.01; x += 0.25) s.push([x, "step"]);
        if (mode === "hop") s.push([a, "hop"], [e, "land"]);
    }
    return s;
}
export function hopSquash(keys, b) {
    for (let i = 1; i < keys.length; i++) {
        if (keys[i][3] !== "hop") continue;
        const a = keys[i - 1][0];
        const e = keys[i][0];
        if (b > a - 0.14 && b <= a) return 1 - 0.14 * seg(b, a - 0.14, a);
        if (b > a && b < e) return 1.07;
        if (b >= e && b < e + 0.16) return 1 - 0.14 * (1 - seg(b, e, e + 0.16));
    }
    return 1;
}

// ---------- 绘制原语 ----------
export function createKit(ctx, images) {
    const kit = { ctx, names: Object.keys(images) };
    const img = (kit.img = (name) => images[name]);
    kit.logo = new Path2D(CLAUDE_LOGO);

    kit.proj = (cm, x, y) => [(x - cm.x) * cm.z + W / 2 + (cm.sx || 0), (y - cm.y) * cm.z + H / 2 + (cm.sy || 0)];
    kit.world = (cm, fn) => {
        ctx.save();
        ctx.translate(W / 2 + (cm.sx || 0), H / 2 + (cm.sy || 0));
        ctx.scale(cm.z, cm.z);
        ctx.translate(-cm.x, -cm.y);
        fn();
        ctx.restore();
    };
    kit.rr = (x, y, w, h, r) => {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
    };
    kit.cover = (im, x, y, w, h) => {
        const iw = im.naturalWidth || im.width;
        const ih = im.naturalHeight || im.height;
        const r = w / h;
        let sw = iw;
        let sh = ih;
        if (iw / ih > r) sw = ih * r;
        else sh = iw / r;
        ctx.drawImage(im, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
    };
    // 预先模糊好的小图，远景用
    const blurCache = {};
    kit.blurred = (name) => {
        if (blurCache[name]) return blurCache[name];
        const im = img(name);
        const c = document.createElement("canvas");
        c.width = 180;
        c.height = Math.round((180 * im.naturalHeight) / im.naturalWidth);
        const g = c.getContext("2d");
        g.filter = "blur(5px)";
        g.drawImage(im, -10, -10, c.width + 20, c.height + 20);
        return (blurCache[name] = c);
    };
    // 把图片按 cover 方式缩成 cols×rows 个色块，粒子拼图用
    kit.sample = (name, cols, rows) => {
        const c = document.createElement("canvas");
        c.width = cols;
        c.height = rows;
        const g = c.getContext("2d");
        const im = img(name);
        const r = cols / rows;
        let sw = im.naturalWidth;
        let sh = im.naturalHeight;
        if (sw / sh > r) sw = sh * r;
        else sh = sw / r;
        g.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, 0, 0, cols, rows);
        const d = g.getImageData(0, 0, cols, rows).data;
        return Array.from({ length: cols * rows }, (_, i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]);
    };
    // 方形缩略图（cover 裁切），作品墙大量小卡片用
    const thumbCache = {};
    kit.thumb = (name) => {
        if (thumbCache[name]) return thumbCache[name];
        const c = document.createElement("canvas");
        c.width = c.height = 160;
        const g = c.getContext("2d");
        const im = img(name);
        const m = Math.min(im.naturalWidth, im.naturalHeight);
        g.drawImage(im, (im.naturalWidth - m) / 2, (im.naturalHeight - m) / 2, m, m, 0, 0, 160, 160);
        return (thumbCache[name] = c);
    };
    kit.glow = (x, y, r, color, a) => {
        if (a <= 0.001 || r <= 0) return;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, color.replace("A", a));
        g.addColorStop(1, color.replace("A", 0));
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    kit.sparkle = (x, y, s, color, a) => {
        if (a <= 0 || s <= 0) return;
        const a0 = ctx.globalAlpha;
        ctx.globalAlpha = a0 * a;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x, y - s);
        ctx.quadraticCurveTo(x, y, x + s, y);
        ctx.quadraticCurveTo(x, y, x, y + s);
        ctx.quadraticCurveTo(x, y, x - s, y);
        ctx.quadraticCurveTo(x, y, x, y - s);
        ctx.fill();
        ctx.globalAlpha = a0;
    };
    const HEART = [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."];
    kit.heart = (x, y, u, a) => {
        if (a <= 0) return;
        ctx.globalAlpha = a;
        ctx.fillStyle = C.heart;
        HEART.forEach((row, j) => [...row].forEach((ch, i) => ch === "X" && ctx.fillRect(x + (i - 3.5) * u, y + (j - 3) * u, u + 0.5, u + 0.5)));
        ctx.globalAlpha = 1;
    };
    kit.bang = (x, y, u, a) => {
        if (a <= 0) return;
        ctx.globalAlpha = a;
        ctx.fillStyle = "#ffd28a";
        ctx.fillRect(x - u / 2, y - 5 * u, u, 3 * u);
        ctx.fillRect(x - u / 2, y - 1.2 * u, u, u);
        ctx.globalAlpha = 1;
    };
    // 确定性的粒子爆散：t 为爆发后经过的拍数
    kit.burst = (seed, n, t, life, fn) => {
        if (t < 0 || t > life) return;
        const r = rng(seed);
        for (let i = 0; i < n; i++) {
            const ang = r() * Math.PI * 2;
            const sp = 0.3 + r() * 0.7;
            const size = r();
            const hue = r();
            const spin = (r() - 0.5) * 8;
            const k = (1 - Math.exp(-t * 2.6)) / 2.6;
            fn({ dx: Math.cos(ang) * sp * k, dy: Math.sin(ang) * sp * k, size, hue, a: 1 - t / life, rot: spin * t, i });
        }
    };

    // Clawd：18×5 的像素网格，每格宽 u 高 2u（终端半块字符的比例）；(x, y) 是脚底中心
    kit.drawCrab = (x, y, s, P) => {
        const u = 10 * s;
        ctx.save();
        ctx.translate(x + (P.dx || 0) * s, y);
        if (!P.noShadow) {
            ctx.fillStyle = "rgba(0,0,0,0.32)";
            ctx.beginPath();
            ctx.ellipse(0, 0, 8.5 * u * (1 - Math.min(0.5, (P.lift || 0) / 300)), 1.3 * u, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.translate(0, -(P.lift || 0) * s);
        ctx.rotate(P.tilt || 0);
        const sq = P.sq || 1;
        ctx.scale(1 / Math.sqrt(sq), sq);
        const sit = P.sit || 0;
        const bob = (P.bob ? -0.4 : 0) + sit * 2;
        const rows = P.rows ?? 5;
        const R = (px, py, pw, ph) => ctx.fillRect(px * u, (py + bob) * u, pw * u + 0.6, ph * u + 0.6);
        ctx.globalAlpha = P.alpha ?? 1;
        ctx.fillStyle = C.orange;
        const legH = 2 * (1 - sit);
        if (rows >= 5 && legH > 0.05) [-5, -3, 2, 4].forEach((lx, i) => R(lx, -2, 1, legH - (P.leg >= 0 && i % 2 === P.leg ? 0.8 : 0)));
        // 逐行显现（终端里一行行打印出来）
        if (rows >= 1) R(-6, -10, 12, 2);
        if (rows >= 2) R(-6, -8, 12, 2);
        if (rows >= 3) R(-6, -6, 12, 2);
        if (rows >= 4) R(-6, -4, 12, 2);
        const aL = P.armL || 0;
        const aR = P.armR || 0;
        if (rows >= 3) {
            R(-8, -6 - 6 * aL, 2, 2 + 2 * aL);
            R(6, -6 - 6 * aR, 2, 2 + 2 * aR);
        }
        ctx.fillStyle = C.eye;
        if (rows >= 2)
            for (const cx of [-3.5, 3.5]) {
                if (P.eye === "blink") R(cx - 0.5, -6.7, 1, 0.6);
                else if (P.eye === "happy") {
                    R(cx - 0.85, -7.7, 1.7, 0.6);
                    R(cx - 0.85, -7.1, 0.55, 0.6);
                    R(cx + 0.3, -7.1, 0.55, 0.6);
                } else if (P.eye === "wide") R(cx - 0.7, -8.4, 1.4, 2.6);
                else R(cx - 0.5, -8, 1, 2);
            }
        ctx.restore();
        ctx.globalAlpha = 1;
    };

    kit.drawCursor = (x, y, s, o = {}) => {
        const press = o.press ?? 1;
        const tag = o.tag ?? 1;
        ctx.save();
        ctx.globalAlpha = o.alpha ?? 1;
        ctx.translate(x, y);
        ctx.scale(s * press, s * press);
        ctx.rotate(o.rot || 0);
        ctx.shadowColor = "rgba(0,0,0,0.45)";
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 3;
        ctx.beginPath();
        [
            [0, 0],
            [0, 33],
            [8.5, 25.5],
            [14, 38],
            [20, 35.5],
            [14.5, 23.5],
            [25, 23.5],
        ].forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.closePath();
        ctx.fillStyle = C.violet;
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.lineJoin = "round";
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = "#fff";
        ctx.stroke();
        if (tag > 0.01) {
            ctx.font = `600 15px ${FONT}`;
            const tw = ctx.measureText("createrive").width;
            const w = (tw + 20) * eout(tag);
            ctx.fillStyle = C.violet;
            kit.rr(20, 38, w, 26, 8);
            ctx.fill();
            ctx.save();
            ctx.clip();
            ctx.fillStyle = "#fff";
            ctx.textBaseline = "middle";
            ctx.fillText("createrive", 30, 51.5);
            ctx.restore();
        }
        ctx.restore();
    };

    kit.text = (str, x, y, size, weight, color, o = {}) => {
        const a0 = ctx.globalAlpha;
        ctx.globalAlpha = a0 * (o.alpha ?? 1);
        ctx.font = `${weight} ${size}px ${o.mono ? MONO : FONT}`;
        ctx.letterSpacing = `${o.spacing || 0}px`;
        ctx.fillStyle = color;
        ctx.textBaseline = "middle";
        ctx.textAlign = o.align || "left";
        if (o.shadow) {
            ctx.shadowColor = "rgba(0,0,0,0.6)";
            ctx.shadowBlur = o.shadow;
        }
        ctx.fillText(str, x, y);
        ctx.shadowColor = "transparent";
        ctx.textAlign = "left";
        ctx.letterSpacing = "0px";
        ctx.globalAlpha = a0;
    };

    // 浮动窗口面板（终端 / 浏览器）：中心 (x, y)，返回后在面板本地坐标（左上角为原点）里画内容
    kit.panel = (p, o, content) => {
        const { w, h } = p;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(o.scale ?? 1, o.scale ?? 1);
        ctx.globalAlpha = o.alpha ?? 1;
        const ww = w * (o.sw ?? 1);
        const hh = Math.max(36, h * (o.sh ?? 1));
        ctx.translate(-ww / 2, -hh / 2);
        ctx.shadowColor = "rgba(0,0,0,0.55)";
        ctx.shadowBlur = 60;
        ctx.shadowOffsetY = 24;
        ctx.fillStyle = C.panel;
        kit.rr(0, 0, ww, hh, 16);
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.save();
        ctx.clip();
        ctx.fillStyle = C.panelBar;
        ctx.fillRect(0, 0, ww, 36);
        ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => {
            ctx.fillStyle = c;
            ctx.globalAlpha = (o.alpha ?? 1) * 0.75;
            ctx.beginPath();
            ctx.arc(22 + i * 20, 18, 6, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = o.alpha ?? 1;
        if (o.sw >= 1 || o.sw === undefined) content?.(ww, hh);
        ctx.restore();
        const hl = ctx.createLinearGradient(0, 0, 0, hh);
        hl.addColorStop(0, "rgba(255,255,255,0.22)");
        hl.addColorStop(0.25, "rgba(255,255,255,0.06)");
        hl.addColorStop(1, "rgba(255,255,255,0.03)");
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = hl;
        kit.rr(0, 0, ww, hh, 16);
        ctx.stroke();
        ctx.strokeStyle = o.border || "rgba(255,255,255,0.08)";
        kit.rr(0.75, 0.75, ww - 1.5, hh - 1.5, 15.5);
        ctx.stroke();
        ctx.restore();
        ctx.globalAlpha = 1;
    };
    return kit;
}
