/**
 * C34-ANIM: the animation foundation's switches (docs/ark/anim-foundation.md). Every layer ships behind its own
 * remote switch, an `app_feature_flags` row read once per page through `/api/feature-flags` (anon, cached a minute on
 * the server). A key the answer lacks, or an answer that can't be read, is off: the scene draws exactly as before.
 *
 *   ark_anim_breath   breathing (rate by body mass), a faster, deeper breath after effort that recovers
 *   ark_anim_lookat   the look-at solver: a head, neck and spine aim at a point or another animal
 *   ark_anim_settle   starts and stops: the body's pitch and height on a spring driven by its acceleration
 *   ark_anim_react    hit reactions (a blow's recoil and flinch) and the dying body (buckle, limp, collapse)
 *   ark_anim_contact  paired moves: nuzzle, spar, grapple, pin, carry, with shared timing
 *   ark_anim_acts     solo moves a rig has no clip for (strike, crouch, play bow, rear, stoop), played procedurally
 *                     when the engine's act asks for one, or a narrator does
 *   ark_anim_blood    wet blood on wounds, muzzles and the ground (films and the sandbox)
 *   ark_anim_collide  heads kept apart in a paired grapple or spar (needs ark_anim_contact)
 *   ark_anim_burst    bursts for the set pieces: a dust cloud where a runner kicks off or tumbles, a feather burst
 *                     where talons strike a bird (`burst.ts`)
 *   ark_anim_sprint   a galloping quadruped's spine flexes and stretches with its stride (`sprint.ts`)
 *
 * Development: `globalThis.__arkAnim = "all"` (or a list, "react,contact", or `{react: true}`) before mount, or the
 * page query `?anim=all` (the rig harness). The override wins over the remote answer in both directions:
 * `__arkAnim = "none"` turns every layer off for a before.
 */

export const ANIM_SWITCHES = ["breath", "lookat", "settle", "react", "contact", "acts", "blood", "collide", "burst", "sprint"] as const;
export type AnimSwitch = (typeof ANIM_SWITCHES)[number];

export const animFlagKey = (name: AnimSwitch): string => `ark_anim_${name}`;

let remote: Record<string, boolean> | null = null;
let asked = false;

/** The development override as a set of on switches, or null (none given). */
export function animOverride(raw: unknown): Set<AnimSwitch> | null {
    if (raw === undefined || raw === null || raw === false) return null;
    const all = new Set<AnimSwitch>(ANIM_SWITCHES);
    if (raw === true || raw === "all" || raw === "1") return all;
    if (raw === "none" || raw === "0" || raw === "") return new Set();
    if (typeof raw === "string") return new Set(raw.split(",").map((s) => s.trim()).filter((s): s is AnimSwitch => (ANIM_SWITCHES as readonly string[]).includes(s)));
    if (typeof raw === "object") return new Set(ANIM_SWITCHES.filter((k) => (raw as Record<string, unknown>)[k] === true));
    return null;
}

function devOverride(): Set<AnimSwitch> | null {
    const g = globalThis as {__arkAnim?: unknown; location?: {search?: string}};
    if (g.__arkAnim === undefined && typeof g.location?.search === "string") {
        const q = new URLSearchParams(g.location.search).get("anim");
        if (q !== null) g.__arkAnim = q;
    }
    return animOverride(g.__arkAnim);
}

/** Asks the server once (browser only). Until the answer comes, every layer is off. */
export function loadAnimSwitches(fetcher: typeof fetch | null = typeof fetch === "function" ? fetch : null): void {
    if (asked || !fetcher || typeof window === "undefined") return;
    asked = true;
    fetcher("/api/feature-flags", {headers: {Accept: "application/json"}})
        .then((r) => (r.ok ? (r.json() as Promise<{flags?: Record<string, unknown>}>) : null))
        .then((payload) => {
            const flags: Record<string, boolean> = {};
            for (const name of ANIM_SWITCHES) flags[name] = payload?.flags?.[animFlagKey(name)] === true;
            remote = flags;
        })
        .catch(() => {
            remote = null;
        });
}

/** Whether a layer is on now. */
export function animOn(name: AnimSwitch): boolean {
    const dev = devOverride();
    if (dev) return dev.has(name);
    return remote?.[name] === true;
}

/** Whether any layer is on (the cheap test before doing per-animal work). */
export function anyAnimOn(): boolean {
    return ANIM_SWITCHES.some(animOn);
}

/** Tests only. */
export function setAnimRemoteForTest(flags: Record<string, boolean> | null): void {
    remote = flags;
    asked = flags !== null;
}
