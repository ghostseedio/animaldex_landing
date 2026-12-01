/**
 * LOCATION M4 (owner, 2026-12-01: "no glitching, jumping, disappearing, teleporting ever"): a plan already begun keeps
 * its path to its end. A new snapshot (the engine's tick, a newcomer, a death, a meal) re-spaces homes, groups and
 * ranges; an animal on its way keeps walking the trip it began, and the new world takes effect from its next decision
 * point (its next trip, which starts where this one finishes: the schedule chains it from `previous`). The same rule for
 * every viewer: the trip is the schedule's pure answer for its slot, and the slot's end is the same on every screen.
 *
 * Pure: the running trip, the moment, and how to ask the schedule for the next.
 */
import type {Trip} from "@/ark-scene/behaviour-schedule";

/** True while a trip is under way at `epoch` (s): it is walked to its end, whatever the world says since. */
export function planRunning(trip: Trip | null | undefined, epoch: number): boolean {
    return Boolean(trip) && epoch >= trip!.start && epoch < trip!.end;
}

/** The trip to walk at `epoch` (s): the running one while it lasts, else the schedule's next, chained from it. */
export function heldTrip(running: Trip | null, epoch: number, next: (previous: Trip | null) => Trip): Trip {
    return planRunning(running, epoch) ? running! : next(running);
}
