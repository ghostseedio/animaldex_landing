/**
 * The ways in that den, burrow, cave and crevice animals sleep in (docs/ark/props.md, "Burrows and dens"): the
 * sleep lane walks such an animal into its roost's entrance and sinks it in (`sleep.ts` goesIntoRoost: a `burrow:`,
 * `burrow_entrance:` or `cave_mouth:` point), so the props draw the entrance there.
 *
 * - **A burrow mouth** is a hole, not a thing set on the ground. The ground cannot be cut, so the opening is a flat
 *   patch lying in the ground's own plane whose shader looks into a tunnel that is not there (`HOLE`): the eye's ray
 *   is carried down the tunnel to the wall it would meet, and that wall is drawn, with the soil's own texture, lit
 *   by the sun only where the sun reaches in through the opening and by less and less sky the deeper it is, into
 *   black. From any side the far wall slides behind the near edge as a real hole's does, and nothing stands above
 *   the ground but the lip of turned earth round the back, its crumbs and roots.
 * - **Its spoil** is thrown out downhill: low heaps, each seated on the ground where it lies (so the fan follows any
 *   slope or fold), their edges crumbled away into the grass.
 * - **A rock den** is a crevice between rocks at a rock's foot, seen into the same way, with fallen stones before it.
 *
 * How big and what shape each is comes from the animal's kind (`burrow-kinds.ts`, the sourced table): a rabbit's
 * round hole, a fox's tall one, a badger's low arch with its heaps, a prairie dog's mound. A kind that does not dig
 * gets none. Each is drawn only for an animal aboard, where the scene's schedule puts its roost (`scene-modules.ts`
 * roostOf), the same for every viewer. Several animals sharing one roost share one entrance, sized to the biggest.
 *
 * Cost: instanced (`kit.ts` LodBatch), one draw call a shape near and one far, full detail only close, a flat patch
 * further out, nothing past where a hole can be read. No textures or models of its own: the ground's.
 */

import {BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, Vector3, type MeshStandardMaterial} from "three";
import {mergeGeometries, mergeVertices} from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {ARK_SUN} from "@/ark-scene/glsl";
import {ARK_GROUND_TEXTURES} from "@/ark-scene/ground-textures";
import {ZONE_PALETTES} from "@/ark-scene/palettes";
import {drawnGround, drawnGroundHeight} from "@/ark-scene/grounding/drawn-ground";
import {burrowSpecOf, rockGap, type BurrowShape, type BurrowSpec} from "@/ark-scene/props/burrow-kinds";
import {LodBatch, lumpy, propMaterial, type PropInject, type PropInstance} from "@/ark-scene/props/kit";
import {inRock} from "@/ark-scene/map/rocks";
import {surfaceAt} from "@/ark-scene/sampler";
import {fbm, hashString, sampleGround, seeded, smoothstep} from "@/ark-scene/world";

/** A way in to draw: its roost point (id and where), the animal's body length (m, `arkBody(...).metres`), its roost kind. */
export type DenEntrance = {point: string; x: number; y: number; z: number; nx: number; ny: number; nz: number; length: number; kind: string; slug: string};

/** Which roosts get an entrance drawn, and how (the sleep lane's ways in). */
export function entranceStyle(point: string | null, kind: string): "burrow" | "rock" | null {
    if (!point) return null;
    const id = roostPointId(point);
    // (The map lane's dug burrow, `map:burrow`, and its rock den at a drawn rock's foot, `map:rock_foot`.)
    if (id.startsWith("cave_mouth:") || id === "rock_foot") return "rock";
    if (id === "burrow" || id.startsWith("burrow:") || id.startsWith("burrow_entrance:")) return kind === "crevice" ? "rock" : "burrow";
    // A crevice or cave sleeper on a rock's face or ledge: the crevice it tucks into, in that rock.
    if ((kind === "crevice" || kind === "cave") && (id.startsWith("rock_face:") || id.startsWith("ledge:") || id.startsWith("cliff_ledge:"))) return "rock";
    return null;
}

/**
 * A roost point's own id. The map lane's roosts (`map/place.ts` scheduleRoost, the schedule's roost for every placed
 * animal) carry `map:` before it (`map:burrow_entrance:…`, `map:rock_face:…`), or are one of its own spots with no
 * point of their own (`map:burrow`, `map:rock_foot`).
 */
export function roostPointId(point: string): string {
    return point.startsWith("map:") ? point.slice(4) : point;
}

/** One entrance per roost point; the map's spots with no point of their own (no `:` in the id) are one per place. */
function entranceKey(entrance: DenEntrance): string {
    return roostPointId(entrance.point).includes(":") ? entrance.point : `${entrance.point}@${entrance.x.toFixed(2)},${entrance.z.toFixed(2)}`;
}

/**
 * What is drawn at an animal's roost: a dug burrow sized by its kind, a rock den sized by its body, or nothing (the
 * roost is no way in, or its kind does not dig).
 */
export function entranceOf(point: string | null, kind: string, slug: string, length: number): {style: "burrow"; spec: BurrowSpec} | {style: "rock"; gap: number} | null {
    const style = entranceStyle(point, kind);
    if (style === "rock") return {style, gap: rockGap(length)};
    if (style !== "burrow") return null;
    const spec = burrowSpecOf(slug, length);
    return spec ? {style, spec} : null;
}

// MARK: - The hole's shader

/**
 * The hole (`kit.ts` PropInject). An opening's vertices carry `aHole` (1 a hole in the ground, 2 one in a wall; its
 * half-width and half-length in the opening's plane; how far forward its flat floor cuts it, 2 for none) and `aHoleC`
 * (its middle, and how far back the tunnel runs for each unit down). In the opening's own frame (x across, y out of
 * it, z toward its floor side) the tunnel is the opening's outline carried down and back, so sheared flat it is a
 * straight prism and the ray's way out of it is one square root.
 *
 * `aFade` crumbles an edge away: below 1 a fragment is kept by a grain-sized hash of where it is in the world, so a
 * skirt of soil thins out into the grass as loose crumbs do, with no blending (and no sorting).
 */
/** 1 where the soil's grain is lit from the ground's normal map (the tiers with fine detail); 0 on the low tier: one texture read less a pixel. */
export const BURROW_FINE = {value: 1};

const HOLE: PropInject = {
    key: "burrow-hole-5",
    uniforms: {arkBurrowSun: ARK_SUN, arkBurrowNormal: ARK_GROUND_TEXTURES.normal, arkBurrowFine: BURROW_FINE},
    vertexPars: `attribute vec4 aHole;
attribute vec4 aHoleC;
attribute float aFade;
uniform vec3 arkBurrowSun;
varying vec4 vHole;
varying float vFade;
varying float vHoleShear;
varying vec3 vHoleP;
varying vec3 vHoleRay;
varying vec3 vHoleSun;
varying vec3 vHoleV0;
varying vec3 vHoleV1;
varying vec3 vHoleV2;`,
    vertex: `vHole = aHole;
vFade = aFade;
vHoleShear = aHoleC.w;
vHoleP = vec3(0.0);
vHoleRay = vec3(0.0, -1.0, 0.0);
vHoleSun = vec3(0.0, 1.0, 0.0);
vHoleV0 = vec3(1.0, 0.0, 0.0);
vHoleV1 = vec3(0.0, 1.0, 0.0);
vHoleV2 = vec3(0.0, 0.0, 1.0);
if (aHole.x > 0.5) {
    mat3 holeM = mat3(modelMatrix);
    #ifdef USE_INSTANCING
    holeM = holeM * mat3(instanceMatrix);
    #endif
    // The opening's frame from the prop's: as it is for a hole in the ground; a wall's opening lies in x and y, the tunnel going in along -z.
    mat3 holeC = aHole.x > 1.5 ? mat3(1.0, 0.0, 0.0, 0.0, 0.0, -1.0, 0.0, 1.0, 0.0) : mat3(1.0);
    mat3 holeW = holeC * inverse(holeM);
    vHoleP = holeC * (transformed - aHoleC.xyz);
    vHoleRay = holeW * (vPropWorld - cameraPosition);
    vHoleSun = holeW * arkBurrowSun;
    mat3 holeV = mat3(viewMatrix) * holeM * transpose(holeC);
    vHoleV0 = holeV[0];
    vHoleV1 = holeV[1];
    vHoleV2 = holeV[2];
}`,
    fragmentPars: `varying vec4 vHole;
varying float vFade;
varying float vHoleShear;
varying vec3 vHoleP;
varying vec3 vHoleRay;
varying vec3 vHoleSun;
varying vec3 vHoleV0;
varying vec3 vHoleV1;
varying vec3 vHoleV2;
float holeIs = 0.0;
float holeSun = 1.0;
float holeSky = 1.0;
vec3 holeNormal = vec3(0.0, 0.0, 1.0);
uniform highp sampler2DArray arkBurrowNormal;
uniform float arkBurrowFine;
float holeHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float holeNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(holeHash(i), holeHash(i + vec2(1.0, 0.0)), f.x), mix(holeHash(i + vec2(0.0, 1.0)), holeHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
    surface: `if (vFade < 0.999) {
    // Crumbs: kept by a noise of where it lies, in clumps a few centimetres across and grains under one; once a grain
    // is smaller than a pixel, a plain edge.
    vec2 fp = vPropWorld.xz + vPropWorld.y * 0.37;
    // (The finer grain is a smooth noise where the tier has fine detail; on the low tier a plain hash of the grain, a third of the cost.)
    float fn = 0.62 * holeNoise(fp * 34.0) + 0.38 * (arkBurrowFine > 0.5 ? holeNoise(fp * 93.0 + 13.0) : holeHash(floor(fp * 93.0) + 13.0));
    fn = mix(fn, 0.5, smoothstep(0.5, 1.6, max(fwidth(fp.x), fwidth(fp.y)) * 93.0));
    if (fn > 0.1 + 0.86 * vFade) discard;
}
if (vHole.x > 0.5) {
    holeIs = 1.0;
    vec2 holeAx = vHole.yz;
    float holeS = vHoleShear;
    vec3 holeRd = vHoleRay;
    float holeDown = max(-holeRd.y, 1e-4 * length(holeRd));
    // Where the ray comes in, and how it crosses the tunnel's outline as it goes down (the outline is a unit circle here).
    vec2 holeP = vHoleP.xz / holeAx;
    holeP *= min(1.0, 0.998 / max(length(holeP), 1e-4));
    holeP.y = min(holeP.y, vHole.w);
    vec2 holeQ = vec2(holeRd.x, holeRd.z + holeS * holeDown) / holeAx;
    float holeQQ = dot(holeQ, holeQ);
    float holePQ = dot(holeP, holeQ);
    float holeLam = 8.0 / holeDown;
    if (holeQQ > 1e-12) holeLam = min(holeLam, (-holePQ + sqrt(max(holePQ * holePQ - holeQQ * (dot(holeP, holeP) - 1.0), 0.0))) / holeQQ);
    // Its flat floor (a badger's, a tortoise's): met first, it is the floor that is seen.
    float holeFloor = 0.0;
    if (holeQ.y > 1e-7) {
        float holeLc = (vHole.w - holeP.y) / holeQ.y;
        if (holeLc < holeLam) {
            holeLam = holeLc;
            holeFloor = 1.0;
        }
    }
    float holeT = holeLam * holeDown;
    vec2 holeH = holeP + holeLam * holeQ;
    vec3 holeN = holeFloor > 0.5 ? vec3(0.0, holeS, -1.0) : vec3(-holeH.x * holeAx.y, holeS * holeAx.x * holeH.y, -holeAx.x * holeH.y);
    holeN = normalize(holeN + vec3(0.0, 1e-5, 0.0));
    // The sun on that wall: only where the way back up to the sun leaves through the opening.
    vec3 holeL = normalize(vHoleSun);
    float holeLit = 0.0;
    if (holeL.y > 0.03) {
        vec2 holeE = holeH + (holeT / holeL.y) * vec2(holeL.x, holeL.z - holeS * holeL.y) / holeAx;
        holeLit = 0.8 * (1.0 - smoothstep(0.4, 1.0, length(holeE))) * (1.0 - smoothstep(vHole.w - 0.4, vHole.w, holeE.y));
    }
    // The sky: less of it seen from each step along the tunnel (a shallow one's roof hides it sooner), none from deep inside.
    float holeDeep = holeT * sqrt(1.0 + holeS * holeS);
    float holeDark = 1.0 - smoothstep(1.6, 5.2, holeDeep);
    holeSun = holeLit * holeDark;
    holeSky = holeDark * (0.42 + 0.4 * clamp(holeN.y * 1.6 + 0.3, 0.0, 1.0)) / (1.0 + 1.5 * holeDeep * holeDeep);
    holeNormal = normalize(mat3(vHoleV0, vHoleV1, vHoleV2) * holeN);
    // The soil's texture is read on the wall itself, where the ray meets it; damp and darker further in; no snow lies in it.
    propN = normalize(holeNormal * mat3(viewMatrix));
    propAt = vPropWorld + (vPropWorld - cameraPosition) * holeLam;
    propUp = -1.0;
    diffuseColor.rgb *= mix(1.0, 0.6, smoothstep(0.15, 1.8, holeT));
}`,
    normal: `if (holeIs > 0.5) normal = holeNormal;
if (arkBurrowFine > 0.5 && propTexReady > 0.5) {
    // The soil's own grain in the light (the ground's normal map, its soil layer), round the surface's normal in the world.
    vec3 fineAxis = abs(propN);
    vec2 fineUv = fineAxis.y > 0.55 ? propAt.xz : (fineAxis.x > fineAxis.z ? propAt.zy : propAt.xy);
    vec3 fineN = texture(arkBurrowNormal, vec3(fineUv * 1.5, 2.0)).xyz * 2.0 - 1.0;
    vec3 fineT = normalize(vec3(1.0, 0.0, 1e-4) - propN * propN.x);
    vec3 fineB = cross(fineT, propN);
    normal = normalize((viewMatrix * vec4(normalize(fineT * fineN.x * 1.7 + fineB * fineN.y * 1.7 + propN * fineN.z), 0.0)).xyz);
}`,
    lights: `if (holeIs > 0.5) {
    reflectedLight.directDiffuse *= holeSun;
    reflectedLight.indirectDiffuse *= holeSky;
    reflectedLight.directSpecular = vec3(0.0);
    reflectedLight.indirectSpecular = vec3(0.0);
}`
};

/**
 * A crack or crevice in rock has a bottom (the owner 12-04, the leopard gecko's crack in its boulder: "a black patch on
 * the boulder"): with none, a crack seen into from almost anywhere carried the eye past where the sky reaches and was
 * drawn (0, 0, 0), a hole cut in the rock to nowhere. A rock's (the cracks in a rock's face and the dens at its foot,
 * the rock material's) ends `ROCK_HOLE_BOTTOM` half-widths in, and the sky seen in it falls off gently (it is never deep):
 * its walls and bottom are its own stone in shade, the sun on them where it reaches in. A burrow dug in the ground keeps
 * its tunnel into black.
 */
export const ROCK_HOLE_BOTTOM = 1.3;
/** The light in a rock's crack at its lip (a share of the open sky's on the indirect light; the rock's own bounce in it). */
export const ROCK_HOLE_LIGHT = 3.6;
const HOLE_ROCK: PropInject = {
    ...HOLE,
    key: `${HOLE.key}-rock`,
    surface: HOLE.surface!
        .replace("    float holeT = holeLam * holeDown;", `    if (holeLam * holeDown > ${ROCK_HOLE_BOTTOM.toFixed(2)}) {
        holeLam = ${ROCK_HOLE_BOTTOM.toFixed(2)} / holeDown;
        holeFloor = 2.0;
    }
    float holeT = holeLam * holeDown;`)
        .replace("    vec3 holeN = holeFloor > 0.5 ?", "    vec3 holeN = holeFloor > 1.5 ? vec3(0.0, 1.0, 0.0) : holeFloor > 0.5 ?")
        // (The light in a crack falls off gently: it is never deep. Its walls and bottom take the sky and the light the rock
        // throws back into it, `ROCK_HOLE_LIGHT` at its lip, seven tenths of that at its bottom: stone in shade, not a void.)
        .replace("    holeSky = holeDark * (0.42 + 0.4 * clamp(holeN.y * 1.6 + 0.3, 0.0, 1.0)) / (1.0 + 1.5 * holeDeep * holeDeep);", `    holeSky = ${ROCK_HOLE_LIGHT.toFixed(2)} * (0.42 + 0.4 * clamp(holeN.y * 1.6 + 0.3, 0.0, 1.0)) * (1.0 - 0.3 * smoothstep(0.0, 1.6, holeDeep));`)
};

/**
 * The burrows' material: the kit's (the ground's soil texture, darker and shinier when wet) with the hole and the
 * crumbled edges. It sits a hair in front of the ground it lies in, so the opening and the thin skirts never
 * fight it.
 */
export function burrowMaterial(rock = false): MeshStandardMaterial {
    // (A rock den's is the ground's rock layer on faceted blocks; the hole is the same.)
    // (Not the kit's cold kind: the ground a burrow is dug in takes no frost at dawn, so its turned earth takes none either.)
    const material = rock ? propMaterial({roughness: 0.95, texture: 5, textureScale: 0.9, textureStrength: 0.8, growth: true, inject: HOLE_ROCK}) : propMaterial({roughness: 1, texture: 2, textureScale: 1.5, textureStrength: 0.75, growth: true, inject: HOLE});
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -2;
    return material;
}

// MARK: - Geometry

const UP = new Vector3(0, 1, 0);
type Shade = number | [number, number, number];

/** Triangles being gathered: positions, a shade (times the instance's soil colour), how solid the edge is, the build stage. */
class Soup {
    private readonly position: number[] = [];
    private readonly color: number[] = [];
    private readonly fade: number[] = [];
    private readonly build: number[] = [];
    private readonly index: number[] = [];

    vertex(x: number, y: number, z: number, shade: Shade, fade = 1, build = 0): number {
        this.position.push(x, y, z);
        if (typeof shade === "number") this.color.push(shade, shade, shade);
        else this.color.push(shade[0], shade[1], shade[2]);
        this.fade.push(fade);
        this.build.push(build);
        return this.position.length / 3 - 1;
    }

    /** A triangle, wound to face `toward`. */
    tri(a: number, b: number, c: number, toward: Vector3 = UP) {
        const p = this.position;
        const ux = p[b * 3] - p[a * 3];
        const uy = p[b * 3 + 1] - p[a * 3 + 1];
        const uz = p[b * 3 + 2] - p[a * 3 + 2];
        const vx = p[c * 3] - p[a * 3];
        const vy = p[c * 3 + 1] - p[a * 3 + 1];
        const vz = p[c * 3 + 2] - p[a * 3 + 2];
        const facing = (uy * vz - uz * vy) * toward.x + (uz * vx - ux * vz) * toward.y + (ux * vy - uy * vx) * toward.z;
        if (facing >= 0) this.index.push(a, b, c);
        else this.index.push(a, c, b);
    }

    quad(a: number, b: number, c: number, d: number, toward: Vector3 = UP) {
        this.tri(a, b, c, toward);
        this.tri(a, c, d, toward);
    }

    /** The gathered triangles: smooth normals across them (or each its own), then unindexed, as the kit's props are. */
    geometry(smooth = true, hole: [number, number, number, number] | null = null, holeC: [number, number, number, number] | null = null): BufferGeometry {
        const indexed = new BufferGeometry();
        indexed.setAttribute("position", new BufferAttribute(new Float32Array(this.position), 3));
        indexed.setAttribute("color", new BufferAttribute(new Float32Array(this.color), 3));
        indexed.setAttribute("aFade", new BufferAttribute(new Float32Array(this.fade), 1));
        indexed.setAttribute("aBuild", new BufferAttribute(new Float32Array(this.build), 1));
        indexed.setIndex(this.index);
        if (smooth) indexed.computeVertexNormals();
        const flat = indexed.toNonIndexed();
        if (!smooth) flat.computeVertexNormals();
        return holed(flat, hole, holeC);
    }
}

/** The opening's attributes on every vertex (none: zeros). */
function holed(geometry: BufferGeometry, hole: [number, number, number, number] | null, holeC: [number, number, number, number] | null): BufferGeometry {
    const count = geometry.getAttribute("position").count;
    const a = new Float32Array(count * 4);
    const c = new Float32Array(count * 4);
    if (hole && holeC) {
        for (let i = 0; i < count; i++) {
            a.set(hole, i * 4);
            c.set(holeC, i * 4);
        }
    }
    geometry.setAttribute("aHole", new BufferAttribute(a, 4));
    geometry.setAttribute("aHoleC", new BufferAttribute(c, 4));
    return geometry;
}

/** A lump (a clod, a pebble, a stone) at a place: rounded for earth, faceted for stone. */
function lump(radius: number, at: [number, number, number], squash: number, shade: Shade, random: () => number, options: {detail?: number; build?: number; facets?: boolean; rough?: number} = {}): BufferGeometry {
    let geometry: BufferGeometry = new IcosahedronGeometry(radius, options.detail ?? 0);
    geometry.deleteAttribute("uv");
    geometry.deleteAttribute("normal");
    lumpy(geometry, options.rough ?? 0.34, random);
    geometry.scale(0.85 + random() * 0.4, squash, 0.85 + random() * 0.4);
    geometry.rotateY(random() * Math.PI * 2);
    if (options.facets) geometry.computeVertexNormals();
    else {
        geometry = mergeVertices(geometry, radius * 0.02);
        geometry.computeVertexNormals();
        geometry = geometry.toNonIndexed();
    }
    geometry.translate(at[0], at[1], at[2]);
    const count = geometry.getAttribute("position").count;
    const position = geometry.getAttribute("position");
    const colors = new Float32Array(count * 3);
    const rgb = typeof shade === "number" ? [shade, shade, shade] : shade;
    for (let i = 0; i < count; i++) {
        // Darker underneath, where it beds into the earth.
        const lit = 0.82 + 0.18 * Math.min(Math.max((position.getY(i) - at[1]) / (radius * squash) + 0.6, 0), 1);
        colors[i * 3] = rgb[0] * lit;
        colors[i * 3 + 1] = rgb[1] * lit;
        colors[i * 3 + 2] = rgb[2] * lit;
    }
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    geometry.setAttribute("aFade", new BufferAttribute(new Float32Array(count).fill(1), 1));
    geometry.setAttribute("aBuild", new BufferAttribute(new Float32Array(count).fill(options.build ?? 0), 1));
    return holed(geometry, null, null);
}

function merged(parts: BufferGeometry[]): BufferGeometry {
    return mergeGeometries(parts.filter((part) => part.getAttribute("position").count > 0)) ?? new BufferGeometry();
}

type OutlinePoint = {x: number; z: number; nx: number; nz: number; /** 0 at the back (the roof's side), 1 at the front (the floor's, where the run goes out). */ front: number};

/**
 * The opening's outline in its plane, `count` points evenly spaced round it from the back: an ellipse one unit across
 * each way and `az` front to back, cut straight across the front at `chord` × az (2: not cut) for a flat floor.
 */
function outline(az: number, chord: number, count: number): OutlinePoint[] {
    const cut = Math.min(chord, 1);
    const dense: Array<[number, number]> = [];
    const steps = 240;
    // Round from the back (0, -az), through +x, to the front and on; the chord replaces the arc past it.
    for (let k = 0; k < steps; k++) {
        const a = -Math.PI / 2 + (k / steps) * Math.PI * 2;
        const x = Math.cos(a);
        const z = Math.sin(a) * az;
        dense.push(z > cut * az ? [x, cut * az] : [x, z]);
    }
    const lengths = [0];
    for (let k = 1; k <= steps; k++) {
        const p = dense[k % steps];
        const q = dense[k - 1];
        lengths.push(lengths[k - 1] + Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
    const total = lengths[steps];
    const at = (s: number): [number, number] => {
        const want = (((s % 1) + 1) % 1) * total;
        let k = 1;
        while (k < steps && lengths[k] < want) k++;
        const p = dense[k - 1];
        const q = dense[k % steps];
        const t = (want - lengths[k - 1]) / Math.max(lengths[k] - lengths[k - 1], 1e-9);
        return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    };
    const points: OutlinePoint[] = [];
    for (let k = 0; k < count; k++) {
        const [x, z] = at(k / count);
        const [ax, bz] = at((k - 0.6) / count);
        const [cx, dz] = at((k + 0.6) / count);
        // Outward: the tangent turned a quarter (the outline runs back → +x → front, so outward is (tz, -tx)).
        let nx = dz - bz;
        let nz = -(cx - ax);
        const l = Math.hypot(nx, nz) || 1;
        nx /= l;
        nz /= l;
        if (nx * x + nz * (z - (cut - 1) * az * 0.5) < 0) {
            nx = -nx;
            nz = -nz;
        }
        points.push({x, z, nx, nz, front: smoothstep(-0.2, 0.75, z / (cut * az))});
    }
    return points;
}

/** How a mouth is shaped (in half-widths: the instance's scale is half the entrance's width). */
export type MouthForm = {
    /** The opening's half-length front to back in the ground's plane. */
    az: number;
    /** Where its flat floor cuts it across the front (× az); 2 for none. */
    chord: number;
    /** How far back the tunnel runs for each unit down (the cotangent of its dip). */
    shear: number;
    /** The lip of turned earth round the back, how high. */
    lip: number;
    /** A mound the hole goes down through: its height, and its foot's radius. */
    mound: {height: number; radius: number} | null;
};

/** The tunnel dips about 40° below the ground it is dug into: a round tunnel's opening is that much longer than it is wide. */
const DIP = (40 * Math.PI) / 180;

/**
 * Each shape's form (`burrow-kinds.ts` SHAPE_ASPECT is how high each is over its width): a round tunnel, one a third
 * taller than wide, one a quarter lower, a low arch two thirds as high as wide on a flat floor, a shaft down a mound.
 */
export const MOUTH_FORMS: Record<BurrowShape, MouthForm> = {
    round: {az: 1 / Math.sin(DIP), chord: 2, shear: 1 / Math.tan(DIP), lip: 0.1, mound: null},
    tall: {az: 1.3 / Math.sin(DIP), chord: 2, shear: 1 / Math.tan(DIP), lip: 0.1, mound: null},
    wide: {az: 0.75 / Math.sin(DIP), chord: 2, shear: 1 / Math.tan(DIP), lip: 0.1, mound: null},
    // (Two wide by 1.33 high, the badger's D on its side: an ellipse's arch standing on a flat floor that cuts it a third of the way out.)
    arch: {az: 1.33 / (1.35 * Math.sin(DIP)), chord: 0.35, shear: 1 / Math.tan(DIP), lip: 0.12, mound: null},
    // (A prairie dog's dome crater: the shaft drops steeply through a low, wide heap, 25 cm high and 2.5 m across round
    // a 20 cm hole, the middles of the table's ranges.)
    mound: {az: 1.06, chord: 2, shear: 0.18, lip: 0.3, mound: {height: 2.5, radius: 12.5}}
};

/** The build stages of a mouth's parts (`kit.ts` growth: an instance's `stage` shows the parts up to it). */
export const MOUTH_STAGE = {bare: 0.3, crumbs: 0.6, roots: 1} as const;

/**
 * A burrow mouth at half-width 1 (instances scale it): the opening in the plane y = 0 (or on a mound's top), facing
 * +z (downhill: the floor's side, where the run goes out), the lip of turned earth round the back and sides with its
 * crumbs, a stone or two bedded in it and roots across the back of the opening, and the worn run out of the front.
 */
export function burrowMouth(shape: BurrowShape = "round", seed = 31): BufferGeometry {
    const form = MOUTH_FORMS[shape];
    const random = seeded(7300 + seed + shape.length * 101);
    const count = 24;
    const rim = outline(form.az, form.chord, count);
    const top = form.mound?.height ?? 0;
    const parts: BufferGeometry[] = [];

    // The opening: a fan in its plane, its vertices carrying the hole.
    const cap = new Soup();
    const middle = cap.vertex(0, top, 0, 0.92);
    const edge = rim.map((p) => cap.vertex(p.x, top, p.z, 0.92));
    for (let k = 0; k < count; k++) cap.tri(middle, edge[k], edge[(k + 1) % count]);
    parts.push(cap.geometry(true, [1, 1, form.az, form.chord], [0, top, 0, form.shear]));

    // The ground round it: the lip rising at the back and sides, the run flat out of the front, the edge crumbling away.
    const collar = new Soup();
    const reach = form.mound ? [0, 0.05, 0.16, 0.36, 0.62, 0.85, 1].map((t) => t * (form.mound!.radius - 1)) : [0, 0.12, 0.3, 0.56, 0.92, 1.55];
    const lipRise = form.mound ? [0, 0.3, 0.1, 0, 0, 0, 0] : [0, 0.7, 1, 0.5, 0.06, -0.1];
    const moundFall = [1, 1, 0.9, 0.62, 0.3, 0.08, -0.02];
    // (A mound is trodden pale on its shoulders and darker, fresher, round the hole and at its foot.)
    const shades = form.mound ? [0.5, 0.78, 0.92, 1.06, 1.1, 1.0, 0.9] : [0.5, 0.76, 0.97, 1.0, 0.98, 0.96];
    // (The last ring: the worn ground, thin crumbs out into the grass.)
    const fades = form.mound ? [1, 1, 1, 1, 1, 0.75, 0] : [1, 1, 1, 0.9, 0.5, 0];
    const rings = reach.length;
    const heightAt = (p: OutlinePoint, i: number, x: number, z: number): number => {
        const rough = 0.7 + 0.6 * fbm(x * 1.9 + seed, z * 1.9 - seed);
        if (form.mound) return top * moundFall[i] * (i > 1 ? 0.72 + 0.56 * fbm(x * 0.5 + 3, z * 0.5 - 7) : 1) + form.lip * lipRise[i] * rough;
        const back = (1 - p.front) ** 1.5;
        return form.lip * lipRise[i] * back * rough + [0, 0.012, 0.022, 0.016, 0.008, -0.04][i] * p.front - (i === rings - 1 ? 0.025 : 0);
    };
    const grid: number[][] = [];
    for (let i = 0; i < rings; i++) {
        const row: number[] = [];
        rim.forEach((p, k) => {
            // The run reaches further out of the front; every ring wanders a little, as dug earth does.
            const wide = form.mound ? 1 : 1 + 1.3 * p.front;
            const wander = i === 0 ? 1 : form.mound ? 0.72 + 0.56 * fbm(p.x * 1.3 + i * 0.4 + seed, p.z * 1.3 - i * 0.3) : 0.86 + 0.28 * fbm(p.x * 2.3 + i * 5.1 + seed, p.z * 2.3 - i * 3.7);
            const d = reach[i] * wide * wander;
            const x = p.x + p.nx * d;
            const z = p.z + p.nz * d;
            const grain = form.mound ? 0.84 + 0.32 * fbm(x * 0.9 + k * 0.1, z * 0.9 - k * 0.1) : 0.93 + 0.14 * fbm(x * 4.1 + k, z * 4.1 - k);
            // The run is trodden pale and smooth; the lip is fresh, darker earth.
            const shade = (shades[i] + (form.mound ? 0 : 0.1 * p.front * (i > 0 ? 1 : 0))) * grain;
            row.push(collar.vertex(x, heightAt(p, i, x, z), z, shade, fades[i]));
        });
        grid.push(row);
    }
    for (let i = 0; i + 1 < rings; i++) for (let k = 0; k < count; k++) collar.quad(grid[i][k], grid[i + 1][k], grid[i + 1][(k + 1) % count], grid[i][(k + 1) % count]);
    parts.push(collar.geometry());

    // Crumbs and clods of turned earth on the lip (more at the back), a few hanging over the edge of the hole.
    const back = rim.filter((p) => p.front < 0.45);
    const clods = form.mound ? 10 : 19;
    for (let n = 0; n < clods; n++) {
        const p = back[Math.floor(random() * back.length)];
        const big = n < 3;
        const radius = big ? 0.1 + random() * 0.06 : 0.04 + random() * 0.07;
        const d = form.mound ? random() * 1.6 : -0.07 + random() * (big ? 0.5 : 0.85);
        const x = p.x + p.nx * d + (random() - 0.5) * 0.2;
        const z = p.z + p.nz * d + (random() - 0.5) * 0.2;
        const ground = form.mound ? top * (1 - 0.06 * d) + form.lip * 0.2 : form.lip * (d < 0.36 ? Math.max(d, 0) / 0.36 : Math.max(1 - (d - 0.36) / 0.7, 0)) * (1 - p.front) ** 1.5;
        parts.push(lump(radius, [x, ground + radius * 0.12, z], 0.5 + random() * 0.2, 0.86 + random() * 0.26, random, {detail: big ? 1 : 0, facets: true, rough: 0.5, build: n % 2 ? MOUTH_STAGE.crumbs : 0}));
    }
    // (A mound: clods and crumbs all down its sides, where the earth was pushed out and packed.)
    if (form.mound) {
        for (let n = 0; n < 16; n++) {
            const a = random() * Math.PI * 2;
            const share = 0.12 + random() * 0.7;
            const d = share * form.mound.radius;
            const radius = 0.06 + random() * 0.12;
            // (The mound's fall at that share of its reach, between the rings.)
            const fall = share < 0.16 ? 1 - 0.6 * share : share < 0.36 ? 0.9 - 1.4 * (share - 0.16) : share < 0.62 ? 0.62 - 1.23 * (share - 0.36) : 0.3 - 0.95 * (share - 0.62);
            parts.push(lump(radius, [Math.cos(a) * d, top * Math.max(fall, 0) + radius * 0.1, Math.sin(a) * d * form.az], 0.55, 0.84 + random() * 0.3, random, {facets: true, rough: 0.5}));
        }
    }
    // A stone or two bedded in the lip: paler and cooler than the earth they came out of.
    for (let n = 0; n < 2; n++) {
        const p = back[Math.floor(random() * back.length)];
        const radius = 0.09 + random() * 0.07;
        const d = 0.15 + random() * 0.5;
        parts.push(lump(radius, [p.x + p.nx * d, (form.mound ? top * 0.96 : form.lip * 0.6 * (1 - p.front)) + radius * 0.2, p.z + p.nz * d], 0.66, [1.18, 1.2, 1.26], random, {facets: true, rough: 0.2, build: MOUTH_STAGE.crumbs}));
    }
    // Roots across the back of the opening, where the roof's earth has fallen from round them.
    if (!form.mound) for (let n = 0; n < 3; n++) parts.push(root(form, random, n));
    return merged(parts);
}

/** A root: a thin, bent stem out of the lip's earth and across the back of the opening, just over it. */
function root(form: MouthForm, random: () => number, n: number): BufferGeometry {
    const soup = new Soup();
    const side = n === 1 ? 0 : n === 0 ? -1 : 1;
    const x0 = side * (0.25 + random() * 0.3) + (random() - 0.5) * 0.2;
    const x1 = x0 + (random() - 0.5) * 0.7 + side * 0.25;
    const z0 = -form.az * (1.12 + random() * 0.12);
    const z1 = -form.az * (0.42 + random() * 0.25);
    const thick = 0.022 + random() * 0.02;
    const segments = 5;
    const sides = 4;
    const rings: number[][] = [];
    for (let s = 0; s <= segments; s++) {
        const t = s / segments;
        // Out of the lip, bowed up, then drooping toward the hole; a kink or two.
        const centre = new Vector3(x0 + (x1 - x0) * t + Math.sin(t * 5 + n) * 0.05, form.lip * 0.55 * (1 - t) ** 2 + 0.035 + Math.sin(t * Math.PI) * 0.06, z0 + (z1 - z0) * t);
        const radius = thick * (1 - 0.65 * t);
        const ring: number[] = [];
        for (let k = 0; k < sides; k++) {
            const a = (k / sides) * Math.PI * 2 + n;
            ring.push(soup.vertex(centre.x + Math.cos(a) * radius, centre.y + Math.sin(a) * radius, centre.z, [1.5 - 0.5 * t, 1.25 - 0.45 * t, 1.0 - 0.4 * t], 1, MOUTH_STAGE.roots));
        }
        rings.push(ring);
    }
    const out = new Vector3();
    for (let s = 0; s < segments; s++) {
        for (let k = 0; k < sides; k++) {
            const a = ((k + 0.5) / sides) * Math.PI * 2 + n;
            out.set(Math.cos(a), Math.sin(a), 0);
            soup.quad(rings[s][k], rings[s][(k + 1) % sides], rings[s + 1][(k + 1) % sides], rings[s + 1][k], out);
        }
    }
    return soup.geometry();
}

/** A mouth from afar: the dark opening and the bare earth round it, flat, a few dozen triangles. */
export function burrowMouthFar(shape: BurrowShape = "round"): BufferGeometry {
    const form = MOUTH_FORMS[shape];
    const count = 10;
    const rim = outline(form.az, form.chord, count);
    const top = form.mound?.height ?? 0;
    const soup = new Soup();
    const middle = soup.vertex(0, top + 0.01, form.shear ? -form.az * 0.25 : 0, 0.03);
    const inner = rim.map((p) => soup.vertex(p.x, top + 0.01, p.z, 0.2));
    for (let k = 0; k < count; k++) soup.tri(middle, inner[k], inner[(k + 1) % count]);
    const reach = form.mound ? form.mound.radius - 1 : 0.8;
    const mid = rim.map((p) => soup.vertex(p.x + p.nx * reach * 0.45 * (1 + p.front), top * 0.6 + 0.03, p.z + p.nz * reach * 0.45 * (1 + p.front), 0.92));
    const outer = rim.map((p) => soup.vertex(p.x + p.nx * reach * (1 + p.front), -0.02, p.z + p.nz * reach * (1 + p.front), 0.98, form.mound ? 1 : 0.35));
    for (let k = 0; k < count; k++) {
        soup.quad(inner[k], mid[k], mid[(k + 1) % count], inner[(k + 1) % count]);
        soup.quad(mid[k], outer[k], outer[(k + 1) % count], mid[(k + 1) % count]);
    }
    return soup.geometry();
}

/**
 * A heap of spoil at radius 1 (instances scale it, `tall` its height): loose earth thrown out and settled, low and
 * lumpy, its edge crumbling into the ground, clods and a pebble lying on it.
 */
export function spoilHeap(seed = 41): BufferGeometry {
    const random = seeded(7500 + seed);
    const soup = new Soup();
    const segments = 10;
    // (Longer one way than the other, so heaps turned every way never read as rounds.)
    const long = 1.4;
    const radii = [0.3, 0.56, 0.8, 0.96, 1.1];
    const fades = [1, 1, 0.92, 0.55, 0];
    const height = (r: number, x: number, z: number) => 0.15 * (1 - Math.min(r, 1) ** 2) ** 1.2 * (0.5 + 1.0 * fbm(x * 2.9 + seed, z * 2.9 - seed));
    const middle = soup.vertex(0, height(0, 0, 0), 0, 1.02);
    const rings = radii.map((r, i) =>
        Array.from({length: segments}, (_, k) => {
            const a = (k / segments) * Math.PI * 2 + i * 0.31;
            // Lobes: the outline wanders in and out by a third.
            const wander = 0.68 + 0.64 * fbm(Math.cos(a) * 1.1 + 3 + seed, Math.sin(a) * 1.1 - 5);
            const x = Math.cos(a) * r * wander * long;
            const z = Math.sin(a) * r * wander;
            const y = i === radii.length - 1 ? -0.03 : height(r * wander, x / long, z);
            return soup.vertex(x, y, z, (1.03 - 0.1 * r) * (0.9 + 0.2 * fbm(x * 5 + 9, z * 5 - 4)), fades[i]);
        })
    );
    for (let k = 0; k < segments; k++) soup.tri(middle, rings[0][k], rings[0][(k + 1) % segments]);
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < segments; k++) soup.quad(rings[i][k], rings[i + 1][k], rings[i + 1][(k + 1) % segments], rings[i][(k + 1) % segments]);
    const parts = [soup.geometry()];
    for (let n = 0; n < 7; n++) {
        const a = random() * Math.PI * 2;
        const r = 0.1 + random() * 0.6;
        const x = Math.cos(a) * r * long;
        const z = Math.sin(a) * r;
        const radius = n < 2 ? 0.045 + random() * 0.03 : 0.02 + random() * 0.028;
        parts.push(lump(radius, [x, height(r, x / long, z) + radius * 0.12, z], 0.5 + random() * 0.2, 0.86 + random() * 0.26, random, {facets: true, rough: 0.5}));
    }
    parts.push(lump(0.04, [0.3, height(0.4, 0.3 / long, -0.25) + 0.01, -0.25], 0.62, [1.2, 1.2, 1.26], random, {facets: true, rough: 0.2}));
    return merged(parts);
}

/** A heap from afar: a flat patch of bare earth. */
export function spoilHeapFar(): BufferGeometry {
    const soup = new Soup();
    const middle = soup.vertex(0, 0.05, 0, 1);
    const rim = Array.from({length: 7}, (_, k) => soup.vertex(Math.cos((k / 7) * Math.PI * 2) * 0.95, -0.01, Math.sin((k / 7) * Math.PI * 2) * 0.95, 0.96, 0.4));
    for (let k = 0; k < 7; k++) soup.tri(middle, rim[k], rim[(k + 1) % 7]);
    return soup.geometry();
}

/** A rock den's own stone, where no rock of the scene's is its frame (the scene's boulders are a warm grey). */
const STONE: [number, number, number] = [0.215, 0.2, 0.182];
const stone = (shade: number): Shade => [STONE[0] * shade, STONE[1] * shade, STONE[2] * shade];

/** A crevice's opening, in half-widths: an arch 1.45 high standing on the ground, and how the way in drops as it goes back. */
const DEN = {b: 1.5, chord: 0.4, drop: -0.16} as const;

/**
 * A rock den at half-width 1 (instances scale it), at the foot of a rock, facing +z: fallen blocks leaning together
 * with a gap between them, the gap an opening seen into (the wall kind of `HOLE`: its plane stands upright, the way
 * in runs back and a little down), a block behind closing it, and stones fallen before it. Stands on y = 0.
 */
export function rockDen(seed = 37): BufferGeometry {
    const random = seeded(7400 + seed);
    const parts: BufferGeometry[] = [];
    const count = 16;
    const yc = DEN.chord * DEN.b;
    // The gap: the opening's outline in its plane (x across, the floor at y = 0), a little behind the blocks' faces.
    const rim = outline(DEN.b, DEN.chord, count);
    const cap = new Soup();
    const depth = -0.12;
    const middle = cap.vertex(0, yc, depth, stone(0.85));
    const edge = rim.map((p) => cap.vertex(p.x * 1.02, yc - p.z, depth, stone(0.85)));
    for (let k = 0; k < count; k++) cap.tri(middle, edge[k], edge[(k + 1) % count], FRONT);
    parts.push(cap.geometry(true, [2, 1, DEN.b, DEN.chord], [0, yc, depth, DEN.drop]));
    // The blocks: one each side leaning in, a slab across the top, one behind; each overlaps the gap's edge.
    const blocks: Array<[x: number, y: number, z: number, sx: number, sy: number, sz: number, tilt: number]> = [
        [-1.66, 1.0, 0.02, 0.98, 1.75, 1.05, 0.2],
        [1.62, 0.9, -0.04, 0.95, 1.55, 1.0, -0.26],
        [0.12, 2.72, -0.1, 2.1, 0.7, 1.2, 0.07],
        [0.05, 1.25, -1.35, 2.0, 1.9, 0.95, 0]
    ];
    for (const [x, y, z, sx, sy, sz, tilt] of blocks) {
        // (Faceted, as the scene's own boulders are.)
        const block = lump(1, [0, 0, 0], 1, stone(0.9 + random() * 0.22), random, {detail: 1, facets: true, rough: 0.34});
        block.scale(sx, sy, sz);
        block.rotateZ(tilt);
        block.translate(x, y, z);
        parts.push(block);
    }
    // Stones fallen before it, and grit.
    for (let n = 0; n < 7; n++) {
        const radius = n < 3 ? 0.2 + random() * 0.16 : 0.07 + random() * 0.1;
        const x = (random() - 0.5) * 3.4;
        parts.push(lump(radius, [x, radius * 0.05, 0.75 + random() * 1.7 - Math.abs(x) * 0.15], 0.62, stone(0.85 + random() * 0.3), random, {facets: true, rough: 0.34}));
    }
    return merged(parts);
}

const FRONT = new Vector3(0, 0, 1);

/** A fissure's opening, in half-widths: three times as long as it is wide, running back at a slant. */
const FISSURE = {az: 3, shear: 0.5} as const;

/**
 * A fissure at half-width 1 (instances scale it): a crack in a rock's own face, lying in the plane y = 0 (the
 * instance's up is the rock's normal there, whichever way that points), seen into as a burrow's mouth is, with a few
 * chips of the rock along its edges. Nothing of it stands off the rock but the chips.
 */
export function rockFissure(seed = 43): BufferGeometry {
    const random = seeded(7600 + seed);
    const parts: BufferGeometry[] = [];
    const count = 14;
    const rim = outline(FISSURE.az, 2, count);
    // (Pinched at its ends, not straight, and ragged: a crack, not a slot.)
    const bent = rim.map((p, k) => {
        const along = p.z / FISSURE.az;
        const ragged = 0.55 + 0.9 * fbm(k * 0.83 + seed, along * 3.1 - seed);
        return {x: p.x * (1 - 0.72 * Math.abs(along) ** 1.6) * ragged + 0.2 * Math.sin(along * 2.6) + 0.12 * Math.sin(along * 7.3 + 1), z: p.z * (0.94 + 0.12 * random())};
    });
    const cap = new Soup();
    const middle = cap.vertex(0, 0.006, 0, stone(0.5));
    const edge = bent.map((p) => cap.vertex(p.x, 0.006, p.z, stone(0.5)));
    for (let k = 0; k < count; k++) cap.tri(middle, edge[k], edge[(k + 1) % count]);
    parts.push(cap.geometry(true, [1, 1, FISSURE.az, 2], [0, 0.006, 0, FISSURE.shear]));
    for (let n = 0; n < 6; n++) {
        const p = bent[Math.floor(random() * count)];
        const radius = 0.1 + random() * 0.14;
        parts.push(lump(radius, [p.x * 1.25 + (random() - 0.5) * 0.2, radius * 0.1, p.z * 1.05], 0.5, stone(0.88 + random() * 0.2), random, {facets: true, rough: 0.4}));
    }
    return merged(parts);
}

// MARK: - Where they go

/** Bare earth's colour where a burrow is dug, from what the ground is there (a share of each). */
const SOIL: Record<string, string> = {
    grass: "#9a7f61",
    soil: "#927558",
    tilled: "#876a4d",
    forest_floor: "#7c6248",
    sand: "#c9ae84",
    wet_sand: "#a38d68",
    mud: "#74634f",
    rock: "#93836f",
    snow: "#8a7257",
    seabed: "#a38d68",
    lakebed: "#74634f"
};
const SOIL_COLOURS = Object.fromEntries(Object.entries(SOIL).map(([kind, hex]) => [kind, new Color(hex)]));

const GROUND_TONES = Object.fromEntries(Object.entries(ZONE_PALETTES).map(([zone, palette]) => [zone, [new Color(palette.ground[0]), new Color(palette.ground[1])]])) as Record<string, [Color, Color]>;

/**
 * The dug earth's colour at a place: the soil under what the ground is there (loam under grass, dark mould under a
 * wood's floor); where the ground is sand it is that same sand, a little darker for being freshly turned (the
 * ground's own tone there, as `terrain.ts` blends its zones').
 */
export function soilColour(x: number, z: number): Color {
    const weights = surfaceAt(x, z).weights as Record<string, number>;
    const out = new Color(0, 0, 0);
    let sum = 0;
    for (const [kind, weight] of Object.entries(weights)) {
        const colour = SOIL_COLOURS[kind];
        if (!colour || !(weight > 0)) continue;
        out.r += colour.r * weight;
        out.g += colour.g * weight;
        out.b += colour.b * weight;
        sum += weight;
    }
    if (sum > 0) out.multiplyScalar(1 / sum);
    else out.copy(SOIL_COLOURS.soil);
    const sandy = Math.min((weights.sand ?? 0) + (weights.wet_sand ?? 0), 1);
    if (sandy > 0.05) {
        const tone = new Color(0, 0, 0);
        const mix = new Color();
        const blend = fbm(x * 0.07 + 11, z * 0.07 - 3);
        let total = 0;
        for (const [zone, weight] of Object.entries(sampleGround(x, z).weights)) {
            const pair = GROUND_TONES[zone];
            if (!pair || weight < 0.004) continue;
            mix.copy(pair[0]).lerp(pair[1], blend);
            tone.r += mix.r * weight;
            tone.g += mix.g * weight;
            tone.b += mix.b * weight;
            total += weight;
        }
        if (total > 0) out.lerp(tone.multiplyScalar(0.84 / total), sandy);
    }
    return out;
}

/**
 * A seat on the drawn ground for something `radius` across: the plane that lies closest to the ground under it (the
 * ground is drawn as flat triangles, `grounding/drawn-ground.ts`: one plane inside a triangle, a fold where two
 * meet), lifted until it clears the ground everywhere under it, so nothing set on it is cut by the ground and
 * nothing stands off it by more than the fold.
 */
export function seatOnGround(x: number, z: number, radius: number, clear = 0.004): {y: number; up: Vector3} {
    const samples: Array<[number, number, number]> = [[0, 0, drawnGroundHeight(x, z, 1)]];
    for (const [share, n] of [[0.55, 6], [1, 10]] as const) {
        for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2 + share;
            const dx = Math.cos(a) * radius * share;
            const dz = Math.sin(a) * radius * share;
            samples.push([dx, dz, drawnGroundHeight(x + dx, z + dz, 1)]);
        }
    }
    let mean = 0;
    let sxx = 0;
    let szz = 0;
    let sxh = 0;
    let szh = 0;
    for (const [dx, dz, h] of samples) mean += h / samples.length;
    for (const [dx, dz, h] of samples) {
        sxx += dx * dx;
        szz += dz * dz;
        sxh += dx * (h - mean);
        szh += dz * (h - mean);
    }
    const bx = sxx > 1e-9 ? sxh / sxx : 0;
    const bz = szz > 1e-9 ? szh / szz : 0;
    let lift = 0;
    for (const [dx, dz, h] of samples) lift = Math.max(lift, h - (mean + bx * dx + bz * dz));
    return {y: mean + lift + clear, up: new Vector3(-bx, 1, -bz).normalize()};
}

/** A place a burrow mouth is drawn, whoever asks for it (a roost's way in, a warren's hole, a digger's hole by its home). */
export type MouthSite = {key: string; x: number; z: number; /** The way downhill there (the ground's normal), or zeros on the level. */ nx: number; nz: number; spec: BurrowSpec; /** (A warren's side holes, a nest burrow.) No spoil of its own. */ bare?: boolean};

export type BurrowInstances = {
    mouths: Record<BurrowShape, PropInstance[]>;
    spoil: PropInstance[];
    /** Where grass does not grow: each mouth and its fan (x, y, z, the radius bare, the radius where it is whole again). */
    clearings: Array<{x: number; y: number; z: number; inner: number; outer: number}>;
};

/** How many heaps of spoil, how far the fan runs (in half-widths) and how big each is, by how much the kind throws out. */
const SPOIL = [
    {heaps: 0, run: 0, size: 0},
    {heaps: 4, run: 2.4, size: 1.0},
    {heaps: 8, run: 3.8, size: 1.25},
    {heaps: 13, run: 5.4, size: 1.6}
] as const;

/**
 * A mouth's instances at a site: the mouth seated on the drawn ground and turned downhill, its heaps of spoil each
 * on the ground where they lie, and the bare ground round them. Deterministic from the site's key.
 */
export function mouthAt(site: MouthSite, out: BurrowInstances): {x: number; y: number; z: number; facing: number} {
    const {spec} = site;
    const half = spec.width / 2;
    const form = MOUTH_FORMS[spec.shape];
    const random = seeded(hashString(site.key));
    const flat = Math.hypot(site.nx, site.nz);
    // Facing downhill (the ground's normal leans that way); on level ground, a turn from its key.
    const facing = flat > 0.05 ? Math.atan2(site.nx, site.nz) : (hashString(site.key) % 628) / 100;
    const sin = Math.sin(facing);
    const cos = Math.cos(facing);
    const reach = form.mound ? form.mound.radius : form.az + 1.2;
    const seat = seatOnGround(site.x, site.z, half * (form.mound ? 2 : form.az + 0.2), form.mound ? -half * 0.4 : 0.003 + half * 0.02);
    const soil = soilColour(site.x, site.z);
    // A kind's own cross-section against the shape's: a mouth is as wide as its kind's, and its height follows the shape.
    const woods = (surfaceAt(site.x, site.z).weights.forest_floor ?? 0) > 0.35;
    const sandy = soil.r > 0.5;
    out.mouths[spec.shape].push({x: site.x, y: seat.y, z: site.z, turn: facing, scale: half, up: seat.up, tint: soil.clone().multiplyScalar(0.96 + random() * 0.08), stage: sandy ? MOUTH_STAGE.bare : woods ? MOUTH_STAGE.roots : MOUTH_STAGE.crumbs});
    out.clearings.push({x: site.x, y: seat.y, z: site.z, inner: half * (reach + 0.3), outer: half * (reach + 0.3) + 0.1 + half * 0.8});

    const amount = SPOIL[site.bare ? Math.min(spec.spoil, 1) : spec.spoil];
    if (amount.heaps && !form.mound) {
        // The fan: heaps out of the front, wider as it goes, the biggest in the middle; each on its own ground.
        const start = form.az + 1.0;
        for (let n = 0; n < amount.heaps; n++) {
            const along = start + amount.run * ((n + 0.5 + (random() - 0.5) * 0.7) / amount.heaps);
            const spread = (random() - 0.5) * 2 * (0.45 + 0.42 * (along - start));
            const size = half * amount.size * (0.75 + random() * 0.6) * (1 - 0.3 * Math.abs(spread) / (0.9 + 0.42 * amount.run));
            const lx = spread * half;
            const lz = along * half;
            const x = site.x + lx * cos + lz * sin;
            const z = site.z - lx * sin + lz * cos;
            const ground = drawnGround(x, z, 1);
            // Older, drier earth further out: paler.
            const dry = 1 + 0.16 * ((along - start) / Math.max(amount.run, 1)) + (random() - 0.5) * 0.1;
            out.spoil.push({x, y: ground.height + 0.004, z, turn: random() * Math.PI * 2, scale: size, tall: size * (0.6 + random() * 0.7) * (spec.spoil === 3 ? 1.3 : 1), up: new Vector3(ground.nx, ground.ny, ground.nz), tint: soil.clone().multiplyScalar(dry)});
        }
        const mid = (start + amount.run * 0.5) * half;
        out.clearings.push({x: site.x + mid * sin, y: seat.y, z: site.z + mid * cos, inner: half * amount.run * 0.55, outer: half * amount.run * 0.55 + 0.12 + half});
    }
    return {x: site.x, y: seat.y, z: site.z, facing};
}

const SHAPES = ["round", "tall", "wide", "arch", "mound"] as const;
const emptyInstances = (): BurrowInstances => ({mouths: {round: [], tall: [], wide: [], arch: [], mound: []}, spoil: [], clearings: []});

/** The entrances to draw, one per roost point (the biggest animal sizing it), each as its instances. */
export function entranceInstances(entrances: DenEntrance[], sites: MouthSite[] = []): BurrowInstances & {rocks: PropInstance[]; fissures: PropInstance[]; marks: Record<string, {x: number; y: number; z: number; facing: number}>} {
    const byPoint = new Map<string, DenEntrance>();
    for (const entrance of entrances) {
        if (!entranceOf(entrance.point, entrance.kind, entrance.slug, entrance.length)) continue;
        const key = entranceKey(entrance);
        const before = byPoint.get(key);
        if (!before || entrance.length > before.length || (entrance.length === before.length && entrance.slug < before.slug)) byPoint.set(key, entrance);
    }
    const out = emptyInstances();
    const rocks: PropInstance[] = [];
    const fissures: PropInstance[] = [];
    const marks: Record<string, {x: number; y: number; z: number; facing: number}> = {};
    const drawn: Array<{x: number; z: number}> = [];
    for (const entrance of Array.from(byPoint.values()).sort((a, b) => entranceKey(a).localeCompare(entranceKey(b)))) {
        const way = entranceOf(entrance.point, entrance.kind, entrance.slug, entrance.length)!;
        const key = entranceKey(entrance);
        let mark: {x: number; y: number; z: number; facing: number};
        if (way.style === "rock") {
            // Facing out of the rock's face (the normal leans that way); a turn from its id where it has none.
            const flat = Math.hypot(entrance.nx, entrance.nz);
            const facing = flat > 0.05 ? Math.atan2(entrance.nx, entrance.nz) : (hashString(key) % 628) / 100;
            mark = {x: entrance.x, y: entrance.y, z: entrance.z, facing};
            if (onRockFace(entrance.point)) {
                // In the rock itself: a crack lying in its face there. Only for what a crack in one of the scene's rocks
                // takes: a bigger animal lies on the rock, not in it.
                if (way.gap / 2 > FISSURE_MOST) continue;
                // And only in a rock that is drawn there (`map/rocks.ts`): a point on a stone too small to be drawn as a
                // rock has nothing for a crack to be in.
                if (!inRock(entrance.x, entrance.z, 0.1)) continue;
                const up = new Vector3(entrance.nx, entrance.ny, entrance.nz);
                if (up.lengthSq() < 0.25) up.set(0, 1, 0);
                up.normalize();
                fissures.push({x: entrance.x + up.x * 0.004, y: entrance.y + up.y * 0.004, z: entrance.z + up.z * 0.004, turn: (hashString(key) % 628) / 100, scale: way.gap / 2, up});
            } else {
                // At its foot: upright on the drawn ground, sunk a little so its blocks bed into it, its back to the rock
                // it is the foot of (found by feeling round for it) and drawn up against it.
                const half = way.gap / 2;
                const rock = rockBeside(entrance.x, entrance.z, Math.max(half * 4, 0.5));
                // With none of the scene's rocks beside it, it is its own pile of fallen blocks: only for what such a
                // pile hides. A big animal's den needs a rock to be at the foot of.
                if (!rock && way.gap > FREE_DEN_MOST) continue;
                const out = rock ? Math.atan2(-rock.x, -rock.z) : facing;
                const x = entrance.x + (rock ? rock.x * rock.gap : 0);
                const z = entrance.z + (rock ? rock.z * rock.gap : 0);
                rocks.push({x, y: drawnGroundHeight(x, z, 1) - half * 0.12, z, turn: out, scale: half, up: new Vector3(0, 1, 0)});
                mark = {x, y: entrance.y, z, facing: out};
            }
        } else {
            mark = mouthAt({key, x: entrance.x, z: entrance.z, nx: entrance.nx, nz: entrance.nz, spec: way.spec}, out);
            drawn.push({x: entrance.x, z: entrance.z});
            // Its other ways in (a warren's, a sett's): a few steps off, each on its own ground, less spoil at them.
            const random = seeded(hashString(`${key}#more`));
            for (let n = 1; n < way.spec.entrances; n++) {
                const a = random() * Math.PI * 2;
                const d = Math.max(way.spec.width * 7, 0.9, (way.spec.mound?.radius ?? 0) * 3) * (0.8 + random() * 0.9);
                const x = entrance.x + Math.cos(a) * d;
                const z = entrance.z + Math.sin(a) * d;
                const ground = drawnGround(x, z, 1);
                const surface = surfaceAt(x, z);
                // Only on dry ground an animal could dig: not in water, on rock or up a cliff.
                if (surface.waterDepth > 0 || ground.ny < 0.8 || (surface.weights.rock ?? 0) > 0.5) continue;
                mouthAt({key: `${key}#${n}`, x, z, nx: ground.nx, nz: ground.nz, spec: way.spec, bare: true}, out);
                drawn.push({x, z});
            }
        }
        const name = `den:${entrance.slug}`;
        if (!marks[name]) marks[name] = mark;
    }
    // The other holes (a digger's by its home, a warren's): none where a way in is already drawn within a few steps.
    for (const site of [...sites].sort((a, b) => a.key.localeCompare(b.key))) {
        const near = Math.max(site.spec.width * 6, 1.2);
        if (drawn.some((d) => Math.hypot(d.x - site.x, d.z - site.z) < near)) continue;
        mouthAt(site, out);
        drawn.push({x: site.x, z: site.z});
    }
    return {...out, rocks, fissures, marks};
}

/** A roost on a rock's own face or ledge (its crevice is a crack in that rock), not at a rock's foot. */
function onRockFace(point: string): boolean {
    const id = roostPointId(point);
    return id.startsWith("rock_face:") || id.startsWith("ledge:") || id.startsWith("cliff_ledge:");
}

/** The widest gap (m) of a rock den that stands by itself, no rock of the scene's beside it: an animal up to a metre or so. */
const FREE_DEN_MOST = 0.36;

/** The widest a crack in one of the scene's rocks is drawn (m, its half-width): their faces are a few hand-widths across. */
const FISSURE_MOST = 0.1;

/**
 * The drawn rock beside a point, felt for round it out to `reach` (`map/rocks.ts` inRock): the way to it (a unit
 * vector on the ground) and how far off its side is, less a step to stand in (m); null with no rock that near.
 */
function rockBeside(x: number, z: number, reach: number): {x: number; z: number; gap: number} | null {
    let sx = 0;
    let sz = 0;
    for (const share of [0.35, 0.7, 1]) {
        for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2;
            if (!inRock(x + Math.cos(a) * reach * share, z + Math.sin(a) * reach * share, 0)) continue;
            sx += Math.cos(a) / share;
            sz += Math.sin(a) / share;
        }
    }
    const l = Math.hypot(sx, sz);
    if (l < 1e-6) return null;
    const dx = sx / l;
    const dz = sz / l;
    // How far to the rock's side that way.
    let gap = 0;
    while (gap < reach && !inRock(x + dx * (gap + 0.05), z + dz * (gap + 0.05), 0)) gap += 0.05;
    return {x: dx, z: dz, gap: Math.max(gap - reach * 0.25, 0)};
}

/** The entrances' batches: a draw call a shape near and far, the spoil's, the rock dens'. */
export function buildEntrances(entrances: DenEntrance[], material: import("three").Material, sites: MouthSite[] = [], rock: import("three").Material = material): {batches: LodBatch[]; marks: Record<string, {x: number; y: number; z: number; facing: number}>; clearings: BurrowInstances["clearings"]} {
    const built = entranceInstances(entrances, sites);
    const batches: LodBatch[] = [];
    for (const shape of SHAPES) {
        const items = built.mouths[shape];
        // (At most 24 of a shape in full near the camera on the high tier, 5 on the low; the rest of those in reach as flat patches.)
        if (items.length) batches.push(new LodBatch(shape === "round" ? "den-burrows" : `den-burrows-${shape}`, items, burrowMouth(shape), burrowMouthFar(shape), material, {cap: 24, reach: MOUTH_REACH.near, farReach: MOUTH_REACH.far}));
    }
    // (At most 110 heaps in full on the high tier, 24 on the low.)
    if (built.spoil.length) batches.push(new LodBatch("den-spoil", built.spoil, spoilHeap(), spoilHeapFar(), material, {cap: 110, reach: MOUTH_REACH.near, farReach: MOUTH_REACH.far}));
    if (built.rocks.length) batches.push(new LodBatch("den-rocks", built.rocks, rockDen(), null, rock, {cap: 24, reach: 0.9, shadow: true}));
    if (built.fissures.length) batches.push(new LodBatch("den-fissures", built.fissures, rockFissure(), null, rock, {cap: 30, reach: MOUTH_REACH.near}));
    return {batches, marks: built.marks, clearings: built.clearings};
}

/**
 * How far a mouth is drawn, as shares of the tier's near and far radii (`kit.ts` PROPS_TIERS): in full within 22 m
 * on the high tier (14 m medium, 7 m low), as a flat patch out to 84 m (56 m, 32 m), then not at all: a hand-wide
 * hole is under three pixels by then.
 */
export const MOUTH_REACH = {near: 0.4, far: 0.35} as const;
