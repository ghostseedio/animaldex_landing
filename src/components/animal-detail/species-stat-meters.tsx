import type {SpeciesStats} from "@/lib/battle-tier";

const STAT_LABELS: Array<{key: keyof SpeciesStats; label: string}> = [
    {key: "dominance", label: "Dominance"},
    {key: "speed", label: "Speed"},
    {key: "size", label: "Size"},
    {key: "intelligence", label: "Intelligence"},
    {key: "rarity", label: "Rarity"}
];

/**
 * The five canonical stats for one species, each out of 100: the browser's own <meter>, so a screen reader and a machine
 * read the number and its range from the bar itself.
 *
 * Every bar measures the same thing on the same scale, so this is a single
 * series: one hue throughout, no legend, and the value direct-labelled on each row
 * rather than an axis. A radar plot was the obvious temptation and the wrong one —
 * it makes area, not length, carry the number, and the shape changes meaning with
 * the order of the spokes.
 */
export default function SpeciesStatMeters({stats}: {stats: SpeciesStats}) {
    return (
        <dl className="flex flex-col gap-3 text-ink-100 [&>div]:grid [&>div]:grid-cols-[7rem_minmax(0,1fr)] [&>div]:items-center [&>div]:gap-4 [&_dd]:grid [&_dd]:grid-cols-[minmax(0,1fr)_2rem] [&_dd]:items-center [&_dd]:gap-3 [&_dd]:tabular-nums">
            {STAT_LABELS.map(({key, label}) => {
                const value = Math.max(0, Math.min(100, Math.round(Number(stats[key]) || 0)));
                return (
                    <div key={key}>
                        <dt>{label}</dt>
                        <dd><meter className="meter" min={0} max={100} value={value} aria-label={label}>{value}/100</meter> {value}</dd>
                    </div>
                );
            })}
        </dl>
    );
}
