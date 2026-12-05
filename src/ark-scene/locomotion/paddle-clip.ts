/**
 * SURFACES (owner, 2026-12-05: "a wild white-tailed deer glides across a small pool: it stands upright on the water
 * surface in its idle or stand pose and slides across, not walking, wading or swimming"). A wild animal with no water
 * band out of its depth (`grounding/contact.ts` wadeBase floating: a deer, an ibex, a capybara across a pond) rides at
 * its float line; this is the clip it plays there. Its paddle, else its swim: by the distance it goes while it moves,
 * held slow while it floats still. A rig with neither walks its legs under the water by the distance rather than slide
 * on an idle. A clip already chosen for the water (into it, out of it, a stroke) is kept. Pure.
 */

const KEEP: ReadonlySet<string> = new Set(["paddle", "swim", "slither", "enter_water", "exit_water"]);

export function paddleClip(want: string | null, has: (name: string) => boolean, moving: boolean): {name: string; mode: "distance" | "time"} | null {
    if (want && KEEP.has(want)) return null;
    // (ANIMATIONS, the swim audit 2026-12-05: a snake with neither crosses on its slither, its body wave in the water.)
    const stroke = has("paddle") ? "paddle" : has("swim") ? "swim" : has("slither") ? "slither" : null;
    if (stroke) return {name: stroke, mode: moving ? "distance" : "time"};
    if (moving && has("walk")) return {name: "walk", mode: "distance"};
    return null;
}
