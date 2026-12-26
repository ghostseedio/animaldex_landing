/**
 * The animal-look pass (the owner's performance-and-polish brief, section 1;
 * docs/ark/animal-look.md): the Ark's animals brought up to the detail of the
 * world round them, within the tiers' budgets.
 *
 * - Each species' surface (fur, feathers, scales, skin, shell, slimy) from
 *   its taxonomy and photo (`animal-look.json`, `animal-look-rules.ts`), drawn
 *   by `animal-look-shader.ts` in the animals' own material.
 * - Wet after rain (ark-clock's weather: rain and the ground's wetness) or a swim, dusty on
 *   dry open ground: per animal, from its species' realm and where it stands.
 * - Eyes with a catchlight.
 * - Fur shells on the nearest furred mammals, high tier only (`fur-shells.ts`).
 * - The full-resolution skin swapped in close up (`closeup-textures.ts`).
 * - Contact shadows that lie on the ground's slope, or on the wall, leaf or
 *   stone a small animal clings to (`marks.ts`).
 *
 * Deterministic and shared: everything is a function of the species, the
 * animal's id, where it is and the island clock (no `Math.random`), so every
 * viewer sees the same wet seal. Visual only: nothing here decides anything.
 * One switch (`setEnabled`) puts every animal back exactly as before.
 */

import {Color, DynamicDrawUsage, InstancedBufferAttribute, type BufferGeometry, type InstancedMesh, type MeshStandardMaterial, type Texture, type WebGLRenderer, type Scene} from "three";
import table from "@/ark-scene/animal-look.json";
import {LOOK_CLASSES, LOOK_FLAG, type LookClass} from "@/ark-scene/animal-look-rules";
import {lookVectors} from "@/ark-scene/animal-look-shader";
import {youngCoatUniforms} from "@/ark-scene/young-coat";
import {antlerUniform} from "@/ark-scene/antler-cycle";
import {lookStateUniforms} from "@/ark-scene/look-state";
import {ARK_DAYLIGHT} from "@/ark-scene/glsl";
import {FurShells, SHELL_ANIMALS, SHELL_LAYERS} from "@/ark-scene/fur-shells";
import {CloseUpTextures} from "@/ark-scene/closeup-textures";
import {surfaceAt, type Vec3} from "@/ark-scene/sampler";
import {drawnGround, drawnGroundHeight} from "@/ark-scene/grounding/drawn-ground";
import {unit} from "@/lib/ark-clock";
import {sampleGround} from "@/ark-scene/world";
import {freshFrom, freshLevelFrom} from "@/ark-scene/water-level";
import type {QualityTier} from "@/ark-scene/post";

const ROWS = (table as {species: Record<string, number[]>}).species;

export type SpeciesLook = {
    look: LookClass;
    flags: number;
    /** The two eyes' centres in the mesh's own space and their radius; null without eyes on the skin. */
    eyes: {left: [number, number, number]; right: [number, number, number]; radius: number} | null;
    /** Fur shells close by (a furred mammal). */
    shells: boolean;
    /** 3.3 batch (C): the species' model slug (its young coat's uniforms, `young-coat.ts`). */
    slug?: string;
};

/**
 * A species' look, its eyes turned with the file's facing turn (the 14 birds
 * modelled facing another way, `ModelLevel.facing`) and kept only when they sit
 * on the mesh's skin (as the talking model draws them).
 */
export function speciesLook(slug: string, plan: string | null | undefined, facingDegrees: number, geometry?: BufferGeometry | null): SpeciesLook | null {
    const row = ROWS[slug];
    if (!row) return null;
    const look = LOOK_CLASSES[row[0]] ?? "skin";
    const [x, y, z, radius] = [row[2], row[3], row[4], row[5]];
    let eyes: SpeciesLook["eyes"] = null;
    if (radius > 0) {
        const turn = (facingDegrees * Math.PI) / 180;
        const c = Math.cos(turn);
        const s = Math.sin(turn);
        const at = (px: number): [number, number, number] => [px * c + z * s, y, -px * s + z * c];
        const left = at(x);
        const right = at(-x);
        const onSkin = (point: [number, number, number]) => {
            const position = geometry?.getAttribute("position");
            if (!position) return true;
            const reach = (2.5 * radius + 0.012) ** 2;
            for (let i = 0; i < position.count; i++) {
                const dx = position.getX(i) - point[0];
                const dy = position.getY(i) - point[1];
                const dz = position.getZ(i) - point[2];
                if (dx * dx + dy * dy + dz * dz <= reach) return true;
            }
            return false;
        };
        const far: [number, number, number] = [1e4, 1e4, 1e4];
        const l = onSkin(left);
        const r = onSkin(right);
        if (l || r) eyes = {left: l ? left : far, right: r ? right : far, radius};
    }
    return {look, flags: row[1], eyes, shells: look === "fur" && plan === "mammal", slug};
}

/**
 * The kinds whose skeleton (`ark-rig/v6`) rests in another stance than their still model, the head further to one side:
 * what is measured on the still model (the eyes, the mouth) is carried over to the skeleton's own rest shape
 * (`rigRestShift`), or the eyes' gloss and lids, and the chewing jaw, sit beside them on a moving or lying animal.
 */
export const RIG_REST: ReadonlySet<string> = new Set(["domestic-cat", "domestic-dog"]);

/**
 * How far a spot of the skin near `point` (on the still model) is from there on the skeleton's rest shape: both are drawn
 * with one skin, so the same place on its layout (uv) is the same spot of the animal. The mean over the still model's six
 * points nearest it; null when either has no layout.
 */
export function rigRestShift(still: BufferGeometry, rig: BufferGeometry, point: readonly [number, number, number]): [number, number, number] | null {
    const [at, uv, rigAt, rigUv, index] = [still.getAttribute("position"), still.getAttribute("uv"), rig.getAttribute("position"), rig.getAttribute("uv"), rig.getIndex()];
    if (!at || !uv || !rigAt || !rigUv || !index) return null;
    const near: Array<{i: number; d: number}> = [];
    for (let i = 0; i < at.count; i++) {
        const d = (at.getX(i) - point[0]) ** 2 + (at.getY(i) - point[1]) ** 2 + (at.getZ(i) - point[2]) ** 2;
        if (near.length < 6 || d < near[5].d) {
            near.push({i, d});
            near.sort((a, b) => a.d - b.d);
            near.length = Math.min(near.length, 6);
        }
    }
    const shift: [number, number, number] = [0, 0, 0];
    let found = 0;
    for (const {i} of near) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        for (let t = 0; t + 2 < index.count; t += 3) {
            const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
            const [au, av] = [rigUv.getX(a), rigUv.getY(a)];
            const [bu, bv, cu, cv] = [rigUv.getX(b) - au, rigUv.getY(b) - av, rigUv.getX(c) - au, rigUv.getY(c) - av];
            const area = bu * cv - bv * cu;
            if (Math.abs(area) < 1e-12) continue;
            const wb = ((u - au) * cv - (v - av) * cu) / area;
            const wc = (bu * (v - av) - bv * (u - au)) / area;
            if (wb < -0.02 || wc < -0.02 || wb + wc > 1.02) continue;
            const wa = 1 - wb - wc;
            shift[0] += rigAt.getX(a) * wa + rigAt.getX(b) * wb + rigAt.getX(c) * wc - at.getX(i);
            shift[1] += rigAt.getY(a) * wa + rigAt.getY(b) * wb + rigAt.getY(c) * wc - at.getY(i);
            shift[2] += rigAt.getZ(a) * wa + rigAt.getZ(b) * wb + rigAt.getZ(c) * wc - at.getZ(i);
            found++;
            break;
        }
    }
    return found ? [shift[0] / found, shift[1] / found, shift[2] / found] : null;
}

/** The look for the kind's skeleton model: its eyes where the skeleton's rest shape has them (`RIG_REST`; the look itself for every other kind). */
export function lookOnRig(look: SpeciesLook | null, still: BufferGeometry | null | undefined, rig: BufferGeometry): SpeciesLook | null {
    if (!look?.eyes || !look.slug || !RIG_REST.has(look.slug) || !still) return look;
    const on = (eye: [number, number, number]): [number, number, number] => {
        const shift = eye[0] < 1e3 ? rigRestShift(still, rig, eye) : null;
        return shift ? [eye[0] + shift[0], eye[1] + shift[1], eye[2] + shift[2]] : eye;
    };
    return {...look, eyes: {...look.eyes, left: on(look.eyes.left), right: on(look.eyes.right)}};
}

/** The pass's switch and tier, read by every animal material when it compiles. */
export const LOOK_STATE = {on: true, tier: 2 as 0 | 1 | 2};

// MARK: - Contact shadows

/**
 * Attach-point tags broad enough for a contact shadow to lie on (a wall, a rock face, a log's top, a trunk a climber
 * clings to). A thin limb, a fence post, a lamp or a hanging spot is not: a quad there would stick out into the air.
 */
export const SHADOW_SURFACE_TAGS: ReadonlySet<string> = new Set(["leaf", "bark", "rock_face", "tide_pool", "house_wall", "ledge", "log", "leaf_litter", "canopy_climb"]);

/**
 * An animal's ground contact shadow, projected straight down onto the ground under it now (not its home spot's
 * height): full when its feet are on the ground, fading as they rise (a hop, a low perch) and gone once it is clearly
 * off the ground (flying, a high perch, climbing). None where water covers the ground (swimming, floating, a bird
 * over the lake: there is no ground to touch) or for one under the ground (a burrow). `size` is its drawn height.
 */
export function groundContact(feet: number, ground: number, water: number | null, size: number): {y: number; strength: number} | null {
    if (water !== null && water > ground + 0.02) return null;
    const gap = feet - ground;
    if (gap < -0.25 * size - 0.05) return null;
    const near = 0.04 + 0.08 * size;
    const far = 0.25 + 0.6 * size;
    if (gap >= far) return null;
    const t = gap <= near ? 0 : (gap - near) / (far - near);
    return {y: ground, strength: 1 - t * t * (3 - 2 * t)};
}

/** A dry, pale film of earth for dusty legs (linear). */
export const ARK_DUST = {value: new Color(0.52, 0.42, 0.29)};

const materials = new Set<MeshStandardMaterial>();

/** Uniforms and defines for an animal material with this look (`animal-material.ts`). */
export function lookUniforms(look: SpeciesLook | null, level: "near" | "far", shellLength: number): Record<string, {value: unknown}> {
    const vectors = lookVectors(look?.look ?? "skin");
    const eyes = level === "near" ? look?.eyes : null;
    return {
        arkLookA: {value: vectors.a},
        arkLookB: {value: vectors.b},
        arkWetDark: {value: vectors.wetDark},
        arkWetTake: {value: vectors.wetTake},
        arkEye: {value: eyes ? [...eyes.left, eyes.radius] : [0, 0, 0, 0]},
        arkEye2: {value: eyes ? eyes.right : [0, 0, 0]},
        arkDustColour: ARK_DUST,
        arkDaylight: ARK_DAYLIGHT,
        arkShellLength: {value: shellLength},
        // 3.3 batch (C): the species' young coat (zeros for a species without one).
        ...youngCoatUniforms(look?.slug),
        // 3.3 batch (C): where its antlers start, for the antler cycle (none: never reached).
        arkAntler: {value: antlerUniform(look?.slug)},
        // Lane SIG-OTHER: the species' look states, its night tone, its season's or display's tone and its swell (zeros for a species without one).
        ...lookStateUniforms(look?.slug)
    };
}

/** The defines this material compiles with now: none with the pass off (the material exactly as before). */
export function lookDefines(material: MeshStandardMaterial): Record<string, string> {
    const data = material.userData as {arkLook?: {look: SpeciesLook | null; level: "near" | "far"; shell: boolean}};
    const info = data.arkLook;
    if (!info?.look || !LOOK_STATE.on) return {};
    const tier = info.level === "near" ? LOOK_STATE.tier : 0;
    return {ARK_LOOK: "", ARK_LOOK_TIER: String(tier), ...(info.shell ? {ARK_SHELL: ""} : {})};
}

export function lookCacheKey(material: MeshStandardMaterial): string {
    const defines = lookDefines(material);
    return "ARK_LOOK" in defines ? `-look${defines.ARK_LOOK_TIER}${"ARK_SHELL" in defines ? "s" : ""}` : "";
}

export function registerLookMaterial(material: MeshStandardMaterial) {
    materials.add(material);
    material.addEventListener("dispose", () => materials.delete(material));
}

function refreshMaterials() {
    materials.forEach((material) => {
        const base = {...(material.defines ?? {})};
        for (const key of ["ARK_LOOK", "ARK_LOOK_TIER", "ARK_SHELL"]) delete base[key];
        material.defines = {...base, ...lookDefines(material)};
        material.needsUpdate = true;
    });
}

/** Add the per-animal look attribute (wet, dust) to an instanced geometry. */
export function attachLook(geometry: BufferGeometry, capacity: number): InstancedBufferAttribute {
    const attribute = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    attribute.setUsage(DynamicDrawUsage);
    geometry.setAttribute("arkCoat", attribute);
    return attribute;
}

// MARK: - Wet and dusty

/** How wet an animal in the water (or living there) looks: wet, not soaked-and-out. */
export const IN_WATER_WET = 0.5;

const SWIM_SLOT_MS = 15 * 60 * 1000;
const DRY_MS = 6 * 60 * 1000;

/**
 * How wet an animal that swims and comes out is from swimming alone (0–1):
 * in each quarter hour of island time about half of them have a swim that
 * ends at a moment of their own, and they dry over the next minutes. A pure
 * function of its id and the island clock: every viewer sees the same.
 */
export function swimWetness(id: string, islandMs: number): number {
    const slot = Math.floor(islandMs / SWIM_SLOT_MS);
    let wet = 0;
    for (const s of [slot - 1, slot]) {
        if (unit(id, "swim", s) >= 0.5) continue;
        const end = s * SWIM_SLOT_MS + unit(id, "swim-end", s) * SWIM_SLOT_MS;
        const since = islandMs - end;
        if (since < 0) {
            // Still in its swim: wet through.
            if (since > -2.5 * 60 * 1000) wet = 1;
            continue;
        }
        wet = Math.max(wet, Math.exp(-since / DRY_MS));
    }
    return wet;
}

/** How dusty open ground is (0–1): bare sand, soil and tilled earth; little on grass, none in the forest or wet places. */
export function groundDryness(weights: Partial<Record<string, number>>, wetness: number): number {
    const dry = (weights.sand ?? 0) + (weights.soil ?? 0) + 0.8 * (weights.tilled ?? 0) + 0.35 * (weights.rock ?? 0) + 0.12 * (weights.grass ?? 0);
    return Math.max(0, Math.min(1, dry)) * (1 - Math.min(1, wetness * 1.5));
}

export type LookInstance = {
    id: string;
    slug: string;
    x: number;
    y: number;
    z: number;
    /** Metres from the camera. */
    distance: number;
    /** About how many pixels long it is on screen. */
    pixels: number;
    /** In the water now (swimming, afloat, under the surface). */
    inWater: boolean;
    /** On a small surface (a wall, a leaf), not the ground. */
    onSurface: boolean;
};

/**
 * Per tier: fur shells (how far, how many animals; null: none, the shader's
 * fur sheen alone) and the close-up skins (how near, how many at once).
 * Shells are the expensive part (each layer draws the body again, with a
 * discard), so they are desktop-only: phones (medium and low) keep the cheap
 * version, which costs no extra draw.
 */
type TierSettings = {shells: {within: number; animals: number} | null; closeUp: {within: number; cap: number} | null};
const TIERS: Record<QualityTier, TierSettings> = {
    high: {shells: {within: 9, animals: SHELL_ANIMALS}, closeUp: {within: 9, cap: 8}},
    medium: {shells: null, closeUp: {within: 5.5, cap: 3}},
    low: {shells: null, closeUp: null}
};

/** The island's weather now (`weatherAt` in `src/lib/ark-clock.ts`, or a pinned environment). */
export type LookWeather = {
    /** 0–1 the ground's wetness: lags the rain and dries after it. */
    wetness: number;
    /** 0–1 rain falling now. */
    rain: number;
    /** 0–1 wind. */
    wind?: number;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/**
 * How wet an animal out in the weather is (0–1): soaked within the rain's
 * first minutes (a light shower half wet, heavy rain through), and dry well
 * before the ground is (fur and feathers shed water; the ground holds it).
 */
export function coatWetness(weather: LookWeather): number {
    return clamp01(Math.max(Math.min(1, weather.rain * 1.8), 0.6 * weather.wetness * weather.wetness));
}

/** How much dust the weather leaves on a dry-ground animal (0–1): none on wet ground, a little more in a dry wind. */
export function weatherDust(weather: LookWeather): number {
    return clamp01((1 - Math.min(1, weather.wetness * 1.4)) * (0.85 + 0.3 * (weather.wind ?? 0.3)));
}

/**
 * Fur shells by distance (the cheap far version): all the layers right up
 * close, fewer further out, and the coat's reach shrinks to nothing at the
 * edge of the range, where the shader's fur sheen alone carries the fuzz.
 */
export function shellLevel(distance: number, within: number): {layers: number; reach: number} {
    if (distance >= within) return {layers: 0, reach: 0};
    const layers = distance < within * 0.4 ? SHELL_LAYERS : distance < within * 0.7 ? Math.ceil(SHELL_LAYERS * 0.67) : Math.ceil(SHELL_LAYERS / 3);
    const fade = (distance - within * 0.7) / (within * 0.3);
    return {layers, reach: fade <= 0 ? 1 : Math.max(0, 1 - fade * fade * (3 - 2 * fade))};
}

export class AnimalLook {
    private tier: QualityTier = "high";
    private lite = false;
    private enabled: boolean;
    private wetness = 0;
    private dust = 1;
    private islandPin: number | null = null;
    private islandNow = 0;
    private readonly dryness = new Map<number, number>();
    private readonly grounds = new Map<number, {height: number; fresh: number | null}>();
    readonly shells: FurShells;
    readonly closeUps: CloseUpTextures;
    private readonly bySlug = new Map<string, Set<MeshStandardMaterial>>();
    /** Species whose coat gets fur shells close up (a furred mammal: `SpeciesLook.shells`). */
    private readonly shelled = new Set<string>();

    constructor(options: {scene: Scene; renderer: WebGLRenderer; closeUpBase: string | null; basisBase: string; enabled: boolean; layers?: number}) {
        this.enabled = options.enabled;
        LOOK_STATE.on = options.enabled;
        this.shells = new FurShells(options.scene);
        this.closeUps = new CloseUpTextures(options.closeUpBase, options.basisBase, options.renderer, (slug, texture) => this.swapSkin(slug, texture));
    }

    get on(): boolean {
        return this.enabled;
    }

    /** The pass on or off: off, every animal is drawn exactly as before (no shells, the 512² skins, flat shadows). */
    setEnabled(on: boolean) {
        if (on === this.enabled) return;
        this.enabled = on;
        LOOK_STATE.on = on;
        refreshMaterials();
        if (!on) {
            this.shells.hide();
            this.closeUps.releaseAll();
        }
    }

    setTier(tier: QualityTier, lite: boolean) {
        this.tier = tier;
        this.lite = lite;
        const level = tier === "high" ? 2 : tier === "medium" ? 1 : 0;
        if (level !== LOOK_STATE.tier) {
            LOOK_STATE.tier = level as 0 | 1 | 2;
            refreshMaterials();
        }
        if (!this.settings().shells) this.shells.hide();
    }

    /** Pin the island clock the swims are timed by (golden shots, recordings), or follow it again with null. */
    pinIsland(ms: number | null) {
        this.islandPin = ms;
    }

    private settings(): TierSettings {
        const base = TIERS[this.tier];
        return this.lite ? {shells: null, closeUp: base.closeUp ? {within: base.closeUp.within * 0.6, cap: Math.min(base.closeUp.cap, 2)} : null} : base;
    }

    /** A near-level material of this species (its skin may be swapped for the close-up one, its coat shelled). */
    track(slug: string, material: MeshStandardMaterial) {
        const data = material.userData as {arkSlug?: string; arkLook?: {look: SpeciesLook | null}};
        data.arkSlug = slug;
        if (data.arkLook?.look?.shells) this.shelled.add(slug);
        const set = this.bySlug.get(slug) ?? new Set<MeshStandardMaterial>();
        set.add(material);
        this.bySlug.set(slug, set);
        (material.userData as {arkSkin?: Texture | null}).arkSkin = material.map;
        material.addEventListener("dispose", () => set.delete(material));
        const closeUp = this.closeUps.texture(slug);
        if (closeUp && this.enabled) material.map = closeUp;
    }

    private swapSkin(slug: string, texture: Texture | null) {
        this.bySlug.get(slug)?.forEach((material) => {
            const own = (material.userData as {arkSkin?: Texture | null}).arkSkin ?? null;
            material.map = texture && this.enabled ? texture : own;
        });
    }

    /** Each frame, before the animals: the island's weather and its time (the scene's world clock). */
    begin(weather: LookWeather, islandMs: number) {
        this.wetness = coatWetness(weather);
        this.dust = weatherDust(weather);
        this.islandNow = this.islandPin ?? islandMs;
        this.shells.begin();
        this.closeUps.begin();
    }

    /** One animal drawn this frame at `index` of `mesh`: its wet and dust, and (near) shells and close-up skin. */
    instance(mesh: InstancedMesh, index: number, animal: LookInstance, near: boolean) {
        const attribute = mesh.geometry.getAttribute("arkCoat") as InstancedBufferAttribute | undefined;
        if (!this.enabled) return;
        const row = ROWS[animal.slug];
        const flags = row?.[1] ?? 0;
        let wet = this.wetness;
        // In the water: a sheen, not the dark, glossy look of a coat just out of it (under water the light is soft).
        if (animal.inWater || flags & LOOK_FLAG.aquatic) wet = Math.max(wet, IN_WATER_WET);
        else if (flags & LOOK_FLAG.semiAquatic && near) wet = Math.max(wet, swimWetness(animal.id, this.islandNow));
        let dust = 0;
        if (flags & LOOK_FLAG.dusty && !animal.onSurface && wet < 0.6 && near && this.dust > 0) dust = this.dustAt(animal.x, animal.z) * this.dust * (1 - wet);
        attribute?.setXY(index, wet, dust);
        if (!near) return;
        const settings = this.settings();
        if (settings.closeUp && animal.distance < settings.closeUp.within * 1.6) this.closeUps.want(animal.slug, animal.distance);
        // A wet coat lies flat: no shells on it.
        if (settings.shells && wet < 0.5 && animal.pixels > 120 && this.shelled.has(animal.slug)) {
            const level = shellLevel(animal.distance, settings.shells.within);
            if (level.layers > 0 && level.reach > 0.02) this.shells.offer(mesh, index, animal.distance, level.layers, level.reach);
        }
    }

    /** A herd's far figure: the weather's wetness only. */
    figure(mesh: InstancedMesh, index: number) {
        if (!this.enabled) return;
        (mesh.geometry.getAttribute("arkCoat") as InstancedBufferAttribute | undefined)?.setXY(index, this.wetness, 0);
    }

    /** After the animals: the shells and the close-up skins for this frame. */
    end(now: number, shellMaterial: (source: InstancedMesh) => MeshStandardMaterial | null) {
        if (!this.enabled) return;
        const settings = this.settings();
        if (settings.shells) this.shells.end(shellMaterial, settings.shells.animals);
        this.closeUps.update(now, settings.closeUp);
    }

    /** Mark every look attribute of this mesh changed (after a frame's writes). */
    static touch(mesh: InstancedMesh) {
        const attribute = mesh.geometry.getAttribute("arkCoat") as InstancedBufferAttribute | undefined;
        if (attribute) attribute.needsUpdate = true;
    }

    private dustAt(x: number, z: number): number {
        const key = (Math.round(x / 2) + 4096) * 8192 + Math.round(z / 2) + 4096;
        let dry = this.dryness.get(key);
        if (dry === undefined) {
            dry = groundDryness(surfaceAt(Math.round(x / 2) * 2, Math.round(z / 2) * 2).weights, 0);
            this.dryness.set(key, dry);
        }
        return dry;
    }

    /**
     * The ground's height under an animal and the water's surface over it (null on dry land): exact for a near one,
     * cached on a 25 cm grid for the rest (the terrain never moves; the sea's level is applied after).
     */
    groundUnder(x: number, z: number, seaLevel: number, exact: boolean): {height: number; water: number | null} {
        // (`fresh`: the fresh water's own surface there, else null: the sea's, at its level now. Lane ark-lake-ghost: it
        // was today's lake's fixed 0 for every lake, so the v2 lake at 6 m read as dry land and its swimmers got a
        // contact shadow on its bed.)
        let cell: {height: number; fresh: number | null} | undefined;
        if (exact) {
            const sample = sampleGround(x, z);
            cell = {height: sample.height, fresh: freshFrom(sample, x, z) >= 0.5 ? freshLevelFrom(sample) : null};
        } else {
            const key = (Math.round(x * 4) + 32768) * 65536 + Math.round(z * 4) + 32768;
            cell = this.grounds.get(key);
            if (!cell) {
                const sx = Math.round(x * 4) / 4;
                const sz = Math.round(z * 4) / 4;
                const sample = sampleGround(sx, sz);
                cell = {height: sample.height, fresh: freshFrom(sample, sx, sz) >= 0.5 ? freshLevelFrom(sample) : null};
                if (this.grounds.size > 60000) this.grounds.clear();
                this.grounds.set(key, cell);
            }
        }
        // p2 (contact): the height is the DRAWN ground's (its triangles, exactly as the mesh has them: `drawn-ground.ts`), the
        // one the feet and the grounding stand use; the analytic height the cell keeps differs from it by up to metres at
        // the cliff bands, so a shadow drawn there floated up an animal's legs or sank out of sight under its feet.
        const height = drawnGroundHeight(x, z);
        const level = cell.fresh ?? seaLevel;
        return {height, water: level > height ? level : null};
    }

    /**
     * The ground's normal under an animal: its contact shadow lies on the slope. p2 (contact): the drawn triangle's own
     * (`drawn-ground.ts`), the surface the shadow is drawn on; the analytic normal on a 1 m grid tilted it out of the
     * drawn slope, so one edge stood up through the animal.
     */
    groundNormal(x: number, z: number): Vec3 {
        const g = drawnGround(x, z);
        return {x: g.nx, y: g.ny, z: g.nz};
    }

    /** How dark the contact shadow's core is: the pass's own grounding, under the sun's shadow or without it. */
    contactStrength(sunShadows: boolean): number {
        return this.enabled ? (sunShadows ? 0.34 : 0.44) : sunShadows ? 0.14 : 0.3;
    }

    dispose() {
        this.shells.dispose();
        this.closeUps.dispose();
        this.bySlug.clear();
        this.shelled.clear();
    }
}
