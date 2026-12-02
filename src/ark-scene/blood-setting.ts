/**
 * STRUGGLE (owner, 2026-12-02: "maybe should red or blood for visuals"): the `arkBlood` scene setting. On by default
 * (`ARK_BLOOD_DEFAULT`, the rollback flag: false hides every mark and stain for everyone who has not chosen); a viewer's
 * own choice ("Show blood" in the Ark's tools) is kept in this browser. Restrained, at a nature documentary's level: a
 * darkened mark at the bite on the prey's coat (`blood-marks.ts`) and a small dark stain where a carcass is fed on
 * (`meal-traces.ts`); never for a swallowed catch, an insect or a fish in the water; no spray, no wounds opened.
 *
 * Note for the stores: the age-rating answers on violence may need re-answering with this on
 * (~/AnimalDex-work/pc/AGE-RATING-ANSWERS.md; lane STRUGGLE's report).
 */

/** The rollback flag: the default for a viewer who has not chosen. */
export const ARK_BLOOD_DEFAULT = true;
const KEY = "ark-blood-v1";

let chosen: boolean | null | undefined;

function stored(): boolean | null {
    try {
        const v = globalThis.localStorage?.getItem(KEY);
        return v === "1" ? true : v === "0" ? false : null;
    } catch {
        return null;
    }
}

/** Whether marks and stains are drawn now (the viewer's choice, else the default; `__arkBlood` for the harness). */
export function arkBloodOn(): boolean {
    const forced = (globalThis as {__arkBlood?: boolean}).__arkBlood;
    if (typeof forced === "boolean") return forced;
    if (chosen === undefined) chosen = stored();
    return chosen ?? ARK_BLOOD_DEFAULT;
}

/** The viewer's choice, kept in this browser. */
export function setArkBlood(on: boolean): void {
    chosen = on;
    try {
        globalThis.localStorage?.setItem(KEY, on ? "1" : "0");
    } catch {
        // For this visit.
    }
}
