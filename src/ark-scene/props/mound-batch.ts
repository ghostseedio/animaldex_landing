/**
 * The termite mounds as drawn (the mounds lane): the meshes `mound-shapes.ts` makes, instanced by kind with three
 * levels of detail, each mound stood on its own slope, in a material of packed earth.
 *
 * - **Levels.** Close (the full relief, the nearest few within a dozen metres or so), mid (to the props' near radius
 *   and beyond), far (a hull of about 150 triangles, to the island view). The close meshes are tens of milliseconds
 *   of work each, so they are made only when the camera first comes near a mound of that kind, a few milliseconds a
 *   frame (`kit.ts` runSliced); until then the mid mesh stands in.
 * - **Seated on its slope.** A mound's matrix carries the ground's own fall (`mounds.ts` gx, gz) as a shear: its spires
 *   stay upright and its foot follows the slope, so no side is buried and none hangs in the air. Its apron dips under
 *   the ground at its rim, so its edge is wherever the ground meets it.
 * - **The material.** The mesh's own colours (soil, damp, rills, crevices, vents) times the place's earth (the
 *   instance's tint), with the fine crust laid over them from the ground's photo textures (`ground-textures.ts`: packed
 *   soil's grain, the cracked and cloddy relief of its rock and mud layers, three ways in world space), the rain's
 *   stains down the steep faces, and the weather's wet. Nothing is downloaded for it.
 *
 * A `MoundBatch` is a `LodBatch` to the props module (its tier, its shadows, its refill from the camera, what it
 * draws), with its own refill.
 */

import {BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3} from "three";
import {NOISE_GLSL} from "@/ark-scene/glsl";
import {ARK_GROUND_TEXTURES, GROUND_MEANS} from "@/ark-scene/ground-textures";
import {MOUND_MEASURES, keepMoundMesh, madeMoundMesh, moundMesh, moundMeshSteps, type MoundKind, type MoundLevel, type MoundMesh} from "@/ark-scene/mound-shapes";
import {moundDrawScale, moundTurn, type Mound} from "@/ark-scene/mounds";
import {LodBatch, PROPS_WEATHER, runSliced, type PropInstance, type PropsTier} from "@/ark-scene/props/kit";

// MARK: - Material

export type MoundMaterials = {close: MeshStandardMaterial; mid: MeshStandardMaterial; far: MeshStandardMaterial; dispose: () => void};

/**
 * Packed earth. `detail` 2: the crust's grain and its relief (the close level); 1: its grain alone (mid); 0: the mesh's
 * colours and the rain's stains (far).
 */
function moundMaterial(detail: 0 | 1 | 2): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.96, metalness: 0});
    const soil = GROUND_MEANS[2];
    material.onBeforeCompile = (shader) => {
        shader.uniforms.moundAlbedo = ARK_GROUND_TEXTURES.albedo;
        shader.uniforms.moundNormal = ARK_GROUND_TEXTURES.normal;
        shader.uniforms.moundReady = ARK_GROUND_TEXTURES.ready;
        shader.uniforms.propWet = PROPS_WEATHER.wet;
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vMoundW;\nvarying vec3 vMoundN;")
            // (A mound's matrix is sheared to its slope: its normals go through the matrix's own inverse, which three's
            // instancing leaves out.)
            .replace(
                "#include <defaultnormal_vertex>",
                `vec3 transformedNormal = objectNormal;
#ifdef USE_INSTANCING
transformedNormal = normalize(transpose(inverse(mat3(instanceMatrix))) * transformedNormal);
#endif
vMoundN = normalize(mat3(modelMatrix) * transformedNormal);
transformedNormal = normalMatrix * transformedNormal;
#ifdef FLIP_SIDED
transformedNormal = -transformedNormal;
#endif`
            )
            .replace(
                "#include <project_vertex>",
                `#include <project_vertex>
vec4 moundAt = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
moundAt = instanceMatrix * moundAt;
#endif
vMoundW = (modelMatrix * moundAt).xyz;`
            );
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
varying vec3 vMoundW;
varying vec3 vMoundN;
uniform highp sampler2DArray moundAlbedo;
uniform highp sampler2DArray moundNormal;
uniform float moundReady;
uniform float propWet;
${NOISE_GLSL}
float moundSoil = 1.0;
vec3 moundFace = vec3(0.0, 1.0, 0.0);
vec3 moundBlend = vec3(0.0, 1.0, 0.0);`
            )
            .replace(
                "#include <color_fragment>",
                `#include <color_fragment>
{
    // How much of this is bare soil (the mesh's alpha: a grass blade or a loose fleck is none).
#ifdef USE_COLOR_ALPHA
    moundSoil = vColor.a;
#endif
    diffuseColor.a = 1.0;
    moundFace = normalize(vMoundN);
    moundBlend = pow(abs(moundFace), vec3(4.0));
    moundBlend /= (moundBlend.x + moundBlend.y + moundBlend.z);
    vec3 w = vMoundW;
    vec3 c = diffuseColor.rgb;
${detail >= 1 ? `    if (moundReady > 0.5) {
        // The crust's grain: the ground's packed soil, three ways, its own tone taken out so the mound's colour stays.
        vec3 q = w * 1.3;
        vec3 t = texture(moundAlbedo, vec3(q.zy, 2.0)).rgb * moundBlend.x + texture(moundAlbedo, vec3(q.xz, 2.0)).rgb * moundBlend.y + texture(moundAlbedo, vec3(q.xy, 2.0)).rgb * moundBlend.z;
        vec3 d = t / vec3(${soil.map((v) => v.toFixed(4)).join(", ")});
        d = mix(vec3(dot(d, vec3(0.3333))), d, 0.3);
        c *= mix(vec3(1.0), d, 0.9 * moundSoil);
    }` : ""}
    // The rain's stains: streaks down the steep faces, broad ones and fine ones.
    float steep = 1.0 - moundFace.y * moundFace.y;
    float turn = moundBlend.z / max(moundBlend.x + moundBlend.z, 1e-4);
    float broad = mix(arkNoise(vec2(w.z * 5.0 + 3.0, w.y * 0.55)), arkNoise(vec2(w.x * 5.0 - 5.0, w.y * 0.55)), turn);
    float fine = mix(arkNoise(vec2(w.z * 21.0, w.y * 1.6 + 7.0)), arkNoise(vec2(w.x * 21.0, w.y * 1.6 - 2.0)), turn);
    c *= 1.0 + ((broad - 0.5) * 0.34 + (fine - 0.5) * 0.2) * steep * moundSoil;
    // Blotches of weathering over the whole mound, so no face is one flat tone.
    c *= 1.0 + (arkFbm(w.xz * 1.9 + w.y * 1.3) - 0.5) * 0.22 * moundSoil;
    c *= 1.0 - 0.32 * propWet;
    diffuseColor.rgb = c;
}`
            )
            .replace(
                "#include <normal_fragment_maps>",
                `#include <normal_fragment_maps>
${detail >= 2 ? `if (moundReady > 0.5 && moundSoil > 0.5) {
    // The crust's relief: cracked plates on the walls (the ground's rock layer), clods where the earth lies loose (its
    // mud), each plane's detail laid over the surface's own normal (whiteout), fading out with distance.
    vec3 w = vMoundW;
    float near = 1.0 - smoothstep(14.0, 30.0, distance(cameraPosition, w));
    if (near > 0.0) {
        float layer = moundFace.y > 0.7 + 0.25 * (arkNoise(w.xz * 2.7) - 0.5) ? 6.0 : 5.0;
        vec3 q = w * (layer > 5.5 ? 1.5 : 1.05);
        vec3 tx = texture(moundNormal, vec3(q.zy, layer)).xyz * 2.0 - 1.0;
        vec3 ty = texture(moundNormal, vec3(q.xz, layer)).xyz * 2.0 - 1.0;
        vec3 tz = texture(moundNormal, vec3(q.xy, layer)).xyz * 2.0 - 1.0;
        float s = 1.7 * near;
        tx = vec3(tx.xy * s + moundFace.zy, abs(tx.z) * moundFace.x);
        ty = vec3(ty.xy * s + moundFace.xz, abs(ty.z) * moundFace.y);
        tz = vec3(tz.xy * s + moundFace.xy, abs(tz.z) * moundFace.z);
        vec3 crust = normalize(tx.zyx * moundBlend.x + ty.xzy * moundBlend.y + tz.xyz * moundBlend.z);
        normal = normalize(mat3(viewMatrix) * crust);
    }
}` : ""}`
            )
            .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, propWet * 0.8);");
    };
    material.customProgramCacheKey = () => `ark-mound-1-${detail}`;
    return material;
}

/** The three levels' materials (one set serves every mound batch of a build). */
export function moundMaterials(): MoundMaterials {
    const close = moundMaterial(2);
    const mid = moundMaterial(1);
    const far = moundMaterial(0);
    return {close, mid, far, dispose: () => [close, mid, far].forEach((material) => material.dispose())};
}

// MARK: - Geometry

/** A mound mesh as three.js geometry: position, normal, colour (rgb and how much is soil). The arrays are the mesh's own. */
export function moundGeometry(mesh: MoundMesh): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(mesh.positions, 3));
    geometry.setAttribute("normal", new BufferAttribute(mesh.normals, 3));
    geometry.setAttribute("color", new BufferAttribute(mesh.colors, 4));
    geometry.setIndex(new BufferAttribute(mesh.index, 1));
    return geometry;
}

const UP = new Vector3(0, 1, 0);

/** A mound's matrix: turned, scaled to its site, moved there, and sheared to the ground's fall under it. */
export function moundMatrix(mound: Mound, out = new Matrix4()): Matrix4 {
    const scale = moundDrawScale(mound);
    out.compose(new Vector3(0, 0, 0), new Quaternion().setFromAxisAngle(UP, moundTurn(mound)), new Vector3(scale, scale, scale));
    const e = out.elements;
    // y' = y + gx x + gz z, on the turned and scaled mound.
    for (let column = 0; column < 3; column++) e[column * 4 + 1] += mound.gx * e[column * 4] + mound.gz * e[column * 4 + 2];
    e[12] = mound.x;
    e[13] = mound.y;
    e[14] = mound.z;
    return out;
}

/** The place's earth over a mound's own colours: lighter or darker a little by the mound, paler and sandier at the desert's edge. */
export function moundTint(mound: Mound, out = new Color()): Color {
    const tone = 0.92 + 0.16 * mound.shade;
    return out.setRGB(tone * (1 + 0.16 * mound.pale), tone * (1 + 0.1 * mound.pale), tone * (1 - 0.04 * mound.pale));
}

// MARK: - The batch

/** How near the close level is drawn (m), and how many at once, by tier (`fine` false: the phone tier). */
function closeReach(tier: PropsTier): {radius: number; cap: number} {
    return {radius: Math.min(Math.max(tier.near * 0.32, 7), 18), cap: tier.density >= 1 ? 3 : tier.fine ? 2 : 1};
}

/**
 * Every mound of one kind: a far mesh (the kind's hull), a mid mesh a variant, and a close mesh a variant once it is
 * made. To the props module it is a `LodBatch` (`near` is the first variant's mid mesh, `far` the hull).
 */
export class MoundBatch extends LodBatch {
    private readonly mounds: Mound[];
    private readonly mats: Float32Array;
    private readonly tintsOf: Float32Array;
    private readonly variants: number[];
    private readonly mids = new Map<number, InstancedMesh>();
    private readonly closes = new Map<number, InstancedMesh>();
    private readonly making = new Set<number>();
    private group: Group | null = null;
    private closeRadius = 0;
    private closeCap = 0;
    private midRadius = 0;
    private farReach = 0;
    private light = false;
    private shadows = true;
    private disposed = false;
    private stale = false;
    private readonly distance: Float32Array;
    private closeDrawn = 0;

    constructor(name: string, readonly kind: MoundKind, mounds: Mound[], private readonly materials: MoundMaterials) {
        const variants = Array.from(new Set(mounds.map((mound) => mound.variant))).sort((a, b) => a - b);
        const first = variants[0] ?? 0;
        const tinted: PropInstance[] = mounds.map((mound) => ({x: mound.x, y: mound.y, z: mound.z, turn: 0, scale: 1, tint: moundTint(mound)}));
        super(name, tinted.filter((_, i) => mounds[i].variant === first), moundGeometry(moundMesh(kind, first, 1)), moundGeometry(moundMesh(kind, 0, 2)), materials.mid, {cap: Math.max(mounds.length, 1), reach: 2, shadow: true});
        this.mounds = mounds;
        this.variants = variants;
        this.mats = new Float32Array(mounds.length * 16);
        this.tintsOf = new Float32Array(mounds.length * 3);
        this.distance = new Float32Array(mounds.length);
        const matrix = new Matrix4();
        const tint = new Color();
        mounds.forEach((mound, i) => {
            moundMatrix(mound, matrix).toArray(this.mats, i * 16);
            moundTint(mound, tint).toArray(this.tintsOf, i * 3);
        });
        // The far hull holds every mound of the kind; each variant its own mid mesh.
        if (this.far) {
            this.remake(this.far, mounds.length);
            this.far.material = materials.far;
        }
        this.mids.set(first, this.near);
        for (const variant of variants.slice(1)) {
            const mesh = this.instanced(moundGeometry(moundMesh(kind, variant, 1)), materials.mid, mounds.filter((mound) => mound.variant === variant).length, `props:${name}:near:${variant}`);
            mesh.castShadow = true;
            this.mids.set(variant, mesh);
        }
    }

    /** (The base class sized the hull's instances for its own first variant: room for every mound of the kind.) */
    private remake(mesh: InstancedMesh, count: number) {
        mesh.instanceMatrix = new InstancedBufferAttribute(new Float32Array(Math.max(count, 1) * 16), 16);
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(Math.max(count, 1) * 3).fill(1), 3);
        mesh.instanceColor.setUsage(DynamicDrawUsage);
    }

    private instanced(geometry: BufferGeometry, material: MeshStandardMaterial, count: number, name: string): InstancedMesh {
        const mesh = new InstancedMesh(geometry, material, Math.max(count, 1));
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(Math.max(count, 1) * 3).fill(1), 3);
        mesh.instanceColor.setUsage(DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        mesh.count = 0;
        mesh.visible = false;
        mesh.name = name;
        return mesh;
    }

    override get count(): number {
        return this.mounds.length;
    }

    override add(group: Group) {
        this.group = group;
        for (const mesh of Array.from(this.mids.values())) group.add(mesh);
        for (const mesh of Array.from(this.closes.values())) group.add(mesh);
        if (this.far) group.add(this.far);
    }

    override setTier(tier: PropsTier) {
        const close = closeReach(tier);
        this.closeRadius = close.radius;
        this.closeCap = close.cap;
        this.midRadius = tier.near * 2;
        this.farReach = tier.far * 2;
        // The phone tier: a lighter close mesh, without the crust's relief.
        const light = !tier.fine;
        if (light !== this.light) {
            this.light = light;
            for (const mesh of Array.from(this.closes.values())) {
                this.group?.remove(mesh);
                mesh.geometry.dispose();
                mesh.dispose();
            }
            this.closes.clear();
        }
        this.stale = true;
    }

    override setShadows(on: boolean) {
        this.shadows = on;
        for (const mesh of Array.from(this.mids.values())) mesh.castShadow = on;
        for (const mesh of Array.from(this.closes.values())) mesh.castShadow = on;
    }

    /** Make a variant's close mesh, a few milliseconds a frame; it is drawn from the refill after it is in. */
    private makeClose(variant: number) {
        if (this.making.has(variant) || this.closes.has(variant) || this.disposed) return;
        const light = this.light;
        const ready = (mesh: MoundMesh) => {
            if (this.disposed || light !== this.light || this.closes.has(variant)) return;
            const instanced = this.instanced(moundGeometry(mesh), light ? this.materials.mid : this.materials.close, Math.min(this.mounds.filter((mound) => mound.variant === variant).length, 3), `props:${this.name}:close:${variant}`);
            instanced.castShadow = this.shadows;
            this.closes.set(variant, instanced);
            this.group?.add(instanced);
            this.stale = true;
        };
        const made = madeMoundMesh(this.kind, variant, 0, light);
        if (made) {
            ready(made);
            return;
        }
        this.making.add(variant);
        void runSliced(moundMeshSteps(this.kind, variant, 0, light), 4, () => this.disposed).then((mesh) => {
            this.making.delete(variant);
            if (mesh) ready(keepMoundMesh(this.kind, variant, 0, light, mesh));
        });
    }

    /** Whether a refill is owed without the camera having moved (a close mesh came in, the tier changed). */
    get dirty(): boolean {
        return this.stale;
    }

    override update(cx: number, cy: number, cz: number) {
        this.stale = false;
        const count = this.mounds.length;
        const fills = new Map<InstancedMesh, number>();
        for (const mesh of [...Array.from(this.mids.values()), ...Array.from(this.closes.values()), ...(this.far ? [this.far] : [])]) fills.set(mesh, 0);
        const put = (mesh: InstancedMesh, i: number): boolean => {
            const at = fills.get(mesh) ?? 0;
            if (at >= mesh.instanceMatrix.count) return false;
            (mesh.instanceMatrix.array as Float32Array).set(this.mats.subarray(i * 16, i * 16 + 16), at * 16);
            if (mesh.instanceColor) (mesh.instanceColor.array as Float32Array).set(this.tintsOf.subarray(i * 3, i * 3 + 3), at * 3);
            fills.set(mesh, at + 1);
            return true;
        };
        if (!this.hidden && count) {
            // The nearest first: the close level goes to the nearest few.
            const order: number[] = [];
            for (let i = 0; i < count; i++) {
                const mound = this.mounds[i];
                const dx = mound.x - cx;
                const dy = mound.y - cy;
                const dz = mound.z - cz;
                this.distance[i] = Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (this.distance[i] <= Math.max(this.farReach, this.midRadius)) order.push(i);
            }
            order.sort((a, b) => this.distance[a] - this.distance[b]);
            let close = 0;
            for (const i of order) {
                const mound = this.mounds[i];
                const d = this.distance[i];
                // (Asked for a little before it is wanted, so it is in by the time the camera is there.)
                if (d < this.closeRadius * 1.5 && close < this.closeCap) this.makeClose(mound.variant);
                const closeMesh = this.closes.get(mound.variant);
                if (d < this.closeRadius && close < this.closeCap && closeMesh && put(closeMesh, i)) {
                    close++;
                    continue;
                }
                if (d < this.midRadius) {
                    const mid = this.mids.get(mound.variant);
                    if (mid && put(mid, i)) continue;
                }
                if (this.far && d < this.farReach) put(this.far, i);
            }
            this.closeDrawn = close;
        } else this.closeDrawn = 0;
        fills.forEach((filled, mesh) => {
            mesh.count = filled;
            mesh.visible = filled > 0;
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        });
    }

    /** What it draws now: `near` every mound at the close or the mid level, `far` the hulls. */
    override drawn(): {near: number; far: number} {
        let near = 0;
        for (const mesh of Array.from(this.mids.values())) near += mesh.count;
        for (const mesh of Array.from(this.closes.values())) near += mesh.count;
        return {near, far: this.far?.count ?? 0};
    }

    /** The meshes drawn now, each with its instances and triangles (the budget's and the proof's numbers). */
    levels(): Array<{level: MoundLevel; variant: number; instances: number; triangles: number}> {
        const out: Array<{level: MoundLevel; variant: number; instances: number; triangles: number}> = [];
        const tris = (mesh: InstancedMesh) => (mesh.geometry.index ? mesh.geometry.index.count / 3 : mesh.geometry.getAttribute("position").count / 3);
        this.closes.forEach((mesh, variant) => mesh.count && out.push({level: 0, variant, instances: mesh.count, triangles: tris(mesh)}));
        this.mids.forEach((mesh, variant) => mesh.count && out.push({level: 1, variant, instances: mesh.count, triangles: tris(mesh)}));
        if (this.far?.count) out.push({level: 2, variant: 0, instances: this.far.count, triangles: tris(this.far)});
        return out;
    }

    override dispose() {
        this.disposed = true;
        for (const mesh of [...Array.from(this.mids.values()), ...Array.from(this.closes.values())]) {
            if (mesh === this.near) continue;
            mesh.geometry.dispose();
            mesh.dispose();
        }
        super.dispose();
    }
}

/**
 * The batches for a list of mounds, one a kind, their mid and far meshes made a step at a time (a few milliseconds
 * each: the areas' and the homes' builders step them between their own).
 */
export function* moundBatchSteps(name: string, mounds: Mound[], materials: MoundMaterials): Generator<void, MoundBatch[], void> {
    const kinds = (Object.keys(MOUND_MEASURES) as MoundKind[]).filter((kind) => mounds.some((mound) => mound.form === kind));
    const out: MoundBatch[] = [];
    for (const kind of kinds) {
        const own = mounds.filter((mound) => mound.form === kind);
        // (The meshes first, each in its own steps: the batch then finds them made.)
        for (const [variant, level] of [[0, 2] as const, ...Array.from(new Set(own.map((mound) => mound.variant))).map((variant) => [variant, 1] as const)]) {
            if (madeMoundMesh(kind, variant, level)) continue;
            const steps = moundMeshSteps(kind, variant, level);
            let step = steps.next();
            while (!step.done) {
                yield;
                step = steps.next();
            }
            keepMoundMesh(kind, variant, level, false, step.value);
            yield;
        }
        out.push(new MoundBatch(`${name}-${kind}`, kind, own, materials));
    }
    return out;
}
