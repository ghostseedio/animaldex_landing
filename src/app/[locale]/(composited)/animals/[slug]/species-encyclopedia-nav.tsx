type SpeciesEncyclopediaNavProps = {
    items: Array<{id: string; label: string}>;
};

export default function SpeciesEncyclopediaNav({items}: SpeciesEncyclopediaNavProps) {
    if (items.length === 0) return null;

    return (
        <nav
            aria-label="On this page"
            className="hidden border-y border-line-300 text-sm font-semibold text-ink-300 lg:flex lg:flex-wrap [&>a]:border-b-2 [&>a]:border-transparent [&>a]:px-4 [&>a]:py-3.5 [&>a]:transition-colors [&>a:hover]:border-primary-400/60 [&>a:hover]:text-white"
        >
            {items.map((item) => <a key={item.id} href={`#${item.id}`}>{item.label}</a>)}
        </nav>
    );
}
