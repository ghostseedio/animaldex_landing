/**
 * Where grass does not grow (BURROWS, docs/ark/props.md "Burrows and dens"): the trampled, bare ground at a burrow's
 * mouth and under its spoil, as up to `GRASS_CLEAR_MAX` rounds near the camera. Uniform-shaped, like `grass-press.ts`,
 * so the grass and the fallen leaves' materials bind them directly:
 *
 *   ARK_GRASS_CLEAR.value        Float32Array of vec4 (x, z, the radius that is bare, the radius where it is whole again)
 *   ARK_GRASS_CLEAR_COUNT.value  how many are in use
 *
 * A tuft (or a leaf) rooted inside a round's bare radius is not drawn; between the two radii it is drawn smaller, so
 * the grass shortens toward the worn ground and parts round the hole, never growing through it. Written by the props
 * lane when its entrances or the camera's place change (`props/index.ts`), not every frame. Visual only.
 *
 * `withGrassClear` is the shader hook, put on the tufts' and the leaves' materials in `vegetation.ts` with one call,
 * after `withGrassPress`. With no rounds in use it costs one comparison a vertex.
 */

import type {Material} from "three";

export const GRASS_CLEAR_MAX = 14;
export const ARK_GRASS_CLEAR = {value: new Float32Array(GRASS_CLEAR_MAX * 4)};
export const ARK_GRASS_CLEAR_COUNT = {value: 0};

/** The rounds in use, the nearest the camera first (the caller sorts them); extra ones are dropped. */
export function setGrassClearings(rounds: Array<{x: number; z: number; inner: number; outer: number}>, most = GRASS_CLEAR_MAX) {
    const out = ARK_GRASS_CLEAR.value;
    const count = Math.min(rounds.length, most, GRASS_CLEAR_MAX);
    for (let i = 0; i < count; i++) {
        out[i * 4] = rounds[i].x;
        out[i * 4 + 1] = rounds[i].z;
        out[i * 4 + 2] = rounds[i].inner;
        out[i * 4 + 3] = Math.max(rounds[i].outer, rounds[i].inner + 0.01);
    }
    ARK_GRASS_CLEAR_COUNT.value = count;
}

// MARK: - Every round (the close-up ground reads them as it builds)

export type BareRound = {x: number; z: number; /** Nothing grows within this (m). */ inner: number; /** Whole again from here out (m). */ outer: number};

let rounds: BareRound[] = [];
let version = 0;

/**
 * Every round of bare ground in the Ark, near or far (the props lane sets them with its entrances): the layers that
 * grow the ground close up (`bug-ground.ts` blades and moss, `near-detail.ts` leaves, twigs and ferns) leave them
 * bare as they build their cells. The same for every viewer, as the burrows are.
 */
export function setBareGround(next: BareRound[]) {
    if (!next.length && !rounds.length) return;
    rounds = next;
    version++;
}

/** Bumped whenever the rounds change (a layer that has built with the old ones builds again). */
export function bareGroundVersion(): number {
    return version;
}

/** The rounds that reach into a square of ground. */
export function bareRoundsIn(x0: number, z0: number, x1: number, z1: number): BareRound[] {
    if (!rounds.length) return rounds;
    return rounds.filter((round) => round.x + round.outer > x0 && round.x - round.outer < x1 && round.z + round.outer > z0 && round.z - round.outer < z1);
}

/** How much of what grows at a point is kept among these rounds: 0 on bare ground, 1 clear of them all. */
export function bareKeep(x: number, z: number, among: BareRound[]): number {
    let keep = 1;
    for (const round of among) {
        const d = Math.hypot(x - round.x, z - round.z);
        if (d >= round.outer) continue;
        if (d <= round.inner) return 0;
        const t = (d - round.inner) / (round.outer - round.inner);
        keep = Math.min(keep, t * t * (3 - 2 * t));
    }
    return keep;
}

/**
 * Shrinks a material's instances toward their own roots inside the rounds (gone at the bare radius, whole at the
 * outer one). It assumes instances whose origin is their root on the ground, as `buildVegetation` sets the tufts and
 * the leaves. Adds to the material's own shader, before the vertex is projected; its program gets its own cache key.
 */
export function withGrassClear<M extends Material>(material: M): M {
    const base = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${key()}-clear`;
    material.onBeforeCompile = (shader, renderer) => {
        base(shader, renderer);
        shader.uniforms.arkGrassClear = ARK_GRASS_CLEAR;
        shader.uniforms.arkGrassClearCount = ARK_GRASS_CLEAR_COUNT;
        shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
uniform vec4 arkGrassClear[${GRASS_CLEAR_MAX}];
uniform float arkGrassClearCount;`).replace("#include <project_vertex>", `#ifdef USE_INSTANCING
if (arkGrassClearCount > 0.5) {
    vec2 clearRoot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
    float clearKeep = 1.0;
    for (int i = 0; i < ${GRASS_CLEAR_MAX}; i++) {
        if (float(i) >= arkGrassClearCount) break;
        vec4 round = arkGrassClear[i];
        clearKeep = min(clearKeep, smoothstep(round.z, round.w, distance(clearRoot, round.xy)));
    }
    transformed *= clearKeep;
}
#endif
#include <project_vertex>`);
    };
    return material;
}
