import Link from "@/app/[locale]/_components/link";
import {
    getExpandedRankingEntries,
    getRankingHeadline,
    getRankingPage,
    RANKING_CANONICAL_BASE_PATH,
    RankingEntry
} from "@/data/rankings";
import {getSpeciesBySlug} from "@/data/species";
import {
    TIER_LIST_HUB_ANSWER_SLUGS,
    TIER_LIST_HUB_LANGUAGE_LINKS,
    TierListHubAnswerSlug,
    TierListHubLeaders
} from "@/data/tier-list-hub-translations";

export type TierListHubAnswer = {
    slug: TierListHubAnswerSlug;
    href: string;
    headline: string;
    /** Top three species names, #1 first. */
    names: [string, string, string];
    leaderSlug: string;
    leaderReason: string;
};

/**
 * Hub answers come from the same ranking data as the list pages, so the hub
 * cannot drift from them. Stat-ordered tables (fastest, smartest) sort by the
 * catalog stat profile, which puts niche species first; their curated
 * `entries` are the headline answer the list page itself gives, so those are
 * used. Curated lists use the resolved table order (curated picks pinned first).
 */
export function getTierListHubAnswers(): TierListHubAnswer[] {
    return TIER_LIST_HUB_ANSWER_SLUGS.flatMap((slug): TierListHubAnswer[] => {
        const page = getRankingPage(slug);
        if (!page) {
            return [];
        }

        const ordered: RankingEntry[] = page.statRankingKey
            ? [...page.entries].sort((left, right) => left.rank - right.rank)
            : getExpandedRankingEntries(page);
        const top = ordered
            .map((entry) => ({entry, species: getSpeciesBySlug(entry.speciesSlug)}))
            .filter((item) => Boolean(item.species))
            .slice(0, 3);

        if (top.length < 3) {
            return [];
        }

        return [{
            slug,
            href: `${RANKING_CANONICAL_BASE_PATH}/${slug}`,
            headline: getRankingHeadline(page),
            names: [top[0].species!.name, top[1].species!.name, top[2].species!.name],
            leaderSlug: top[0].species!.slug,
            leaderReason: top[0].entry.shortReason
        }];
    });
}

export function getTierListHubLeaders(answers: TierListHubAnswer[]): TierListHubLeaders {
    const leader = (slug: TierListHubAnswerSlug) => answers.find((answer) => answer.slug === slug)?.names[0] ?? "";

    return {
        fastest: leader("fastest-animals"),
        strongest: leader("strongest-animals"),
        smartest: leader("smartest-animals"),
        dangerous: leader("most-dangerous-animals")
    };
}

export type TierListHubFaqItem = {question: string; answer: string};

export function buildTierListHubFaqSchema(items: TierListHubFaqItem[], inLanguage: string) {
    return {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        inLanguage,
        mainEntity: items.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
                "@type": "Answer",
                text: item.answer
            }
        }))
    };
}

export type TierListHubQuickAnswerItem = {
    slug: string;
    href: string;
    label: string;
    leader: string;
    /** The leader's picture. */
    picture: string;
    followedBy: string;
};

/** The #1 of each featured list, with its picture; the row opens the list. */
export function TierListHubQuickAnswers({title, description, items}: {title: string; description: string; items: TierListHubQuickAnswerItem[]}) {
    if (items.length === 0) {
        return null;
    }

    return (
        <section aria-labelledby="tier-list-quick-answers">
            <h2 id="tier-list-quick-answers" className="part-title">{title}</h2>
            <p className="part-intro">{description}</p>
            <ul className="picks mt-5">
                {items.map((item) => (
                    <li key={item.slug}>
                        <Link href={item.href}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={item.picture} alt="" width={64} height={64} loading="lazy" decoding="async" />
                            <div>
                                <p>{item.label}</p>
                                <h3>{item.leader}</h3>
                                <p>{item.followedBy}</p>
                            </div>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}

/** What a tier list is and how the order is made: every word in the page, folded away. */
export function TierListHubFolds({items}: {items: Array<{title: string; paragraphs: string[]; points?: string[]}>}) {
    return (
        <div className="max-w-3xl border-t border-white/10">
            {items.map((item) => (
                <details key={item.title} className="fold">
                    <summary><h2>{item.title}</h2></summary>
                    <div className="flex flex-col gap-3">
                        {item.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                        {item.points ? (
                            <ul className="flex list-disc flex-col gap-2 pl-5">
                                {item.points.map((point) => <li key={point}>{point}</li>)}
                            </ul>
                        ) : null}
                    </div>
                </details>
            ))}
        </div>
    );
}

export function TierListHubLanguageLinks({label, current}: {label: string; current: string}) {
    return (
        <nav aria-label={label} className="flex flex-wrap gap-x-5 gap-y-2 text-[0.9375rem] leading-6 text-ink-300">
            <span>{label}:</span>
            {TIER_LIST_HUB_LANGUAGE_LINKS.filter((item) => item.language !== current).map((item) => (
                <a key={item.language} href={item.href} hrefLang={item.language} lang={item.language} className="link">
                    {item.label}
                </a>
            ))}
        </nav>
    );
}
