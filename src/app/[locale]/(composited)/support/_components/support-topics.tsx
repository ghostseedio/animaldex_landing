"use client";

import Link from "@/app/[locale]/_components/link";
import {EarnContentLink} from "@/app/[locale]/(composited)/_components/earn/earn-chrome";

export type SupportTopic = {
    id: string;
    title: string;
    description: string;
    questions: {
        question: string;
        answer: string;
        /** The question's own page. */
        href: string;
        link?: {href: string; label: string};
    }[];
};

/** What every topic and question looks like, said once: there are over seventy questions. */
const look = [
    "mt-5 border-t border-white/10 [&>details]:scroll-mt-24",
    // A topic: its name and a line about it. Opened, its questions stand a step to the right.
    "[&_summary_p]:mt-0.5 [&_summary_p]:text-[0.9375rem] [&_summary_p]:font-normal [&_summary_p]:leading-5 [&_summary_p]:text-ink-300",
    "[&>details>div]:!max-w-none [&>details>div]:!pb-3 [&>details>div]:pl-4 [&>details>div>details:last-child]:border-b-0 [&_h3]:text-base",
    "[&_[itemprop=acceptedAnswer]>div]:mt-2 [&_[itemprop=acceptedAnswer]>div]:flex [&_[itemprop=acceptedAnswer]>div]:flex-wrap [&_[itemprop=acceptedAnswer]>div]:gap-x-5"
].join(" ");

/**
 * The help center's questions by topic, each answer whole in the page.
 *
 * A client component for its size: what a server component draws is sent twice, once as HTML and once more, larger, for
 * the script; this one's script gets the questions and answers alone. And the FAQ is marked where it stands
 * (schema.org's `itemprop`), not written out a second time as JSON-LD, which made every answer four copies.
 */
export default function SupportTopics({topics, locale, readLabel}: {topics: SupportTopic[]; locale: string; readLabel: string}) {
    return (
        <div className={look} itemScope itemType="https://schema.org/FAQPage">
            <meta itemProp="inLanguage" content={locale} />
            {topics.map((topic) => (
                <details key={topic.id} id={topic.id} className="fold">
                    <summary><div><h2>{topic.title}</h2><p>{topic.description}</p></div></summary>
                    <div>
                        {topic.questions.map(({question, answer, href, link}) => (
                            <details key={href} className="fold" itemScope itemProp="mainEntity" itemType="https://schema.org/Question">
                                <summary><h3 itemProp="name">{question}</h3></summary>
                                <div itemScope itemProp="acceptedAnswer" itemType="https://schema.org/Answer">
                                    <p itemProp="text">{answer}</p>
                                    <div>
                                        <Link href={href} className="link py-1">{readLabel}</Link>{" "}
                                        {link ? <EarnContentLink href={link.href} source="support" className="link py-1">{link.label}</EarnContentLink> : null}
                                    </div>
                                </div>
                            </details>
                        ))}
                    </div>
                </details>
            ))}
        </div>
    );
}
