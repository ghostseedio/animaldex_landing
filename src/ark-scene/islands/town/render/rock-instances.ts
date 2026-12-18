/**
 * The zoo's rocks as instances (p3, lane ZOOFIX: the phone's heap). Pass 2's habitats (rockwork, kopjes, ledges, the
 * waterholes' rim stones, the halls' backdrops) put ~520 boulders of 320 faces each into the zoo's merged meshes: 167,000
 * of its 280,000 triangles, every one copied out per vertex (position, normal, colour) in the worker's arrays, the
 * page's batches and the GPU's buffers, and the steady heap rose ~75 MB. Each boulder is the kit's own (`kit.ts` rock: the
 * wild island's fractured boulder, `rock-shapes.ts`, worn and shaded smooth from its own normals, tinted per corner by
 * its own weathering), so they are drawn here as instances of one batched mesh: the same picture, one copy of each shape, one draw call.
 *
 * The barriers' rockwork (pass 1, detail 1) goes the same way. A Geo given `rocks` (an array) records its boulders there (`ROCK_STRIDE` numbers each) instead of drawing them.
 */

import {BatchedMesh, BufferAttribute, BufferGeometry, Color, Material, Matrix4, Quaternion, Vector3} from "three";
import {cachedRock, ROCK_VARIANTS} from "@/ark-scene/rock-shapes";
import {TOWN_GROUND} from "@/ark-scene/islands/town/render/surface-detail";
import {ZOO_HOLES_GLSL, ZOO_POOL_ROCK_GLSL, ZOO_POOLS} from "@/ark-scene/islands/town/render/zoo-pools";
import {gpuPort} from "@/ark-scene/gpu/ports";

/** x, y, z, sx, sy, sz, turn, r, g, b, variant, detail: one boulder as `kit.ts` rock takes it (its base at y). */
export const ROCK_STRIDE = 12;
/** p4 (townfix): added to a boulder's detail, the crag's shape instead (the big rockwork, `kit.ts` rock). */
export const CRAG = 4;
/** ZOO-PENGUINS: this detail, the wild island's bedded slab instead (a low stepped shelf: the penguin pool's ledges). */
export const SLAB = 7;

const shapes = new Map<number, BufferGeometry>();

/**
 * One boulder shape (worn, at its detail: 2 the habitats', 1 the barriers' rockwork) at unit size: its half width and half depth 1, its height 1, its base at 0, so an
 * instance's scale is the kit's (sx, sy, sz); normals and corner tints as the kit draws them (the tint's share of the
 * shape's mean colour, the instance's colour times it).
 */
export function rockShape(variant: number, detail = 2): BufferGeometry {
    const v = variant % ROCK_VARIANTS.boulder;
    const key = v * 8 + detail;
    const found = shapes.get(key);
    if (found) return found;
    // p4 (townfix): a detail past `CRAG` is the wild island's bedded crag (stepped strata, split by joints) at its detail
    // less CRAG: the zoo's big rockwork (`kit.ts` rock), no longer a smooth boulder blown up to a kopje.
    // (The crag at detail 1 whatever the boulder's: 320 faces, a habitat boulder's own count; its detail 2 is 1,280.)
    const m = detail === SLAB ? cachedRock("slab", v % ROCK_VARIANTS.slab, 1, true) : detail >= CRAG ? cachedRock("crag", v, 1, true) : cachedRock("boulder", v, detail, true);
    const [x0, , z0] = m.bounds.min;
    const [x1, y1, z1] = m.bounds.max;
    const kx = 2 / (x1 - x0);
    const ky = 1 / y1;
    const kz = 2 / (z1 - z0);
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    const count = m.positions.length / 3;
    const mean = [0, 0, 0];
    for (let i = 0; i < m.colors.length; i++) mean[i % 3] += m.colors[i];
    for (let k = 0; k < 3; k++) mean[k] = mean[k] / (m.colors.length / 3) || 1;
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const colours = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        positions[i * 3] = (m.positions[i * 3] - mx) * kx;
        positions[i * 3 + 1] = m.positions[i * 3 + 1] * ky;
        positions[i * 3 + 2] = (m.positions[i * 3 + 2] - mz) * kz;
        // (A normal under a stretch: divided by it; the instance's own stretch is three's to undo.)
        const nx = m.normals[i * 3] / kx;
        const ny = m.normals[i * 3 + 1] / ky;
        const nz = m.normals[i * 3 + 2] / kz;
        const l = Math.hypot(nx, ny, nz) || 1;
        normals[i * 3] = nx / l;
        normals[i * 3 + 1] = ny / l;
        normals[i * 3 + 2] = nz / l;
        for (let k = 0; k < 3; k++) colours[i * 3 + k] = Math.min(Math.max(m.colors[i * 3 + k] / mean[k], 0.4), 1.5);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new BufferAttribute(normals, 3));
    geometry.setAttribute("color", new BufferAttribute(colours, 3));
    geometry.setIndex(new BufferAttribute(count > 65535 ? new Uint32Array(m.index) : new Uint16Array(m.index), 1));
    geometry.computeBoundingSphere();
    shapes.set(key, geometry);
    return geometry;
}

/**
 * The records' boulders as one batched mesh (three's `BatchedMesh`: one draw call, its shapes added once, each boulder an
 * instance with its own matrix and colour, culled one by one). Its shapes are copied in: dispose the mesh, not them.
 */
export class RockInstances {
    readonly meshes: BatchedMesh[] = [];
    private readonly ids: number[] = [];
    private readonly groups: number[] = [];
    private readonly shown: Uint8Array;

    /** `groupOf`: each boulder's group (a town chunk) for `setShown`. */
    constructor(records: ArrayLike<number>, material: Material, name: string, options: {castShadow: boolean; groupOf?: (x: number, z: number) => number} = {castShadow: true}) {
        const n = Math.floor(records.length / ROCK_STRIDE);
        const keyOf = (i: number) => (Math.round(records[i * ROCK_STRIDE + 10]) % ROCK_VARIANTS.boulder) * 8 + Math.round(records[i * ROCK_STRIDE + 11]);
        const keys = Array.from(new Set(Array.from({length: n}, (_, i) => keyOf(i)))).sort((a, b) => a - b);
        const geometries = keys.map((k) => rockShape(Math.floor(k / 8), k % 8));
        const vertices = geometries.reduce((t, g) => t + g.getAttribute("position").count, 0);
        const indices = geometries.reduce((t, g) => t + (g.index?.count ?? 0), 0);
        const mesh = new BatchedMesh(Math.max(n, 1), Math.max(vertices, 1), Math.max(indices, 1), material);
        mesh.name = name;
        mesh.castShadow = options.castShadow;
        mesh.receiveShadow = true;
        const geometryOf = new Map(keys.map((k, i) => [k, mesh.addGeometry(geometries[i])]));
        const position = new Vector3();
        const scale = new Vector3();
        const turn = new Quaternion();
        const up = new Vector3(0, 1, 0);
        const colour = new Color();
        const matrix = new Matrix4();
        for (let i = 0; i < n; i++) {
            const o = i * ROCK_STRIDE;
            const id = mesh.addInstance(geometryOf.get(keyOf(i))!);
            // (The kit turns a local point by `turn` as x' = x cos − z sin: three's turn about +y by −turn.)
            turn.setFromAxisAngle(up, -records[o + 6]);
            mesh.setMatrixAt(id, matrix.compose(position.set(records[o], records[o + 1], records[o + 2]), turn, scale.set(records[o + 3], records[o + 4], records[o + 5])));
            mesh.setColorAt(id, colour.setRGB(records[o + 7], records[o + 8], records[o + 9]));
            this.ids.push(id);
            this.groups.push(options.groupOf ? options.groupOf(records[o], records[o + 2]) : 0);
        }
        mesh.computeBoundingSphere();
        if (n) this.meshes.push(mesh);
        else mesh.dispose();
        this.shown = new Uint8Array(n).fill(1);
    }

    /** Hides the boulders of the groups not shown (a chunk the streamer does not draw), as their chunk's batches are. */
    setShown(shown: ((group: number) => boolean) | null) {
        const mesh = this.meshes[0];
        if (!mesh) return;
        for (let i = 0; i < this.ids.length; i++) {
            const on = !shown || shown(this.groups[i]) ? 1 : 0;
            if (this.shown[i] === on) continue;
            this.shown[i] = on;
            mesh.setVisibleAt(this.ids[i], on === 1);
        }
    }

    get count(): number {
        return this.ids.length;
    }

    dispose() {
        for (const mesh of this.meshes) {
            mesh.removeFromParent();
            mesh.dispose();
        }
    }
}

/**
 * The zoo's rocks' surface (p4 (townfix): strata, joints, grain), in the town's frame. ZOO-GRAPHICS (2026-12-01; the
 * owner: "rocks in enclosures"): they read as smooth sacks with painted bands. Now the beds' seams are thinner and broken,
 * the stone mottled at two scales, and close up the surface has relief on the shading normal (lumps, pits, fine grain,
 * the seams and joints cut in), lichen on the faces that look up (grey-green crusts, a few orange), and at the foot,
 * from the ground's height map (`surface-detail.ts` TOWN_GROUND), a damp, soil-stained band that is a little glossy.
 * The palest rocks are toned down so a boulder in the sun is not white. Detail and relief off on the low tier.
 */
export function strataRock<M extends Material>(material: M): M {
    const previous = material.onBeforeCompile;
    const previousKey = material.customProgramCacheKey;
    const defaultKey = previousKey === Material.prototype.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
        previous.call(material, shader, renderer);
        // ZOO-PENGUINS: the penguin pool's waterline and guano (`render/penguin-pool.ts`).
        Object.assign(shader.uniforms, ZOO_POOLS);
        shader.fragmentShader = shader.fragmentShader.replace("void main() {", `${ZOO_HOLES_GLSL}\nuniform float zooPoolLevel;\nvoid main() {`);
        Object.assign(shader.uniforms, {rkGround: TOWN_GROUND.map, rkGroundRect: TOWN_GROUND.rect, rkGroundOrigin: TOWN_GROUND.origin, rkDetailOn: TOWN_GROUND.detail});
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
uniform sampler2D rkGround;
uniform vec4 rkGroundRect;
uniform vec4 rkGroundOrigin;
uniform float rkDetailOn;
float rkRelief = 0.0;
float rkWet = 0.0;
float rkHash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float rkNoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(rkHash3(i), rkHash3(i + vec3(1, 0, 0)), f.x), mix(rkHash3(i + vec3(0, 1, 0)), rkHash3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(rkHash3(i + vec3(0, 0, 1)), rkHash3(i + vec3(1, 0, 1)), f.x), mix(rkHash3(i + vec3(0, 1, 1)), rkHash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// The gap to the second-nearest of jittered points (0 on an edge between two cells): a fracture network.
float rkEdge(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    float d1 = 8.0;
    float d2 = 8.0;
    for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
            vec2 o = vec2(float(x), float(y));
            vec2 r = o + vec2(rkHash3(vec3(i + o, 1.7)), rkHash3(vec3(i + o, 8.3))) - f;
            float d = dot(r, r);
            if (d < d1) {
                d2 = d1;
                d1 = d;
            } else if (d < d2) {
                d2 = d;
            }
        }
    }
    return sqrt(d2) - sqrt(d1);
}
float rkAbove(vec3 w) {
    if (rkGroundRect.w < 0.5) return 9.0;
    vec2 uv = (w.xz - rkGroundOrigin.xz - rkGroundRect.xy) / rkGroundRect.z;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 9.0;
    return w.y - rkGroundOrigin.y - texture(rkGround, uv).r;
}`
            )
            .replace(
                "#include <color_fragment>",
                `#include <color_fragment>
{
    vec3 sw = vTownWorld;
    vec3 sn = normalize(vTownNormal);
    float near = (1.0 - smoothstep(10.0, 40.0, length(vViewPosition))) * rkDetailOn;
    float steep = 1.0 - smoothstep(0.55, 0.9, abs(sn.y));
    float warp = townNoise(sw.xz * 0.31) * 1.3 + townNoise(sw.xz * 1.9) * 0.18;
    float bedY = sw.y * 2.3 + warp + dot(sw.xz, vec2(0.21, 0.13)) + townNoise(sw.xz * 4.1 + sw.y) * 0.12;
    float bed = floor(bedY);
    float f = fract(bedY);
    float tone = 0.8 + 0.32 * townHash(vec2(bed, 3.7));
    // (u before the seam that reads it: declared after it, the program did not compile and the zoo's rockwork drew nothing.)
    vec2 across = normalize(vec2(-sn.z, sn.x) + vec2(1e-4));
    float u = dot(sw.xz, across);
    // The seams thin and broken (they read as painted bands round a sack), the joints only here and there.
    float broken = smoothstep(0.45, 0.8, townNoise(vec2(u * 0.9, bed * 1.3)));
    float seam = (smoothstep(0.93, 0.985, f) + (1.0 - smoothstep(0.0, 0.025, f)) * 0.5) * broken;
    float under = smoothstep(0.6, 0.95, f) * 0.18;
    float joint = (1.0 - smoothstep(0.0, 0.016, abs(townNoise(vec2(u * 1.3, bed * 0.37 + sw.y * 0.4)) - 0.5) - 0.004)) * step(0.5, townHash(vec2(floor(u * 0.9), bed)));
    float grain = 0.92 + 0.16 * townNoise(sw.xz * 9.0 + sw.y * 7.0);
    float m1 = rkNoise3(sw * 1.6);
    float m2 = rkNoise3(sw * 5.9 + 3.1);
    vec3 stone = diffuseColor.rgb * tone * grain * (0.84 + 0.22 * m1 + 0.1 * m2);
    stone *= 1.0 - (0.3 * min(seam, 1.0) + under) * steep;
    stone *= 1.0 - 0.5 * joint * steep;
    stone = mix(stone, stone * 1.1 + 0.008, smoothstep(0.65, 0.92, sn.y));
    // Close up: pits and fine grain in the colour, lichen crusts on the faces that look up.
    float pits = smoothstep(0.76, 0.88, rkNoise3(sw * 17.0)) * near;
    float fine = rkNoise3(sw * 29.0);
    // Cracks: a fracture network (cells about 40 cm across) on the plane the face looks along most, only some of its
    // edges open (the rest closed joints), wavering a little.
    vec3 an = abs(sn);
    vec2 fp = an.y > max(an.x, an.z) ? sw.xz : an.x > an.z ? sw.zy : sw.xy;
    fp += vec2(rkNoise3(sw * 6.0), rkNoise3(sw * 6.0 + 4.0)) * 0.06;
    float edge = rkEdge(fp * 1.15);
    float crack = (1.0 - smoothstep(0.008, 0.03, edge)) * smoothstep(0.62, 0.74, rkNoise3(sw * 0.9 + 5.0)) * near;
    stone *= (1.0 - 0.16 * pits) * (1.0 - 0.35 * crack) * mix(1.0, 0.9 + 0.2 * fine, near);
    float lichen = smoothstep(0.58, 0.72, rkNoise3(sw * 2.1 + 7.0) * 0.7 + rkNoise3(sw * 8.7) * 0.3) * smoothstep(-0.15, 0.6, sn.y);
    vec3 lichenC = mix(vec3(0.5, 0.52, 0.43), vec3(0.7, 0.5, 0.22), step(0.8, rkNoise3(sw * 1.1 + 3.0)));
    stone = mix(stone, lichenC * (0.8 + 0.3 * fine), lichen * 0.45);
    // The palest stone toned down (a boulder in the sun read white).
    float lum = dot(stone, vec3(0.3, 0.59, 0.11));
    stone *= mix(1.0, 0.34 / max(lum, 1e-3), smoothstep(0.34, 0.6, lum));
    // The foot: damp and soil-stained where it meets the ground, a little glossy.
    float above = near > 0.0 || rkDetailOn > 0.5 ? rkAbove(sw) : 9.0;
    float foot = 1.0 - smoothstep(0.0, 0.3 + 0.2 * m1, above);
    stone = mix(stone, stone * vec3(0.52, 0.46, 0.38), foot * 0.7);
    float moss = (1.0 - smoothstep(0.05, 0.55 + 0.3 * m2, above)) * smoothstep(0.55, 0.7, rkNoise3(sw * 3.7 + 1.0)) * (1.0 - foot * 0.5);
    stone = mix(stone, stone * vec3(0.62, 0.78, 0.42), moss * 0.45);
    rkWet = foot * 0.6;
    rkRelief = (rkNoise3(sw * 3.1) * 0.035 + rkNoise3(sw * 9.0) * 0.006 + fine * 0.003 - pits * 0.003 - crack * 0.008) * near;
    diffuseColor.rgb = stone;
    ${ZOO_POOL_ROCK_GLSL}
}`
            )
            .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.5, rkWet);")
            .replace(
                "#include <lights_fragment_begin>",
                `if (rkDetailOn > 0.5) {
    vec3 bdx = dFdx(-vViewPosition);
    vec3 bdy = dFdy(-vViewPosition);
    vec3 r1 = cross(bdy, normal);
    vec3 r2 = cross(normal, bdx);
    float det = dot(bdx, r1);
    vec3 grad = sign(det) * (dFdx(rkRelief) * r1 + dFdy(rkRelief) * r2);
    // (GPU-BLACK: zero screen derivatives leave the normal as it was: normalize(0) is a NaN, a black block on NVIDIA.)
    vec3 rkBent = abs(det) * normal - grad;
    normal = dot(rkBent, rkBent) > 0.0 ? normalize(rkBent) : normal;
}
#include <lights_fragment_begin>`
            );
    };
    material.customProgramCacheKey = () => `${defaultKey ? previous.toString() : previousKey.call(material)}|strata-rock-3`;
    material.needsUpdate = true;
    // (WebGPU: the same in TSL, under the town's kit, "surfaces:strata-rock"; the WebGL build gets the material back untouched.)
    return gpuPort("surfaces:strata-rock", material);
}
