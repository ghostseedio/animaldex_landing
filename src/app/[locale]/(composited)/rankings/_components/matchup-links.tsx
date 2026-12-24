import Link from "@/app/[locale]/_components/link";

/** The list's matchups as plain links, up beside its #1 animal. */
export default function MatchupLinks({title, items}: {title: string; items: ReadonlyArray<{slug: string; animalAName: string; animalBName: string}>}) {
    if (items.length === 0) return null;
    return (
        <nav id="related" aria-label={title} className="scroll-mt-28 rounded-md border border-line-400 bg-canvas-900/45 p-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-200">{title}</h3>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                {items.map((item) => (
                    <li key={item.slug}>
                        <Link href={`/comparisons/${item.slug}`} className="inline-flex min-h-9 items-center text-sm font-semibold text-white transition-colors hover:text-primary-100 focus-visible:text-primary-100">
                            {item.animalAName} vs {item.animalBName}
                        </Link>
                    </li>
                ))}
            </ul>
        </nav>
    );
}
