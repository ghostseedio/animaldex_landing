import Link from "@/app/[locale]/_components/link";

/** The list's matchups as plain links, up beside its #1 animal. */
export default function MatchupLinks({title, items}: {title: string; items: ReadonlyArray<{slug: string; animalAName: string; animalBName: string}>}) {
    if (items.length === 0) return null;
    return (
        <nav id="related" aria-label={title} className="scroll-mt-28">
            <h3 className="label">{title}</h3>
            <ul className="mt-2.5 flex flex-wrap gap-2">
                {items.map((item) => (
                    <li key={item.slug}>
                        <Link href={`/comparisons/${item.slug}`} className="chip chip-link">{item.animalAName} vs {item.animalBName}</Link>
                    </li>
                ))}
            </ul>
        </nav>
    );
}
