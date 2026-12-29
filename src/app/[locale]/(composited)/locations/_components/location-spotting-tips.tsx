type LocationSpottingTipsProps = {
    title: string;
    items: string[];
};

export default function LocationSpottingTips({
    title,
    items
}: LocationSpottingTipsProps) {
    return (
        <section className="border border-line-300 bg-surface-900/75 p-5 md:p-6">
            <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{title}</h2>
            <ol className="mt-5 grid gap-3 text-base leading-7 text-ink-200 md:grid-cols-2 [&>li]:border [&>li]:border-line-400 [&>li]:bg-canvas-900/40 [&>li]:p-4 [&_span]:mb-2 [&_span]:block [&_span]:text-sm [&_span]:font-semibold [&_span]:text-primary-200">
                {items.map((item, index) => (
                    <li key={index}>
                        <span>{`0${index + 1}`}</span>
                        {item}
                    </li>
                ))}
            </ol>
        </section>
    );
}
