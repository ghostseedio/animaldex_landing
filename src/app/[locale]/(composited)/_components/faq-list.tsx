import type {ReactNode} from "react";

type FaqListProps = {
    /** The section's title; without one the questions stand alone. */
    title?: string;
    intro?: string;
    items: Array<{question: string; answer: ReactNode}>;
    className?: string;
};

/**
 * Questions with their answers folded away: the browser's own fold-out, so every answer is in the page for find-in-page,
 * search engines and screen readers (docs/design/site-look.md).
 */
export default function FaqList({title, intro, items, className = ""}: FaqListProps) {
    return (
        <section className={`max-w-3xl ${className}`}>
            {title ? <h2 className="part-title">{title}</h2> : null}
            {intro ? <p className="part-intro">{intro}</p> : null}
            <div className="mt-5 border-t border-white/10">
                {items.map((item) => (
                    <details key={item.question} className="fold">
                        <summary><h3>{item.question}</h3></summary>
                        {typeof item.answer === "string" ? <p>{item.answer}</p> : <div>{item.answer}</div>}
                    </details>
                ))}
            </div>
        </section>
    );
}
