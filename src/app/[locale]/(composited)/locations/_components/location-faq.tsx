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
        <section className="border border-line-300 bg-surface-900/75 p-5 md:p-6">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: schemaScript(faqPageSchema({pageUrl, locale, place, items}))}} />
            <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{title}</h2>
            <div className="mt-5 grid gap-3 [&>div]:border [&>div]:border-line-400 [&>div]:bg-canvas-900/40 [&>div]:p-4 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-white [&_p]:mt-2 [&_p]:text-base [&_p]:leading-7 [&_p]:text-ink-200">
                {items.map(([question, answer]) => (
                    <div key={question}>
                        <h3>{question}</h3>
                        <p>{answer}</p>
                    </div>
                ))}
            </div>
        </section>
    );
}
