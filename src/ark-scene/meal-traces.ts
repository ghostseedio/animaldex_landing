/**
 * What a meal leaves on the ground (`meals.ts` traceOf, `live-meals.ts` traces): a few feathers, a tuft or two of fur,
 * a scatter of scales, and the grass pressed flat where a bigger animal fed. Small and quiet: flat bits lying on the
 * ground, lit like the ground, laid out by the meal's seed so every viewer sees the same scatter, fading by rule.
 * STRUGGLE: a small dark stain on the ground where a carcass was fed on (`stain`, behind `arkBlood`), fading with it.
 * SEE-IT (coordinator 70: "the flat beige ovals read as nothing"): fur and feathers are drawn as what they are, a torn
 * tuft of hairs and a plucked feather, small and irregular, in the eaten one's own coat colour (`coatTint`, from its
 * model's texture), a few of them, lifting and turning a little in the wind. Five draw calls.
 */

import {type BufferGeometry, CanvasTexture, Color, DoubleSide, DynamicDrawUsage, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, MeshLambertMaterial, OctahedronGeometry, PlaneGeometry, Quaternion, SRGBColorSpace, type Texture, Vector3} from "three";
import {mealRandom, type TraceKind} from "@/ark-scene/meals";
import {arkBloodOn, BLOOD_FRESH_HEX} from "@/ark-scene/blood-setting";

/**
 * `dung`: a land mammal's droppings (`dung.ts`): a few dark pellets or a pat on a damp patch, drawn with the meals' traces
 * (`fresh`, 0–1: the flies over a fresh one). `urine`: its wet patch, `size` across as it dries (no bits).
 */
/** A stain's red, fresh and dried (sRGB), and how opaque one is at most (the owner 12-05: it was 0.55 of a near-black brown). */
const STAIN_FRESH = new Color(BLOOD_FRESH_HEX);
const STAIN_DRIED = new Color(0x3a0d0a);
const STAIN_OPACITY = 0.8;

export type TraceDraw = {key: string; x: number; y: number; z: number; kind: TraceKind | "dung" | "bones" | "urine"; flattened: boolean; fresh?: number; size: number; amount: number; alpha: number; seed: string; /** STRUGGLE: a blood stain where it was fed on (0–1 as it builds), behind `arkBlood`. */ stain?: number; /** Its blood's freshness (1 fresh red … 0 dried, `bloodFresh`); absent: dried. */ bloodFresh?: number; /** SEE-IT: the eaten one's model (its coat colour for its tufts and feathers). */ slug?: string};

/**
 * SEE-IT: how its fur and feathers lie: how many (at full), their length (m) on a prey the trace's reference size, their
 * colours where its own coat is not known. Plucked feathers lie a little apart, a torn tuft or two close by.
 */
const PLUCKED: Record<"fur" | "feathers", {count: number; length: number; width: number; colors: number[]}> = {
    fur: {count: 9, length: 0.06, width: 0.055, colors: [0x8a6c4c, 0x9c8063, 0x6f5840]},
    feathers: {count: 10, length: 0.075, width: 0.03, colors: [0x8f877a, 0x6d665c, 0xb4ab9a]}
};

/** A canvas drawn once: `draw` on a `w` by `h` transparent canvas, as an sRGB texture (its grey the shading, its alpha the shape). */
function drawnTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext("2d") as CanvasRenderingContext2D;
    draw(context);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
}

/** A torn tuft: fine hairs from a matted root (lower middle), fanned and curling, the guard hairs darker, the underfur pale. */
function tuftTexture(): CanvasTexture {
    return drawnTexture(64, 64, (c) => {
        const r = mealRandom("tuft");
        c.lineCap = "round";
        for (let i = 0; i < 70; i++) {
            const under = i % 3 === 0;
            const a = -Math.PI / 2 + (r() - 0.5) * 1.6;
            const len = (under ? 14 : 20) + r() * 26;
            const x0 = 32 + (r() - 0.5) * 10;
            const y0 = 50 + (r() - 0.5) * 6;
            const bend = (r() - 0.5) * 0.9;
            const g = Math.round(255 * (under ? 0.95 + 0.05 * r() : 0.62 + 0.3 * r()));
            c.strokeStyle = `rgba(${g},${g},${g},${(under ? 0.5 : 0.75) + 0.2 * r()})`;
            c.lineWidth = under ? 1.4 : 0.9 + 0.5 * r();
            c.beginPath();
            c.moveTo(x0, y0);
            c.quadraticCurveTo(x0 + Math.cos(a + bend) * len * 0.55, y0 + Math.sin(a + bend) * len * 0.55, x0 + Math.cos(a + bend * 2) * len, y0 + Math.sin(a + bend * 2) * len);
            c.stroke();
        }
    });
}

/** A plucked contour feather: a pale quill, the vane in angled barbs (a notch or two where it split), fluffy down at its base. */
function featherTexture(): CanvasTexture {
    return drawnTexture(32, 128, (c) => {
        const r = mealRandom("feather");
        const top = 6;
        const base = 120;
        const shaft = (t: number) => 16 + 2.5 * Math.sin(t * Math.PI);
        // Down at the base.
        for (let i = 0; i < 26; i++) {
            const y = base - 4 - r() * 26;
            const side = r() < 0.5 ? -1 : 1;
            c.strokeStyle = `rgba(250,250,250,${0.35 + 0.3 * r()})`;
            c.lineWidth = 0.8;
            c.beginPath();
            c.moveTo(shaft(1 - (y - top) / (base - top)), y);
            c.quadraticCurveTo(16 + side * (4 + 6 * r()), y - 4, 16 + side * (6 + 8 * r()), y - 2 - 8 * r());
            c.stroke();
        }
        // The vane: barbs angled up from the shaft, widest a third from the tip, with a split or two.
        const splits = [0.35 + 0.2 * r(), 0.6 + 0.2 * r()];
        for (let y = top + 2; y < base - 26; y += 1.2) {
            const t = (y - top) / (base - 26 - top);
            const width = 13 * Math.sin(Math.min(t * 1.7, 1) * Math.PI * 0.5) * (1 - 0.35 * t);
            const g = Math.round(255 * (0.7 + 0.25 * (1 - t) + 0.05 * r()));
            for (const side of [-1, 1]) {
                if (splits.some((k) => Math.abs(t - k) < 0.025) && side === (t < 0.5 ? 1 : -1)) continue;
                const x0 = shaft(t);
                c.strokeStyle = `rgba(${g},${g},${g},0.9)`;
                c.lineWidth = 1.1;
                c.beginPath();
                c.moveTo(x0, y);
                c.lineTo(x0 + side * width, y - width * 0.55);
                c.stroke();
            }
        }
        // The quill.
        c.strokeStyle = "rgba(240,236,226,0.95)";
        c.lineWidth = 1.3;
        c.beginPath();
        c.moveTo(shaft(0), top);
        for (let k = 1; k <= 12; k++) c.lineTo(shaft(k / 12), top + ((base - top) * k) / 12);
        c.stroke();
    });
}

/**
 * SEE-IT: an animal's coat colour (sRGB hex) from its model: its texture read where its upward-facing upper body is
 * (the vertices' own UVs), the middle of those colours (not the eyes, the belly or a stray mark). Null where it cannot be read.
 */
const tints = new WeakMap<BufferGeometry, number | null>();
export function coatTint(geometry: BufferGeometry, map: Texture | null): number | null {
    if (tints.has(geometry)) return tints.get(geometry)!;
    let found: number | null = null;
    try {
        const image = map?.image as CanvasImageSource & {width?: number; height?: number} | undefined;
        const uv = geometry.getAttribute("uv");
        const position = geometry.getAttribute("position");
        const normal = geometry.getAttribute("normal");
        if (image && image.width && image.height && uv && position && normal) {
            const size = 64;
            const canvas = document.createElement("canvas");
            canvas.width = size;
            canvas.height = size;
            const context = canvas.getContext("2d", {willReadFrequently: true}) as CanvasRenderingContext2D;
            context.drawImage(image, 0, 0, size, size);
            const pixels = context.getImageData(0, 0, size, size).data;
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            const box = geometry.boundingBox!;
            const mid = (box.min.y + box.max.y) / 2;
            const samples: Array<[number, number, number, number]> = [];
            const step = Math.max(1, Math.floor(position.count / 600));
            for (let i = 0; i < position.count; i += step) {
                if (position.getY(i) < mid || normal.getY(i) < 0.3) continue;
                const u = uv.getX(i) - Math.floor(uv.getX(i));
                const v = uv.getY(i) - Math.floor(uv.getY(i));
                // (The models' textures are not flipped: v down the image.)
                const px = Math.min(size - 1, Math.floor(u * size));
                const py = Math.min(size - 1, Math.floor((map!.flipY ? 1 - v : v) * size));
                const o = (py * size + px) * 4;
                if (pixels[o + 3] < 128) continue;
                samples.push([pixels[o], pixels[o + 1], pixels[o + 2], pixels[o] * 0.3 + pixels[o + 1] * 0.59 + pixels[o + 2] * 0.11]);
            }
            if (samples.length >= 8) {
                samples.sort((a, b) => a[3] - b[3]);
                const middle = samples.slice(Math.floor(samples.length * 0.3), Math.ceil(samples.length * 0.7));
                const mean = [0, 1, 2].map((k) => Math.round(middle.reduce((sum, p) => sum + p[k], 0) / middle.length));
                found = (mean[0] << 16) | (mean[1] << 8) | mean[2];
            }
        }
    } catch {
        found = null;
    }
    tints.set(geometry, found);
    return found;
}

/** Each kind's bits: how many (at full), their size (m, length by width, of the trace's spread), their colours. */
const BITS: Record<Exclude<TraceKind, "none"> | "dung" | "bones", {count: number; length: number; width: number; colors: number[]}> = {
    // CARCASSES: what is left at the last stage (dry remains): pale bones, a few long ones.
    bones: {count: 9, length: 0.16, width: 0.03, colors: [0xe8e0cc, 0xd8cdb4, 0xc9bc9f]},
    dung: {count: 7, length: 0.1, width: 0.085, colors: [0x4d3b28, 0x5c4630, 0x423323]},
    feathers: {count: 14, length: 0.09, width: 0.026, colors: [0xe9e4d8, 0xc9c1b1, 0x8f877a, 0x6d665c]},
    fur: {count: 12, length: 0.07, width: 0.05, colors: [0xa07e5a, 0x8a6c4c, 0xb89a74, 0x7a6048]},
    scales: {count: 10, length: 0.022, width: 0.018, colors: [0xc4cdc9, 0xa9b3ae, 0xd9dccf]}
};

function softTexture(): CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d") as CanvasRenderingContext2D;
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "rgba(255,255,255,0.9)");
    gradient.addColorStop(0.55, "rgba(255,255,255,0.55)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    return new CanvasTexture(canvas);
}

const WHITE = new Color(0xffffff);
/** Flies over a fresh pat, at most. */
const FLIES = 4;

export class MealTraces {
    readonly bits: InstancedMesh;
    /** SEE-IT: torn tufts of fur and plucked feathers, each its own card. */
    readonly tufts: InstancedMesh;
    readonly feathers: InstancedMesh;
    private readonly tuftMaterial: MeshLambertMaterial;
    private readonly featherMaterial: MeshLambertMaterial;
    private readonly euler = new Euler(0, 0, 0, "YXZ");
    private pluckCapacity = {fur: 0, feathers: 0};
    readonly patches: InstancedMesh;
    readonly stains: InstancedMesh;
    private readonly stainMaterial: MeshBasicMaterial;
    /** Resume14 items 5 and 5b: the damp ground under dung, and urine's wet patch (soft, a little darker than the ground). */
    readonly wet: InstancedMesh;
    private readonly wetMaterial: MeshBasicMaterial;
    private wetCapacity = 0;
    /** A few flies over a fresh pat: dark specks circling low. */
    readonly flies: InstancedMesh;
    private readonly flyMaterial: MeshBasicMaterial;
    private flyCapacity = 0;
    private stainCapacity = 0;
    private readonly bitMaterial: MeshLambertMaterial;
    private readonly patchMaterial: MeshBasicMaterial;
    private readonly texture = softTexture();
    private readonly matrix = new Matrix4();
    private readonly q = new Quaternion();
    private readonly p = new Vector3();
    private readonly s = new Vector3();
    private readonly up = new Vector3(0, 1, 0);
    private readonly stainColor = new Color();
    private readonly color = new Color();
    private capacity = 0;
    private patchCapacity = 0;

    constructor() {
        const bit = new PlaneGeometry(1, 1);
        bit.rotateX(-Math.PI / 2);
        // (Soft-edged: a tuft or a feather, never a hard square.)
        this.bitMaterial = new MeshLambertMaterial({color: 0xffffff, alphaMap: this.texture, side: DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3});
        this.bits = new InstancedMesh(bit, this.bitMaterial, 1);
        this.bits.frustumCulled = false;
        this.bits.renderOrder = 2;
        this.bits.count = 0;
        this.bits.visible = false;
        const patch = new PlaneGeometry(1, 1);
        patch.rotateX(-Math.PI / 2);
        // The pressed patch: a little darker and drier than the grass round it.
        this.patchMaterial = new MeshBasicMaterial({color: 0x3d3524, alphaMap: this.texture, transparent: true, opacity: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
        this.patches = new InstancedMesh(patch, this.patchMaterial, 1);
        this.patches.frustumCulled = false;
        this.patches.renderOrder = 1;
        this.patches.count = 0;
        this.patches.visible = false;
        // The stain: a soft red, darker in the middle, fresh red at a kill and drying to a dark red-brown (per stain,
        // `bloodFresh`; the owner 12-05: readable at a normal distance).
        const stain = new PlaneGeometry(1, 1);
        stain.rotateX(-Math.PI / 2);
        this.stainMaterial = new MeshBasicMaterial({color: 0xffffff, alphaMap: this.texture, transparent: true, opacity: STAIN_OPACITY, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2.5, polygonOffsetUnits: -2.5});
        this.stains = new InstancedMesh(stain, this.stainMaterial, 1);
        this.stains.instanceColor = new InstancedBufferAttribute(new Float32Array(3), 3);
        this.stains.frustumCulled = false;
        this.stains.renderOrder = 1;
        this.stains.count = 0;
        this.stains.visible = false;
        const wet = new PlaneGeometry(1, 1);
        wet.rotateX(-Math.PI / 2);
        this.wetMaterial = new MeshBasicMaterial({color: 0x241c12, alphaMap: this.texture, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2.2, polygonOffsetUnits: -2.2});
        this.wet = new InstancedMesh(wet, this.wetMaterial, 1);
        this.wet.frustumCulled = false;
        this.wet.renderOrder = 1;
        this.wet.count = 0;
        this.wet.visible = false;
        this.flyMaterial = new MeshBasicMaterial({color: 0x15120e});
        this.flies = new InstancedMesh(new OctahedronGeometry(1, 0), this.flyMaterial, 1);
        this.flies.frustumCulled = false;
        this.flies.count = 0;
        this.flies.visible = false;
        const card = new PlaneGeometry(1, 1);
        card.rotateX(-Math.PI / 2);
        const plucked = (texture: CanvasTexture) => new MeshLambertMaterial({color: 0xffffff, map: texture, side: DoubleSide, transparent: true, alphaTest: 0.04, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3});
        this.tuftMaterial = plucked(tuftTexture());
        this.featherMaterial = plucked(featherTexture());
        this.tufts = new InstancedMesh(card, this.tuftMaterial, 1);
        this.feathers = new InstancedMesh(card.clone(), this.featherMaterial, 1);
        for (const mesh of [this.tufts, this.feathers]) {
            mesh.frustumCulled = false;
            mesh.renderOrder = 2;
            mesh.count = 0;
            mesh.visible = false;
        }
        this.growPlucked("fur", 16);
        this.growPlucked("feathers", 16);
        this.grow(64);
        this.growPatches(8);
        this.growStains(8);
        this.growWet(8);
        this.growFlies(8);
    }

    private growWet(capacity: number) {
        this.wetCapacity = capacity;
        const m = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
        m.setUsage(DynamicDrawUsage);
        this.wet.instanceMatrix = m;
    }

    private growFlies(capacity: number) {
        this.flyCapacity = capacity;
        const m = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
        m.setUsage(DynamicDrawUsage);
        this.flies.instanceMatrix = m;
    }

    private growStains(capacity: number) {
        this.stainCapacity = capacity;
        const m = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
        m.setUsage(DynamicDrawUsage);
        this.stains.instanceMatrix = m;
        const c = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
        c.setUsage(DynamicDrawUsage);
        this.stains.instanceColor = c;
    }

    private grow(capacity: number) {
        this.capacity = capacity;
        const m = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
        m.setUsage(DynamicDrawUsage);
        this.bits.instanceMatrix = m;
        const c = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
        c.setUsage(DynamicDrawUsage);
        this.bits.instanceColor = c;
    }

    private growPlucked(kind: "fur" | "feathers", capacity: number) {
        this.pluckCapacity[kind] = capacity;
        const mesh = kind === "fur" ? this.tufts : this.feathers;
        const m = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
        m.setUsage(DynamicDrawUsage);
        mesh.instanceMatrix = m;
        const c = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
        c.setUsage(DynamicDrawUsage);
        mesh.instanceColor = c;
    }

    private growPatches(capacity: number) {
        this.patchCapacity = capacity;
        const m = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
        m.setUsage(DynamicDrawUsage);
        this.patches.instanceMatrix = m;
    }

    /**
     * The frame's traces; `ground(x, z)` the drawn ground's height (bits lie on it, each where it fell); `time` (s) and
     * `wind` (0–1) for the plucked bits' stir; `tintOf` a prey model's coat colour (sRGB hex), when known.
     */
    set(traces: TraceDraw[], ground: (x: number, z: number) => number, time = 0, wind = 0.35, tintOf?: (slug: string) => number | null) {
        let n = 0;
        let np = 0;
        let alpha = 0;
        const counts = {fur: 0, feathers: 0};
        for (const t of traces) if (t.kind === "fur" || t.kind === "feathers") counts[t.kind] += PLUCKED[t.kind].count;
        for (const kind of ["fur", "feathers"] as const) if (counts[kind] > this.pluckCapacity[kind]) this.growPlucked(kind, Math.max(counts[kind], this.pluckCapacity[kind] * 2));
        const shownPlucked = {fur: 0, feathers: 0};
        let pluckAlpha = 0;
        const want = traces.reduce((sum, t) => sum + (t.kind === "none" || t.kind === "fur" || t.kind === "feathers" || t.kind === "urine" ? 0 : BITS[t.kind].count), 0);
        if (traces.length > this.wetCapacity) this.growWet(Math.max(traces.length, this.wetCapacity * 2));
        const wantFlies = traces.reduce((sum, t) => sum + (t.kind === "dung" && t.fresh ? FLIES : 0), 0);
        if (wantFlies > this.flyCapacity) this.growFlies(Math.max(wantFlies, this.flyCapacity * 2));
        let nw = 0;
        let nf = 0;
        if (want > this.capacity) this.grow(Math.max(want, this.capacity * 2));
        if (traces.length > this.patchCapacity) this.growPatches(Math.max(traces.length, this.patchCapacity * 2));
        if (traces.length > this.stainCapacity) this.growStains(Math.max(traces.length, this.stainCapacity * 2));
        const blood = arkBloodOn();
        let ns = 0;
        let stainAlpha = 0;
        for (const t of traces) {
            if (t.alpha <= 0.01) continue;
            alpha = Math.max(alpha, t.alpha);
            if (blood && t.stain && t.stain > 0.01) {
                // Under where it lay, uneven (two seeded axes), growing as it is fed on: at its full, out past the body on
                // every side (coordinator 70, 12-05: "NO visible blood" when it stayed under the carcass, about half its size).
                const r = mealRandom(`${t.seed}#stain`);
                const k = Math.min(t.stain, 1);
                this.q.setFromAxisAngle(this.up, r() * Math.PI);
                this.s.set(t.size * (1.15 + 0.25 * r()) * (0.4 + 0.6 * k), 1, t.size * (0.8 + 0.2 * r()) * (0.4 + 0.6 * k));
                this.p.set(t.x, ground(t.x, t.z) + 0.022, t.z);
                this.matrix.compose(this.p, this.q, this.s);
                this.stains.setColorAt(ns, this.stainColor.copy(STAIN_DRIED).lerp(STAIN_FRESH, Math.min(Math.max(t.bloodFresh ?? 0, 0), 1)));
                this.stains.setMatrixAt(ns++, this.matrix);
                stainAlpha = Math.max(stainAlpha, t.alpha * k);
            }
            if (t.flattened) {
                // Flattened ground: an oval a little bigger than the prey, along a seeded heading.
                const r = mealRandom(`${t.seed}#patch`);
                this.q.setFromAxisAngle(this.up, r() * Math.PI);
                this.s.set(t.size * 1.1 * t.alpha, 1, t.size * 0.75 * t.alpha);
                this.p.set(t.x, ground(t.x, t.z) + 0.02, t.z);
                this.matrix.compose(this.p, this.q, this.s);
                this.patches.setMatrixAt(np++, this.matrix);
            }
            if (t.kind === "dung" || t.kind === "urine") {
                // (Resume14 items 5 and 5b: the damp ground under a pat, fading with it; urine's patch, its size as it dries.)
                const r = mealRandom(`${t.seed}#wet`);
                const across = t.kind === "urine" ? t.size : t.size * 1.5 * Math.min(t.alpha * 1.2, 1);
                if (across > 0.01) {
                    this.q.setFromAxisAngle(this.up, r() * Math.PI);
                    this.s.set(across, 1, across * (0.65 + 0.25 * r()));
                    this.p.set(t.x, ground(t.x, t.z) + 0.016, t.z);
                    this.matrix.compose(this.p, this.q, this.s);
                    this.wet.setMatrixAt(nw++, this.matrix);
                }
                if (t.kind === "urine") continue;
                // A few flies over a fresh one, circling low and settling now and then (seen close to, never from afar).
                for (let i = 0; t.fresh && i < Math.round(FLIES * t.fresh); i++) {
                    const phase = time * (2.2 + r()) + r() * Math.PI * 2;
                    const radius = t.size * (0.3 + 0.5 * r()) + 0.04;
                    const lift = Math.max(0, Math.sin(time * 0.9 + i * 2.1 + r() * 6)) * (0.12 + 0.1 * r());
                    const fx = t.x + Math.cos(phase) * radius;
                    const fz = t.z + Math.sin(phase) * radius;
                    this.q.identity();
                    this.s.set(0.011, 0.007, 0.016);
                    this.p.set(fx, ground(fx, fz) + 0.03 + lift, fz);
                    this.matrix.compose(this.p, this.q, this.s);
                    this.flies.setMatrixAt(nf++, this.matrix);
                }
            }
            if (t.kind === "none") continue;
            if (t.kind === "fur" || t.kind === "feathers") {
                pluckAlpha = Math.max(pluckAlpha, t.alpha);
                shownPlucked[t.kind] = this.pluck(t, t.kind, shownPlucked[t.kind], ground, time, wind, t.slug && tintOf ? tintOf(t.slug) : null);
                continue;
            }
            const spec = BITS[t.kind];
            const r = mealRandom(`${t.seed}#bits`);
            // (Dung: its pellets or pat to the body's size, `dung.ts` dungSize: a cow's 0.3 m, an elephant's more.)
            const dung = t.kind === "dung";
            // Bits build up while it feeds (`amount`), then fade one by one (the last ones first) as the trace ages.
            const shown = Math.round(spec.count * Math.min(t.amount, 1) * Math.min(t.alpha * 1.4, 1));
            const scale = dung ? Math.min(Math.max(t.size / 0.2, 0.5), 3) : Math.min(Math.max(t.size / 0.6, 0.6), 2.2);
            for (let i = 0; i < spec.count; i++) {
                const angle = r() * Math.PI * 2;
                // Most near the middle, a few blown further.
                const radius = t.size * (0.15 + 0.6 * Math.pow(r(), 1.6));
                const yaw = r() * Math.PI * 2;
                const tint = spec.colors[Math.floor(r() * spec.colors.length)];
                const tilt = (r() - 0.5) * 0.5;
                const size = 0.75 + 0.5 * r();
                if (i >= shown) continue;
                const x = t.x + Math.cos(angle) * radius;
                const z = t.z + Math.sin(angle) * radius;
                this.q.setFromAxisAngle(this.up, yaw);
                this.s.set(spec.width * scale * size, 1, spec.length * scale * size);
                this.p.set(x, ground(x, z) + 0.012 + Math.abs(tilt) * 0.01, z);
                this.matrix.compose(this.p, this.q, this.s);
                this.bits.setMatrixAt(n, this.matrix);
                this.bits.setColorAt(n, this.color.setHex(tint));
                n++;
            }
        }
        for (const [kind, mesh, material] of [["fur", this.tufts, this.tuftMaterial], ["feathers", this.feathers, this.featherMaterial]] as const) {
            mesh.count = shownPlucked[kind];
            mesh.visible = shownPlucked[kind] > 0;
            material.opacity = Math.min(pluckAlpha * 1.2, 1);
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
        this.wet.count = nw;
        this.wet.visible = nw > 0;
        this.wet.instanceMatrix.needsUpdate = true;
        this.flies.count = nf;
        this.flies.visible = nf > 0;
        this.flies.instanceMatrix.needsUpdate = true;
        this.bits.count = n;
        this.bits.visible = n > 0;
        this.patches.count = np;
        this.patches.visible = np > 0;
        this.stains.count = ns;
        this.stains.visible = ns > 0;
        this.stainMaterial.opacity = STAIN_OPACITY * Math.min(stainAlpha * 1.2, 1);
        this.stains.instanceMatrix.needsUpdate = true;
        if (this.stains.instanceColor) this.stains.instanceColor.needsUpdate = true;
        this.bitMaterial.opacity = Math.min(alpha * 1.2, 1);
        this.patchMaterial.opacity = 0.2 * Math.min(alpha * 1.2, 1);
        this.bits.instanceMatrix.needsUpdate = true;
        if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true;
        this.patches.instanceMatrix.needsUpdate = true;
    }

    /**
     * SEE-IT: one meal's plucked feathers or torn tufts, from index `at` in their mesh (returns the next): a few, small,
     * scattered round where it fed (feathers further, blown), each its own size and turn, the prey's own colour a little
     * lighter or darker (the underfur, a feather's pale underside), lifting and turning a little in the wind.
     */
    private pluck(t: TraceDraw, kind: "fur" | "feathers", at: number, ground: (x: number, z: number) => number, time: number, wind: number, tint: number | null): number {
        const spec = PLUCKED[kind];
        const mesh = kind === "fur" ? this.tufts : this.feathers;
        const r = mealRandom(`${t.seed}#plucked`);
        // (Torn out in the struggle and the first bites: half of them at once, the rest as it feeds.)
        const shown = Math.round(spec.count * (0.5 + 0.5 * Math.min(t.amount, 1)) * Math.min(t.alpha * 1.4, 1));
        const scale = Math.min(Math.max(t.size / 0.5, 0.7), 1.8);
        const feather = kind === "feathers";
        for (let i = 0; i < spec.count; i++) {
            const angle = r() * Math.PI * 2;
            const radius = t.size * (feather ? 0.2 + 0.75 * Math.pow(r(), 1.3) : 0.12 + 0.4 * Math.pow(r(), 1.5));
            const yaw = r() * Math.PI * 2;
            const roll = (r() - 0.5) * 0.6;
            const curl = feather ? 0.08 + 0.2 * r() : 0.04 + 0.12 * r();
            const size = 0.6 + 0.7 * r();
            const shade = 0.78 + 0.4 * r();
            const pale = r() < (feather ? 0.25 : 0.45);
            const phase = r() * Math.PI * 2;
            const fallback = spec.colors[Math.floor(r() * spec.colors.length)];
            if (i >= shown) continue;
            // The wind's stir: a feather's free end lifts and settles, each turns a little on the ground.
            const gust = Math.max(wind, 0.1) * (0.5 + 0.5 * Math.sin(time * (feather ? 2.3 : 1.4) + phase));
            const pitch = curl + (feather ? 0.22 : 0.08) * gust;
            const turn = yaw + (feather ? 0.18 : 0.08) * Math.max(wind, 0.1) * Math.sin(time * 0.6 + phase * 1.7);
            const length = spec.length * scale * size;
            const x = t.x + Math.cos(angle) * radius;
            const z = t.z + Math.sin(angle) * radius;
            this.q.setFromEuler(this.euler.set(pitch, turn, roll));
            this.s.set(spec.width * scale * size, 1, length);
            // (On top of the litter where it fell, not under the leaves: 2.5 cm up, the free end lifted.)
            this.p.set(x, ground(x, z) + 0.025 + Math.sin(pitch) * length * 0.5, z);
            this.matrix.compose(this.p, this.q, this.s);
            mesh.setMatrixAt(at, this.matrix);
            this.color.setHex(tint ?? fallback);
            if (pale) this.color.lerp(WHITE, feather ? 0.45 : 0.5);
            this.color.multiplyScalar(shade);
            mesh.setColorAt(at, this.color);
            at++;
        }
        return at;
    }

    dispose() {
        for (const mesh of [this.tufts, this.feathers]) mesh.geometry.dispose();
        for (const material of [this.tuftMaterial, this.featherMaterial]) {
            material.map?.dispose();
            material.dispose();
        }
        this.bits.geometry.dispose();
        this.patches.geometry.dispose();
        this.stains.geometry.dispose();
        this.stainMaterial.dispose();
        this.bitMaterial.dispose();
        this.patchMaterial.dispose();
        this.texture.dispose();
        this.bits.dispose();
        this.patches.dispose();
        this.wet.geometry.dispose();
        this.wetMaterial.dispose();
        this.wet.dispose();
        this.flies.geometry.dispose();
        this.flyMaterial.dispose();
        this.flies.dispose();
    }
}
