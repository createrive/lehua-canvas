/**
 * Whether an image actually carries transparency, so the canvas can back it with a checkerboard.
 * The probe downscales to a small offscreen canvas — a translucent region survives the downscale as
 * a partial alpha, so a 64px sample is enough and costs well under a millisecond per node.
 *
 * Node images are blob:/data: URLs, which stay same-origin; a remote http src would taint the
 * canvas and make getImageData throw, so failures resolve to false and simply skip the backdrop.
 *
 * The threshold is 250 rather than 255 on purpose: gpt-image-2 returns its subject at alpha 252-253
 * even when the cutout is clean, so "any pixel below 255" would put a checkerboard behind images
 * that read as fully opaque. Anything genuinely cut out has alpha 0 regions and clears 250 easily.
 */
const PROBE_EDGE = 64;
const cache = new Map<string, Promise<boolean>>();

function probe(src: string) {
    return new Promise<boolean>((resolve) => {
        const image = new Image();
        image.onload = () => {
            try {
                const scale = Math.min(1, PROBE_EDGE / Math.max(1, image.naturalWidth, image.naturalHeight));
                const canvas = document.createElement("canvas");
                canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
                canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
                const context = canvas.getContext("2d", { willReadFrequently: true });
                if (!context) return resolve(false);
                context.drawImage(image, 0, 0, canvas.width, canvas.height);
                const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
                for (let index = 3; index < data.length; index += 4) {
                    if (data[index] < 250) return resolve(true);
                }
                resolve(false);
            } catch {
                resolve(false);
            }
        };
        image.onerror = () => resolve(false);
        image.src = src;
    });
}

export function imageHasAlpha(src: string) {
    if (!src) return Promise.resolve(false);
    const cached = cache.get(src);
    if (cached) return cached;
    const pending = probe(src);
    cache.set(src, pending);
    return pending;
}

/** Classic alpha checkerboard, tinted per theme so it reads as backdrop rather than as content. */
export function checkerboardStyle(themeName: "light" | "dark") {
    const [light, dark] = themeName === "dark" ? ["#2b2825", "#232120"] : ["#ffffff", "#e2ded5"];
    return {
        backgroundImage: `conic-gradient(${dark} 0 25%, ${light} 0 50%, ${dark} 0 75%, ${light} 0)`,
        backgroundSize: "18px 18px",
        backgroundPosition: "0 0",
    };
}
