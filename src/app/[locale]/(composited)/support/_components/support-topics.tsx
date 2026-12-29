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
    "flex flex-col gap-16",
    "[&>section]:grid [&>section]:scroll-mt-28 [&>section]:grid-cols-1 [&>section]:gap-7 lg:[&>section]:grid-cols-[minmax(0,0.72fr)_minmax(0,1.28fr)] lg:[&>section]:gap-12",
    "[&_header]:flex [&_header]:flex-col [&_header]:gap-3 lg:[&_header]:sticky lg:[&_header]:top-28 lg:[&_header]:self-start",
    "[&_h2]:font-display [&_h2]:text-3xl [&_h2]:font-bold [&_h2]:uppercase [&_h2]:tracking-[0.03em] [&_h2]:text-white md:[&_h2]:text-4xl",
    "[&_header>p]:leading-relaxed [&_header>p]:text-ink-300",
    "[&_details]:border [&_details]:border-white/[0.07] [&_details]:bg-[#071B0F]/80 [&_details]:px-5 [&_details]:py-1 light:[&_details]:bg-surface-900 [&_details[open]]:border-primary-200/25",
    "[&_summary]:flex [&_summary]:cursor-pointer [&_summary]:list-none [&_summary]:items-start [&_summary]:justify-between [&_summary]:gap-4 [&_summary]:py-5 [&_summary]:text-lg [&_summary]:font-semibold [&_summary]:text-white md:[&_summary]:text-xl",
    "[&_summary::after]:text-primary-300 [&_summary::after]:transition-transform [&_summary::after]:content-['+'] [&_details[open]_summary::after]:rotate-45",
    "[&_h3]:font-sans",
    "[&_details>div]:flex [&_details>div]:flex-col [&_details>div]:gap-3 [&_details>div]:pb-6 [&_details>div]:pr-4",
    "[&_details_p]:text-base [&_details_p]:leading-relaxed [&_details_p]:text-ink-200 md:[&_details_p]:text-lg",
    "[&_p+div]:flex [&_p+div]:flex-wrap [&_p+div]:gap-4",
    // The first link under an answer is the way to its own page.
    "[&_p+div>a:first-child]:font-display [&_p+div>a:first-child]:text-xs [&_p+div>a:first-child]:font-bold [&_p+div>a:first-child]:uppercase [&_p+div>a:first-child]:tracking-[0.16em] [&_p+div>a:first-child]:text-primary-200 [&_p+div>a:first-child:hover]:text-white"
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
                <section key={topic.id} id={topic.id}>
                    <header>
                        <h2>{topic.title}</h2>
                        <p>{topic.description}</p>
                    </header>
                    <div className="flex flex-col gap-3">
                        {topic.questions.map(({question, answer, href, link}) => (
                            <details key={href} itemScope itemProp="mainEntity" itemType="https://schema.org/Question">
                                <summary><h3 itemProp="name">{question}</h3></summary>
                                <div itemScope itemProp="acceptedAnswer" itemType="https://schema.org/Answer">
                                    <p itemProp="text">{answer}</p>
                                    <div>
                                        <Link href={href}>{`${readLabel} →`}</Link>{" "}
                                        {link ? <EarnContentLink href={link.href} source="support" className="text-sm font-semibold text-ink-300 underline underline-offset-4 hover:text-primary-200">{link.label}</EarnContentLink> : null}
                                    </div>
                                </div>
                            </details>
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
}
