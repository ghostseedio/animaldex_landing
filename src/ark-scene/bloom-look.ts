/**
 * Blooms drawn (lane ark-env-scene2; ~/AnimalDex-work/ark-env/DESIGN.md §13): the record's mast years, general flowerings
 * and superblooms (`bloom.ts`, behind the app switch `ark_environment`) laid into the bloom map (`env-uniforms.ts`
 * ARK_BLOOM_MAP: each texel its zones' looks by how much of each zone it is, the world's own zone weights shared with the
 * drought, `drought-look.ts` envWeights), which the ground, the grass and the trees read (`bloom-glsl.ts`, hooked once by
 * `drought-look.ts` hookEnvironment). Rewritten only when a look moves by a texel's step.
 *
 * Lazy: nothing is built and no material changes until a bloom is shown.
 */

import {DataTexture, LinearFilter, RGBAFormat} from "three";
import {ARK_BLOOM_MAP, ARK_BLOOM_RECT} from "@/ark-scene/env-uniforms";
import {envWeights, hookEnvironment, type SceneDroughtTargets, type Weights} from "@/ark-scene/drought-look";
import {clamp01} from "@/ark-scene/drought";
import {type BloomLook} from "@/ark-scene/bloom";
import type {ArkZone} from "@/ark-scene/types";

/**
 * The bloom map's texels (RGBA bytes): R blossom, G nuts and seeds (a mast's nuts and their litter, a superbloom's seed
 * heads), B a desert's carpet of flowers, A fruit and windfalls. Pure: the same looks give the same bytes on every page.
 */
export function bloomMapBytes(weights: Weights, looks: ReadonlyMap<ArkZone, BloomLook>, out = new Uint8Array(weights.size * weights.size * 4)): Uint8Array {
    const n = weights.size * weights.size;
    out.fill(0);
    const r = new Float32Array(n);
    const g = new Float32Array(n);
    const b = new Float32Array(n);
    const a = new Float32Array(n);
    looks.forEach((look, zone) => {
        const w = weights.zones.get(zone);
        if (!w) return;
        // A mast's litter is its nuts on the ground (G); a fruiting forest's, its windfalls (A); a seed crop's, its heads.
        const nuts = Math.max(look.nuts, look.seeds, look.fruit > 0 ? 0 : look.litter);
        const fruit = Math.max(look.fruit, look.fruit > 0 ? look.litter : 0);
        for (let i = 0; i < n; i++) {
            const k = w[i];
            if (k <= 0) continue;
            r[i] += k * look.blossom;
            g[i] += k * nuts;
            b[i] += k * look.carpet;
            a[i] += k * fruit;
        }
    });
    for (let i = 0; i < n; i++) {
        out[i * 4] = Math.round(clamp01(r[i]) * 255);
        out[i * 4 + 1] = Math.round(clamp01(g[i]) * 255);
        out[i * 4 + 2] = Math.round(clamp01(b[i]) * 255);
        out[i * 4 + 3] = Math.round(clamp01(a[i]) * 255);
    }
    return out;
}

/** The scene's blooms: the looks laid into the bloom map, the materials hooked on the first one. */
export class SceneBloom {
    private texture: DataTexture | null = null;
    private bytes: Uint8Array | null = null;
    private key = "";

    constructor(private readonly targets: SceneDroughtTargets) {}

    /** The looks now (the shared Ark day's), drawn; true when any shows. */
    update(looks: ReadonlyMap<ArkZone, BloomLook>): boolean {
        const key = Array.from(looks).map(([zone, l]) => `${zone}:${[l.blossom, l.nuts, l.fruit, l.carpet, l.seeds, l.litter].map((v) => Math.round(v * 255)).join(",")}`).join("|");
        if (!looks.size && !this.texture) return false;
        if (key === this.key) return looks.size > 0;
        this.key = key;
        const weights = envWeights();
        this.bytes = bloomMapBytes(weights, looks, this.bytes ?? undefined);
        if (!this.texture) {
            this.texture = new DataTexture(this.bytes, weights.size, weights.size, RGBAFormat);
            this.texture.magFilter = LinearFilter;
            this.texture.minFilter = LinearFilter;
            this.texture.flipY = false;
            ARK_BLOOM_MAP.value = this.texture;
            ARK_BLOOM_RECT.value.set(weights.minX, weights.minZ, weights.span, 1);
        }
        this.texture.needsUpdate = true;
        hookEnvironment(this.targets, true);
        return looks.size > 0;
    }

    dispose() {
        this.texture?.dispose();
    }
}
