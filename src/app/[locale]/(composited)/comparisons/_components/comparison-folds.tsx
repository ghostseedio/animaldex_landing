import type {ReactNode} from "react";

type ComparisonFoldsProps = {
    id: string;
    title: string;
    intro: string;
    /** Said before the name on the right, for those who do not see the row: "Edge". */
    edgeLabel: string;
    items: Array<{
        key: string;
        title: string;
        /** Which animal has the edge, with its drawing; or that neither has. */
        edge: {name: string; picture?: string};
        body: ReactNode;
    }>;
};

/** One row for each trait or setting: what it is, who has the edge, and why once it is opened. Every word is in the page. */
export default function ComparisonFolds({id, title, intro, edgeLabel, items}: ComparisonFoldsProps) {
    if (!items.length) return null;

    return (
        <section id={id} className="scroll-mt-24">
            <h2 className="part-title">{title}</h2>
            <p className="part-intro">{intro}</p>
            <div className="mt-5 border-t border-white/10">
                {items.map((item) => (
                    <details key={item.key} className="fold">
                        <summary>
                            <h3 className="min-w-0 flex-1">{item.title}</h3>
                            <span className="flex max-w-[45%] items-center gap-2 text-right text-[0.9375rem] font-medium leading-5 text-ink-300">
                                <span className="sr-only">{edgeLabel}: </span>
                                {item.edge.name}
                                {/* eslint-disable-next-line @next/next/no-img-element -- The drawing's own address, small and lazy. */}
                                {item.edge.picture ? <img src={item.edge.picture} alt="" width={32} height={32} loading="lazy" decoding="async" className="h-8 w-8 shrink-0 rounded-full bg-white/10 object-contain p-0.5" /> : null}
                            </span>
                        </summary>
                        <div>{item.body}</div>
                    </details>
                ))}
            </div>
        </section>
    );
}
