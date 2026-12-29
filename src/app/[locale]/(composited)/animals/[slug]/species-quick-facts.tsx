/** The up to five facts under the guide, two lines each at most: one row on a wide screen, two in a row on a phone. */
export default function SpeciesQuickFacts({label, facts}: {label: string; facts: [name: string, value: string][]}) {
    return (
        <section
            aria-label={label}
            className="grid grid-cols-2 overflow-hidden bg-surface-900/55 md:grid-flow-col md:grid-cols-none md:auto-cols-fr [&>div]:min-w-0 [&>div]:border-white/[0.07] [&>div]:p-5 md:[&>div]:px-6 [&>div+div]:border-l [&>div+div+div]:border-t md:[&>div+div+div]:border-t-0 [&_small]:block [&_small]:text-xs [&_small]:font-semibold [&_small]:uppercase [&_small]:tracking-[0.16em] [&_small]:text-ink-300 [&_p]:mt-2 [&_p]:line-clamp-2 [&_p]:text-base [&_p]:font-medium [&_p]:text-white"
        >
            {facts.map(([name, value]) => <div key={name}><small>{name}</small><p>{value}</p></div>)}
        </section>
    );
}
