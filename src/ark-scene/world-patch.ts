/**
 * REPLAY-FAST (the order replay page's first frame, lane REPLAY-FAST 2026-12-18): the wild island built only in a patch,
 * a square round the replay's animals, and nothing outside it. Only `public/ark/replay.html` asks for one (its
 * `mountArchipelago` option `patch`, handed on by `prepareArk` to the page and the scenery worker); everywhere else it is
 * never set, and every module answers exactly as before.
 *
 * Set, the wild ground's sampler (`islands/wild/ground.ts` sampleWildGround) answers outside the square as the open sea
 * far out (one real sample of the deep water off the island's corner): every builder that asks the ground where to put
 * a tree, a rock, a tuft or a snowdrift finds nothing to put there, so the island's scenery, its forest fill, its grass,
 * its floor and its attach points are built for the square alone (a tenth of the v3 island or less), in the worker and on
 * the page. Inside the square every answer is the real one, so what stands there stands where the live Ark has it; what
 * the live Ark chooses over the whole island (the big animals' ranges and the whales' cells, the micro corners' and the
 * props' seeded streams, the grass's place in the tier's count, the jungle's art) is made from the real ground with the
 * patch lifted (`unpatched`), and the square is grown out to whole scenery chunks (src/lib/ark-world-patch.test.ts: inside
 * it the scenery is the whole island's, item for item). The ground itself is drawn everywhere, in full inside the square
 * and from a coarser grid of real samples outside it (`islands/wild/render/ground.ts`): bare land past it, never a cliff.
 *
 * Imports nothing, so the ground's lowest modules can ask it without a cycle.
 */

/** The square (world metres): x0 ≤ x ≤ x1, z0 ≤ z ≤ z1. */
export type ArkPatch = {x0: number; z0: number; x1: number; z1: number};

// (On the global object, as `no-hamlet.ts`'s switch: a script's loader may hold two copies of the scene's modules, and
// both must see one patch.)
const STATE_KEY = "__arkWorldPatch";
type PatchState = {patch: ArkPatch | null; lifted: ArkPatch | null; view: ArkPatch | null};
const state: PatchState = (((globalThis as Record<string, unknown>)[STATE_KEY] as PatchState | undefined) ??= {patch: null, lifted: null, view: null});

/** The patch in force, or null (the whole island: the default, and every page but the replay's). */
export function arkPatch(): ArkPatch | null {
    return state.patch;
}

/** The patch set for this page, lifted for a moment or not (`unpatched`): what is built lazily for it builds so. */
export function arkPatchSet(): ArkPatch | null {
    return state.patch ?? state.lifted;
}

/** A finite, non-empty square, or null. */
export function validArkPatch(value: unknown): ArkPatch | null {
    const p = value as Partial<ArkPatch> | null | undefined;
    if (!p || typeof p !== "object") return null;
    const {x0, z0, x1, z1} = p;
    if (![x0, z0, x1, z1].every((v) => typeof v === "number" && Number.isFinite(v))) return null;
    if ((x1 as number) - (x0 as number) < 1 || (z1 as number) - (z0 as number) < 1) return null;
    return {x0: x0 as number, z0: z0 as number, x1: x1 as number, z1: z1 as number};
}

/**
 * Set the patch (null: the whole island). Set it before anything is built from the ground (`prepareArk` does, before its
 * workers and the world's data; the scenery worker before its job): what was built before keeps the world it was built in.
 */
export function setArkPatch(value: ArkPatch | null, view: ArkPatch | null = null): void {
    state.patch = validArkPatch(value);
    state.view = state.patch ? validArkPatch(view) : null;
}

/**
 * What the replay's frame can show of the patch (its animals' ground and the follow camera's reach round it), else the
 * whole patch; null with no patch. What is built for the whole island and only cut to the patch (`jungle.ts`) is cut to it.
 */
export function arkPatchView(): ArkPatch | null {
    return state.patch ? state.view ?? state.patch : null;
}

/**
 * The island's choices made over its whole ground (the big animals' ranges and the whales' cells, `reserves.ts`: so many
 * a zone, the first in a fixed order): made with the patch lifted, from the real ground everywhere, so those in the patch
 * are the live Ark's. (No patch: `build()` as it is.)
 */
export function unpatched<T>(build: () => T): T {
    const p = state.patch;
    if (p === null) return build();
    state.patch = null;
    state.lifted = p;
    try {
        return build();
    } finally {
        state.patch = p;
        state.lifted = null;
    }
}

/** Outside the patch (false when there is none). */
export function outsideArkPatch(x: number, z: number): boolean {
    const p = state.patch;
    return p !== null && (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1);
}

/**
 * The patch grown out to whole chunks of `size` metres from the world's middle (the scenery's seeded chunks: a chunk's
 * grass, landmarks and ground finds are drawn from its own seed over its whole square, so one cut by the patch's edge
 * would draw others).
 */
export function alignArkPatch(p: ArkPatch, size: number): ArkPatch {
    return {x0: Math.floor(p.x0 / size) * size, z0: Math.floor(p.z0 / size) * size, x1: Math.ceil(p.x1 / size) * size, z1: Math.ceil(p.z1 / size) * size};
}

/**
 * The patch round a replay's animals: the square holding every place they are at, grown by `margin` metres each way.
 */
export function arkPatchAround(points: ReadonlyArray<{x: number; z: number}>, margin: number): ArkPatch | null {
    if (!points.length) return null;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of points) {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        z0 = Math.min(z0, p.z);
        z1 = Math.max(z1, p.z);
    }
    if (!Number.isFinite(x0)) return null;
    return {x0: x0 - margin, z0: z0 - margin, x1: x1 + margin, z1: z1 + margin};
}
