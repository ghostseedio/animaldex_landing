type LocationBestForProps = {
    title: string;
    items: string[];
};

export default function LocationBestFor({title, items}: LocationBestForProps) {
    return (
        <section>
            <h2 className="part-title">{title}</h2>
            <ul className="mt-4 grid max-w-[44rem] list-disc gap-2 pl-5 text-base leading-7 text-ink-200">
                {items.map((item, index) => <li key={index}>{item}</li>)}
            </ul>
        </section>
    );
}
