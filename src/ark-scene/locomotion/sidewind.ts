/**
 * Snakes sidewind on sand when hurried (lane SURFACES, resume14 item 2.5; PC-FEEL resume8 item 5, owner 12-03: "Snakes:
 * lateral undulation normally, sidewinding on sand, concertina up trunks, S-shaped swimming"; item 17: wild ones too).
 * The rest of that item was already there, each measured (`legless.ts`, `l2-drivers.ts`): lateral undulation (Hu et al.
 * 2009), the S-swim at the surface (Fosseries et al. 2025), and up a trunk lateral undulation round the bark, not
 * concertina (on bark the Ark's climbing colubrids undulate, Jayne & Byrnes 2015; concertina is for smooth cylinders,
 * Astley & Jayne 2007). The specialists (the sidewinder, the horned vipers: their stored text, `styles.ts`) sidewind
 * everywhere, as before ("their strong tendency to use sidewinding over other types of locomotion on a wide variety of
 * surfaces", Tingle, Sherman & Garland 2023, Biol. Open 12:bio060146).
 *
 * New here: any other snake that undulates sidewinds on sand when it hurries (running from a threat, or pushed to run).
 * - "Many more species can sidewind facultatively, especially when strongly motivated and/or placed on granular media or
 *   smooth surfaces" (Tingle 2020, Integr. Comp. Biol. 60:202, as Tingle et al. 2023 sum it up; its abstract: "dozens of
 *   species perform sidewinding with varying proficiency under a variety of conditions").
 * - "Echis pyramidum sidewinds regularly and proficiently on sand, but uses other types of locomotion on nonsand
 *   substrates, while Echis coloratus can sidewind when frightened or when placed on shifting or smooth substrates"
 *   (Rieser, Li, Tingle, Goldman & Mendelson 2021, PNAS 118:e2018264118).
 * So: on sand (the desert's and the shore's, the zone under it) and hurrying, the sidewinding wave the specialists use
 * (`LEGLESS.sidewind`, Marvi et al. 2014); walking on sand, or hurrying anywhere else, it undulates as before. Hurrying:
 * steered, pushed to run (Shift: the snakes' run has no speed of its own in the data, so it hurries at its walk, its
 * label `run` on the wire, its effort the run's: `movement.ts`, `species.ts` hurries), so every viewer sees it; wild, a
 * flight from danger (its trip `wary`: away from a predator it saw, `behaviour-schedule.ts`), the schedule every viewer shares. Visual only. Pure.
 */

import type {LeglessMode} from "@/ark-scene/locomotion/styles";

/** Sand under it: the zones whose ground is sand (the desert's dunes, the shore's beach). */
const SAND_ZONES: ReadonlySet<string> = new Set(["desert", "seashore"]);
export function sandUnder(zone: string | null | undefined): boolean {
    return Boolean(zone && SAND_ZONES.has(zone));
}

/** Whether it sidewinds now: a snake that undulates (lateral, or rectilinear when slow) on sand when hurried; a specialist always; a worm or a millipede never. */
export function sidewindNow(o: {mode: LeglessMode; sand: boolean; hurried: boolean}): boolean {
    if (o.mode === "sidewind") return true;
    if (o.mode !== "lateral" && o.mode !== "rectilinear") return false;
    return o.sand && o.hurried;
}

/** A snake the mover lets hurry at its walk (Shift: the label `run`): one that undulates and has no run of its own. */
export function hurriesAtWalk(mode: LeglessMode | null | undefined, run: number): boolean {
    return (mode === "lateral" || mode === "rectilinear") && !(run > 0);
}
