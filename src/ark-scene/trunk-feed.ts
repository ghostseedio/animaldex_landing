/**
 * EATING gap H (owner 12-05, lane RIG-FIX): an elephant feeds with its trunk. It wraps the trunk's tip round a clump of
 * grass or a branch's leaves, plucks it, and curls the trunk under and up to put the food in its mouth (Shoshani 1998,
 * TREE 13:480; Wilson et al. 1991, J. Biomech. 24:1091, trunk kinematics). Before, its rig's `graze` lowered the head with
 * the trunk hanging and nothing came to the mouth.
 *
 * On the model's mesh before its skin (the jaw's channel, `animal-material.ts` JAW_VERTEX): below its root (the mouth's
 * height), in front of the forelegs (`zCut`), the trunk hangs straight to `s1`, then bends round an arc of radius `r`
 * by pi * curl (the lower trunk swinging back and folding up under the chin) and runs on straight, so curled fully its
 * tip is back up at the mouth. The shape is each model's own, from its near mesh (`rigfix/eat/trunk/trunkcheck.py`).
 *
 * Rhythm (chosen: no measured rate read for captive Asian elephants grazing): a trunkful every 6 s at a graze or browse
 * bite and at a meal: 1.4 s at the food (its tip wrapping it), 1.1 s curling up, 0.8 s at the mouth, 1.1 s back down.
 */

/**
 * Its trunk (mesh space, +z forward, y up): root height, axis z, straight length before the bend, the bend's radius,
 * the cut in front of the forelegs (z), the trunk's length. From the near models (asian-elephant 8b6504d83e92,
 * sri-lankan-elephant 94c8105f5d25; regenerate with trunkcheck.py if a model is republished).
 */
export const TRUNK_SHAPES: Readonly<Record<string, readonly [number, number, number, number, number, number]>> = {
    "asian-elephant": [0.0906, 0.4366, 0.1, 0.0504, 0.296, 0.403],
    "sri-lankan-elephant": [0.0606, 0.4255, 0.0997, 0.0502, 0.295, 0.4017]
};

export function trunkShapeOf(slug: string): readonly [number, number, number, number, number, number] | null {
    return TRUNK_SHAPES[slug] ?? null;
}

/** The trunk's uniforms: (root y, axis z, straight length, bend radius), (cut z, length, on, 0). */
export function trunkUniform(shape: readonly [number, number, number, number, number, number]): {a: [number, number, number, number]; b: [number, number, number, number]} {
    return {a: [shape[0], shape[1], shape[2], shape[3]], b: [shape[4], shape[5], 1, 0]};
}

export const TRUNK_PERIOD_S = 6;
const AT_FOOD = 1.4;
const UP = 1.1;
const HOLD = 0.8;
const DOWN = 1.1;

function smooth(v: number): number {
    const c = Math.min(Math.max(v, 0), 1);
    return c * c * (3 - 2 * c);
}

/** How far curled (0 hanging, 1 at the mouth) at `t` (s) with its own seed (0-1). */
export function trunkCurlAt(t: number, seed: number): number {
    const k = (((t + seed * TRUNK_PERIOD_S) % TRUNK_PERIOD_S) + TRUNK_PERIOD_S) % TRUNK_PERIOD_S;
    if (k < AT_FOOD) return 0;
    if (k < AT_FOOD + UP) return smooth((k - AT_FOOD) / UP);
    if (k < AT_FOOD + UP + HOLD) return 1;
    if (k < AT_FOOD + UP + HOLD + DOWN) return 1 - smooth((k - AT_FOOD - UP - HOLD) / DOWN);
    return 0;
}

/** Whether it is feeding with its trunk now: at a graze, browse or forage bite, or at a meal. */
export function trunkFeeding(i: {beat: string | null | undefined; doing: string | null | undefined; meal: string | null | undefined; asleep: boolean}): boolean {
    if (i.asleep) return false;
    if (i.meal === "eating" || i.meal === "scavenging") return true;
    return (i.beat === "bite" || i.beat === "peck") && (i.doing === "graze" || i.doing === "browse" || i.doing === "forage");
}

/** The channel (`arkLook.w`): -(7 + curl * 0.99), past the jaw's six styles; 0 hanging. */
export const TRUNK_STYLE_INDEX = 6;
export function trunkChannel(curl: number): number {
    const c = Math.min(Math.max(curl, 0), 1);
    if (c <= 0.001) return 0;
    return -(1 + TRUNK_STYLE_INDEX + c * 0.99);
}

/** The bend (the shader's, for the tests and the stills): a point of the mesh, curled by `curl`. */
export function trunkBend(p: {x: number; y: number; z: number}, shape: readonly [number, number, number, number, number, number], curl: number): {x: number; y: number; z: number} {
    const [y0, zA, s1, r, zCut] = shape;
    if (!(p.y < y0 && p.z > zCut)) return p;
    const s = y0 - p.y;
    if (s <= s1) return p;
    const th = Math.PI * Math.min(Math.max(curl, 0), 1);
    const dz = p.z - zA;
    const arc = r * th;
    const sb = s - s1;
    let cy: number, cz: number, ph: number;
    if (sb <= arc) {
        ph = sb / r;
        cy = y0 - s1 - r * Math.sin(ph);
        cz = zA - r * (1 - Math.cos(ph));
    } else {
        ph = th;
        cy = y0 - s1 - r * Math.sin(th) - (sb - arc) * Math.cos(th);
        cz = zA - r * (1 - Math.cos(th)) - (sb - arc) * Math.sin(th);
    }
    return {x: p.x, y: cy - dz * Math.sin(ph), z: cz + dz * Math.cos(ph)};
}
