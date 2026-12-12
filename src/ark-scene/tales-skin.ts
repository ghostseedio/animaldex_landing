/**
 * Lane C34-TALES, round 3: a film-only clean-up of a species' skin (its near model's base-colour texture), applied
 * in the tales page at load, never to the live asset.
 *
 * The brown bear's albedo is a projection-baked atlas with smeared patches: a photo stretched along one direction,
 * drawn on the body as hard light and dark bands across its back and head (the owner saw "banded stripes" in every
 * bear close-up). They are what a structure tensor calls coherent (one strong direction) and strong (high contrast);
 * real fur and a leopard's spots are neither, so only those patches are blended toward a soft version of themselves.
 * The real fix is a repainted or regenerated albedo, for the asset's owner.
 */

export type SkinFlatten = {
    /** Coherence (0-1) where a patch starts to count as a smear, and where it fully does. */
    cohLo: number;
    cohHi: number;
    /** Strength: the quantile of the texture's gradient energy that counts as fully strong. */
    energyQ: number;
    /** Strength ramp (of that reference) from not counted to fully counted. */
    energyLo: number;
    energyHi: number;
    /** How far a smear is blended toward the soft version (0-1). */
    amount: number;
    /** Blur radii (px): the tensor's window, the soft version's. */
    window: number;
    soft: number;
};

export const SKIN_FLATTEN_DEFAULT: SkinFlatten = {cohLo: 0.5, cohHi: 0.8, energyQ: 0.5, energyLo: 0.1, energyHi: 0.4, amount: 1, window: 6, soft: 8};

/** A separable Gaussian (three box passes) of a float field, in place of nothing: a new array. */
function blur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
    // (three boxes of this radius approximate a Gaussian of `sigma`)
    const r = Math.max(1, Math.round(Math.sqrt((12 * sigma * sigma) / 3 + 1) / 2));
    let a = Float32Array.from(src);
    let b = new Float32Array(src.length);
    for (let pass = 0; pass < 3; pass++) {
        for (let y = 0; y < h; y++) {
            let acc = 0;
            for (let x = -r; x <= r; x++) acc += a[y * w + Math.min(w - 1, Math.max(0, x))];
            for (let x = 0; x < w; x++) {
                b[y * w + x] = acc / (2 * r + 1);
                acc += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)];
            }
        }
        for (let x = 0; x < w; x++) {
            let acc = 0;
            for (let y = -r; y <= r; y++) acc += b[Math.min(h - 1, Math.max(0, y)) * w + x];
            for (let y = 0; y < h; y++) {
                a[y * w + x] = acc / (2 * r + 1);
                acc += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
            }
        }
    }
    b = a;
    return b;
}

const smooth = (x: number, lo: number, hi: number) => {
    const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
};

/** The skin's smeared patches softened, in place (RGBA, `w` x `h`). Returns the share of the texture touched (0-1). */
export function flattenSmears(px: Uint8ClampedArray | Uint8Array, w: number, h: number, o: SkinFlatten = SKIN_FLATTEN_DEFAULT): number {
    const n = w * h;
    const L = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255;
    const at = (x: number, y: number) => L[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
    const j11 = new Float32Array(n);
    const j22 = new Float32Array(n);
    const j12 = new Float32Array(n);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
            const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
            const i = y * w + x;
            j11[i] = gx * gx;
            j22[i] = gy * gy;
            j12[i] = gx * gy;
        }
    const a11 = blur(j11, w, h, o.window);
    const a22 = blur(j22, w, h, o.window);
    const a12 = blur(j12, w, h, o.window);
    const energy = new Float32Array(n);
    for (let i = 0; i < n; i++) energy[i] = a11[i] + a22[i];
    const sorted = Float32Array.from(energy).sort();
    const eRef = sorted[Math.min(n - 1, Math.floor(n * o.energyQ))] + 1e-6;
    let mask = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const coh = Math.sqrt((a11[i] - a22[i]) ** 2 + 4 * a12[i] ** 2) / (energy[i] + 1e-6);
        mask[i] = smooth(coh, o.cohLo, o.cohHi) * smooth(energy[i] / eRef, o.energyLo, o.energyHi);
    }
    mask = blur(mask, w, h, 2);
    let touched = 0;
    for (let c = 0; c < 3; c++) {
        const ch = new Float32Array(n);
        for (let i = 0; i < n; i++) ch[i] = px[i * 4 + c];
        const soft = blur(ch, w, h, o.soft);
        for (let i = 0; i < n; i++) {
            const k = o.amount * mask[i];
            px[i * 4 + c] = Math.round(ch[i] * (1 - k) + soft[i] * k);
        }
    }
    for (let i = 0; i < n; i++) touched += mask[i];
    return touched / n;
}
