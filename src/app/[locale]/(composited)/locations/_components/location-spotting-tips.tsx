type LocationSpottingTipsProps = {
    title: string;
    items: string[];
};

export default function LocationSpottingTips({title, items}: LocationSpottingTipsProps) {
    return (
        <section>
            <h2 className="part-title">{title}</h2>
            <ol className="mt-4 grid max-w-[44rem] list-decimal gap-2 pl-6 text-base leading-7 text-ink-200">
                {items.map((item, index) => <li key={index}>{item}</li>)}
            </ol>
        </section>
    );
}
