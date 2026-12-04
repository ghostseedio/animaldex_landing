/**
 * Burst flyers (lane TURKEY, coordinator 70, 2026-12-04; owner: "wild turkeys fly in short bursts of 40-55 mph,
 * airborne about 100 yards to a quarter-mile ... they run first, then launch when cornered; poults fly up to roost
 * within 2-4 weeks"). A kind here runs from a hunter and bursts up into the air only when it closes (`FleeStyle`
 * "flush", `acts.ts`: it runs until the hunter lunges, then flaps up; "turkeys usually rely on their feet to escape
 * danger", "Turkeys flap upward on loud wings, some run full tilt", PGC; no flushing distance was found), climbs steeply off the ground (its roost flight up into a tree at dusk), flies short flights only,
 * and a hen with young too small to fly roosts on the ground with them. Every number is cited; the sources are in the
 * turkey lane's REFERENCE.md (~/AnimalDex-work/turkey).
 *
 * The rules are for wild animals only: a kept one (a farm's or a town's poultry, `kept`) keeps its own ways (it roosts
 * in its field, as decided), so every caller asks with the animal's kept flag, never by its kind alone.
 */

export type BurstFlyer = {
    /** Its burst in the air (m/s): 40 mph, the low end of "an estimated 40 to 55 mph" (Pennsylvania Game Commission,
     *  "Wild Turkey" species profile; 40 x 0.44704 = 17.9). */
    burst: number;
    /** Its longest flight (m): "Turkeys rarely fly more than a quarter mile at a time" (Ballard 2025, NWTF "Wild Science:
     *  Winging It"; a quarter mile = 402 m). */
    most: number;
    /** Its climb off the ground (degrees): steep, up into a roost tree. The angle itself was not found (Tobalske & Dial
     *  2000, J Exp Biol 203:3319, measured galliform take-off but its full text was not readable); 55° matches the rig's
     *  own `fly_up` clip (10 m up over about 7 m), a roost tree's lowest limbs 2-7 m up and its top 9.6-21.4 m (Perlichek
     *  et al. 2009; Adey et al. 2023). */
    climbDeg: number;
    /** Its glide down off the roost at dawn (degrees): "In early morning, the birds glide to the ground" (PGC); 30°, the
     *  rig's own `fly_down` (10 m down over about 17 m). No measured angle was found. */
    descentDeg: number;
    /** Its take-off speed (m/s): 2.32 (Dececchi et al. 2016, PeerJ 4:e2159, Table 2, citing Tobalske & Dial 2000). */
    takeoff: number;
    /** Young under this many days roost on the ground with their mother: they first roost in trees at 12-19 days, more
     *  than half by 13 (Barwick, Austin & Williams, 14 Florida broods); "Until then, the hen and her poults sleep on the
     *  ground" (Honeycutt 2023, NWTF). */
    groundRoostDays: number;
};

export const BURST_FLYERS: Readonly<Record<string, BurstFlyer>> = {
    "wild-turkey": {burst: 17.9, most: 402, climbDeg: 55, descentDeg: 30, takeoff: 2.32, groundRoostDays: 14}
};

/** A wild animal's burst-flight ways, or null (not a burst flyer, or kept: a farm's turkeys keep their field). */
export function burstFlyer(slug: string | null | undefined, kept = false): BurstFlyer | null {
    if (kept || !slug) return null;
    return BURST_FLYERS[slug] ?? null;
}

/**
 * A steered burst flyer's time in the air (s): its longest flight at its burst, and the glides between its beats
 * ("By alternating strong wingbeats with gliding they may fly a mile or more", PGC; it rarely flies a quarter mile, NWTF):
 * 402 m at 17.9 m/s is 22 s.
 */
export function burstEndurance(flyer: BurstFlyer): number {
    return flyer.most / flyer.burst;
}
