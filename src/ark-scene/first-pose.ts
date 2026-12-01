/**
 * When an animal laid out anew gets its first pose on the schedule (PERF-WEB DRAG-3, 2026-11-30; the owner: "I can
 * barely drag the view").
 *
 * Every lay-out (`setSnapshot`: a read, the resting rotation, a cast, the town's animals joining, a zoo's pens brought
 * out near the camera) makes an entry for each animal newly drawn one by one, then wires every schedule
 * (`wireSchedules`): homes spaced, groups, ranges and threats set, each one's trip reset and every remembered plan
 * forgotten (`forgetSchedules`). An entry is not drawn until it is wired, and its first step after that works its trip
 * out again from cold. The trip worked out when the entry was made (a cold one, in the read's own task: 30 to 70% of a
 * live read's lay-out) was thrown away a frame later; it only drew the entry at that pose while its first step waited,
 * a pose worked out before its spacing, group and threats.
 *
 * Since: after the first mount, outside a recording (`posedAtStep`), an entry is made with no pose. It stays unseen
 * until its first step after its wiring, its entrance waits for it as for a model still loading (`arrival-wait.ts`),
 * and on that step its air and rest start where they would have started had it been made posed (`firstAir`): never a
 * flyer drawn in the air on the ground. Its trips and poses are the same from its first step on: the schedule is pure in
 * the clock and the wiring, except for what it remembers per animal past `forgetSchedules`, so one whose trip would
 * leave such a thing behind is still posed when it is made (`remembersBeforeWiring`). (Bar the last float32 bits of a
 * fresh-water level on v2, which whichever trip first reads its lattice corner sets, `wildWaterSurface`: as with any
 * other order of first steps.) A recording (the golden shots, the director's clips) and the first mount are posed when
 * they are made, as before.
 */

/** Whether an entry made now waits for its first step for its pose: laid out after the first mount, outside a recording. */
export function posedAtStep(recording: boolean, mounted: boolean): boolean {
    return !recording && mounted;
}

/**
 * How far over the top there (its ground, or its water's surface) a home is raised (m): the schedule's own `raised`
 * (`behaviour-schedule.ts`), the test of its `homePerch`.
 */
export const RAISED_HOME = 0.4;

/**
 * Whether a trip worked out for it before its wiring would leave behind something its wiring does not forget, so that
 * its trips after the wiring would not be the same without it. The schedule remembers two things per world and animal
 * past `forgetSchedules` (`behaviour-schedule.ts`), each by the animal as it is when first asked: a flyer's raised
 * home's perch (`homePerch`, by its home then: the spacing may move the home off the roof or the branch it was placed
 * on) and its enclosure-mates' beds (`matesBeds`, by the mates drawn then: a pen the camera brings out whole had none
 * drawn yet). Such a one is posed when it is made, as before.
 */
export function remembersBeforeWiring(animal: {flies: boolean; homeY: number; topY: number; penMates: number}): boolean {
    return animal.penMates > 0 || (animal.flies && animal.homeY > animal.topY + RAISED_HOME);
}

/**
 * Its air (0 on the ground, 1 aloft) when it is first posed: its schedule pose's (the target its steps ease to), else
 * the one it had. The rule an entry made posed starts by (`newEntry`).
 */
export function firstAir(pose: {aloft: boolean} | null, air: number): number {
    return pose ? (pose.aloft ? 1 : 0) : air;
}
