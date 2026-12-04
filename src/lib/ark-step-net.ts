/**
 * A population record step's change (`ark-population-history.ts`): in (arrived, born, back from recovery) minus out
 * (died, eaten, left alive). Its own module (PERF audit 12-04): /ark's first JavaScript reads it (`ark-population-change.ts`)
 * and fetches the history module only when it needs the record.
 */
export function arkStepNet(row: {arrived: number; born: number; revived: number; died: number; eaten: number; rehomed: number; toMarket: number; movedZoo: number; layUp: number}): number {
    // (An animal lying up left the count when it was hurt or found weak, and its `revived` is the matching +1.)
    return row.arrived + row.born + row.revived - row.died - row.eaten - row.rehomed - row.toMarket - row.movedZoo - row.layUp;
}
