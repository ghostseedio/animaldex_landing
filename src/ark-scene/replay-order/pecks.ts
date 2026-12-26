/**
 * TOWN-FILM: a bird that eats is seen to peck. Most kinds' own clip does that; where a kind's keeps the bill in the air, or
 * it has none (`mouth-reach.ts`), a town film tips the whole bird over its feet, as doves do, as far as its bill needs: three
 * quick pecks and a look up. From the time alone, so a jump on the timeline draws the same moment. Pure.
 */

/** Its neck bends first (the clip fades in), then: down, a touch, up, and a moment before the next (ms). */
const FIRST_MS = 420;
const DOWN_MS = 130;
const TOUCH_MS = 80;
const UP_MS = 210;
/** From each peck of a bout to the next, and from its last to the next bout. */
const EVERY_MS = [540, 480, 1180] as const;
const BOUT_MS = EVERY_MS[0] + EVERY_MS[1] + EVERY_MS[2];
/** Between two pecks of a bout it stays bent this much of the way. */
const BENT = 0.35;
/** A bill this near the ground is in the grass (rad about its feet), and a bird tips over no further than this. */
const NEAR = 0.12;
export const TIP_MOST = 0.55;
const LOOK_MOST = 0.8;
/** A flamingo's bill, on its long legs and neck, is higher than bending over reaches (rad). */
const TOO_TALL = 1.15;

const ease = (k: number) => {
    const u = Math.min(Math.max(k, 0), 1);
    return u * u * (3 - 2 * u);
};

/** How deep it is bent `ms` into a meal of `length` ms: 0 its clip's own pose, 1 its bill at the ground. */
export function peckDepth(ms: number, length: number): number {
    const from = ms - FIRST_MS;
    if (from < 0) return 0;
    let start = Math.floor(from / BOUT_MS) * BOUT_MS;
    let n = 0;
    while (from - start >= EVERY_MS[n]) start += EVERY_MS[n++];
    // (A peck that would not be over by the end is not begun, and the one before it comes all the way up.)
    const whole = (at: number) => FIRST_MS + at + DOWN_MS + TOUCH_MS + UP_MS <= length;
    if (!whole(start)) return 0;
    const before = n > 0 ? BENT : 0;
    const after = n < 2 && whole(start + EVERY_MS[n]) ? BENT : 0;
    const t = from - start;
    if (t < DOWN_MS) return before + (1 - before) * (t / DOWN_MS) ** 2;
    if (t < DOWN_MS + TOUCH_MS) return 1;
    return 1 - (1 - after) * ease((t - DOWN_MS - TOUCH_MS) / UP_MS);
}

/** A bird tips over by `tip` (rad) at a peck's deepest, its head bent on by `look` (rad): how far its bill still had to go. */
export type Peck = {tip: number; look: number};

/**
 * What brings its bill to the ground, from how far it is off it at the lowest of what it plays (`mouthTip`): its body as far as a
 * bird bends, its head the rest (nearer the bill: a longer way round). Null: its own clip pecks, or it stands too tall to.
 */
export function peckOf(mouthTip: number | null): Peck | null {
    if (mouthTip === null || mouthTip < 0.2 || mouthTip > TOO_TALL) return null;
    const need = mouthTip - NEAR;
    const tip = Math.min(need, TIP_MOST);
    return {tip, look: Math.min((need - tip) * 2.5, LOOK_MOST)};
}
