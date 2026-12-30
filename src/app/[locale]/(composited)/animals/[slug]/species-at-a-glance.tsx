/**
 * The animal in a few lines, each with its name. The lesson is not repeated here: the page says it once, in its "Its
 * lesson" block (newcomer UX vet, 2026-10-30, P0-3).
 */
export default function SpeciesAtAGlanceCard({title, facts}: {title: string; facts: [name: string, value: string][]}) {
    if (facts.length === 0) return null;

    return (
        <section aria-labelledby="glance">
            <h2 id="glance" className="part-title-sm">{title}</h2>
            <dl className="rows mt-3 [&>div]:grid [&>div]:grid-cols-[6.5rem_minmax(0,1fr)] [&>div]:gap-4 [&>div]:py-3 md:[&>div]:grid-cols-[11rem_minmax(0,1fr)] [&_dd]:text-ink-100 [&_dt]:text-ink-300">
                {facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
            </dl>
        </section>
    );
}
