"use client";

import {faqPageSchema, schemaScript} from "@/lib/location-structured-data";

type LocationFaqProps = {
    title: string;
    items: [question: string, answer: string][];
    pageUrl: string;
    locale: string;
    /** schema.org type and `@id` of the place the questions are about. */
    place: [type: string, id: string];
};

/** The questions and their structured data, both from the same texts, so that the page's data carries each once. */
export default function LocationFaq({title, items, pageUrl, locale, place}: LocationFaqProps) {
    return (
        <section className="max-w-3xl">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: schemaScript(faqPageSchema({pageUrl, locale, place, items}))}} />
            <h2 className="part-title">{title}</h2>
            <div className="mt-5 border-t border-white/10">
                {items.map(([question, answer]) => (
                    <details key={question} className="fold">
                        <summary><h3>{question}</h3></summary>
                        <p>{answer}</p>
                    </details>
                ))}
            </div>
        </section>
    );
}
