type LocationBestForProps = {
    title: string;
    items: string[];
};

export default function LocationBestFor({
    title,
    items
}: LocationBestForProps) {
    return (
        <section className="border border-line-300 bg-surface-900/75 p-5 md:p-6">
            <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{title}</h2>
            <ul className="mt-5 grid gap-3 text-base leading-7 text-ink-200 md:grid-cols-2 [&>li]:border [&>li]:border-line-400 [&>li]:bg-canvas-900/40 [&>li]:p-4">
                {items.map((item, index) => <li key={index}>{item}</li>)}
            </ul>
        </section>
    );
}
