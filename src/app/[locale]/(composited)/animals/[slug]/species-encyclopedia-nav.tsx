/** The parts of the page, one tap away: one line that slides sideways on a phone. */
export default function SpeciesEncyclopediaNav({label, items}: {label: string; items: Array<{id: string; label: string}>}) {
    if (items.length === 0) return null;

    return (
        <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
            <ul className="flex w-max gap-2 py-1">
                {items.map((item) => <li key={item.id}><a href={`#${item.id}`} className="chip chip-link">{item.label}</a></li>)}
            </ul>
        </nav>
    );
}
