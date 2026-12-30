import type {SpeciesStats} from "@/data/species-stats";

const ROWS = ["dominance", "speed", "size", "intelligence", "rarity"] as const;

type ComparisonStatsProps = {
    title: string;
    intro: string;
    animals: Array<{slug: string; name: string; picture: string; stats: SpeciesStats | null}>;
    labels: Record<typeof ROWS[number], string>;
};

/** The five numbers of both animals in one table, with the browser's own meters: the higher one in green. */
export default function ComparisonStats({title, intro, animals, labels}: ComparisonStatsProps) {
    if (animals.some((animal) => !animal.stats)) return null;

    return (
        <section id="stats" className="scroll-mt-24">
            <h2 className="part-title">{title}</h2>
            <p className="part-intro">{intro}</p>
            <table className="mt-5 w-full max-w-4xl table-fixed border-separate border-spacing-0 text-left [&_td]:border-t [&_td]:border-white/10 [&_td]:py-3 [&_td]:pl-3 [&_tr>:first-child]:w-[30%] [&_tbody_th]:border-t [&_tbody_th]:border-white/10 sm:[&_tr>:first-child]:w-[22%] sm:[&_td]:pl-6">
                <thead>
                    <tr className="align-bottom">
                        <td className="!border-0" />
                        {animals.map((animal) => (
                            <th key={animal.slug} scope="col" className="pb-3 pl-3 text-[1.0625rem] font-semibold leading-snug text-white sm:pl-6">
                                {/* eslint-disable-next-line @next/next/no-img-element -- The drawing's own address, small and lazy. */}
                                <img src={animal.picture} alt="" width={240} height={180} loading="lazy" decoding="async" className="mb-2 aspect-[4/3] w-full rounded-control bg-white/5 object-contain p-2" />
                                {animal.name}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {ROWS.map((key) => {
                        const highest = Math.max(...animals.map((animal) => animal.stats![key]));
                        return (
                            <tr key={key}>
                                <th scope="row" className="text-[0.9375rem] font-medium text-ink-200">{labels[key]}</th>
                                {animals.map((animal) => {
                                    const value = animal.stats![key];
                                    return (
                                        <td key={animal.slug}>
                                            <span className="flex items-center gap-2.5">
                                                <span className={`w-7 shrink-0 text-[1.0625rem] font-semibold tabular-nums ${value === highest ? "text-white" : "text-ink-300"}`}>{value}</span>
                                                <meter min={0} max={100} value={value} aria-hidden="true" className={`meter ${value === highest ? "" : "meter-quiet"}`} />
                                            </span>
                                        </td>
                                    );
                                })}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </section>
    );
}
