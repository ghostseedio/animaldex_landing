import {Metadata} from "next";
import {templateSafeTitle, withBrandSuffix} from "@/lib/brand-title";
import {Fragment} from "react";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import TextDiagramPanel from "@/app/[locale]/(composited)/_components/text-diagram-panel";
import InlineCopy from "@/app/[locale]/(composited)/_components/inline-copy";
import AnimalChatStill from "@/app/[locale]/(composited)/_components/animal-chat-still";
import {ArticleTocInline, ArticleTocRail} from "@/app/[locale]/(composited)/blog/_components/article-toc";
import {
    ADVICE_FATIGUE_PATH,
    ADVICE_FATIGUE_PUBLISHED,
    ADVICE_FATIGUE_UPDATED,
    adviceFatigueWordCount,
    getAdviceFatigueContent,
    type AdviceFatigueContent,
    type ArticleBlock
} from "@/data/advice-fatigue";
import {ownPowerLine, PERSPECTIVE_FLOW_WIDTHS, type PerspectiveFlow} from "@/data/animal-perspective";
import {TALK_HREF} from "@/data/public-navigation";
import {HOW_IT_WORKS_PATH} from "@/data/how-it-works";
import {localeConfig} from "@/i18n";
import {loadArkWeek} from "@/lib/ark-week/on";
import {flowTold} from "@/lib/ark-week/told";
import {arkWeekWordsOf} from "@/lib/ark-week/words";
import {getAbsoluteAssetUrl, getAbsoluteUrl, getLocalePath, getMetadataLocale, getSiteUrl} from "@/lib/site";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
import {ogImagePath, withOgCard} from "@/lib/og/og-image";
import {plainInlineText} from "@/lib/inline-markup";
import {drawFlow, drawGrid} from "@/lib/text-diagram";
import {getSpeciesArtworkUrl} from "@/lib/species-artwork";
import {loadLocaleMessages} from "@/loaders/locale";

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

type PageProps = {params: {locale: string}};

/** Widths of the advice paradox's three columns: about 72 characters across, which fits the reading column. */
const PARADOX_WIDTHS = [13, 22, 26];
const WORDS_PER_MINUTE = 230;

function pageLocale(locale: string) {
    return localeConfig.locales.includes(locale) ? locale : localeConfig.defaultLocale;
}

export async function generateMetadata({params}: PageProps): Promise<Metadata> {
    const locale = pageLocale(params.locale);
    const content = getAdviceFatigueContent(locale);
    const url = getLocalePath(locale, ADVICE_FATIGUE_PATH);

    return withOgCard({
        title: templateSafeTitle(content.metaTitle),
        description: content.metaDescription,
        keywords: content.keywords,
        alternates: {
            canonical: url,
            languages: localeConfig.locales.reduce((languages, item) => {
                languages[item] = getLocalePath(item, ADVICE_FATIGUE_PATH);
                return languages;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, ADVICE_FATIGUE_PATH)} as Record<string, string>),
            // The plain-text copy is English, so only the English page points at it.
            types: locale === localeConfig.defaultLocale ? markdownAlternateTypes(ADVICE_FATIGUE_PATH) : undefined
        },
        openGraph: {
            type: "article",
            locale: getMetadataLocale(locale),
            title: withBrandSuffix(content.metaTitle),
            description: content.metaDescription,
            url,
            siteName: "AnimalDex",
            publishedTime: ADVICE_FATIGUE_PUBLISHED,
            modifiedTime: ADVICE_FATIGUE_UPDATED,
            authors: [content.author],
            tags: content.keywords
        },
        twitter: {
            card: "summary_large_image",
            title: withBrandSuffix(content.metaTitle),
            description: content.metaDescription
        }
    }, content.metaTitle, "page", "advice-fatigue");
}

/** The references' look, said once on their list. */
const REFERENCES_LOOK = [
    "mt-5 flex flex-col border-t border-[color:var(--rule)] text-[15px] leading-relaxed text-[color:var(--text-200)]",
    "[&>li]:flex [&>li]:list-none [&>li]:scroll-mt-28 [&>li]:gap-4 [&>li]:border-b [&>li]:border-[color:var(--rule)] [&>li]:py-4 [&>li:target]:bg-[color:var(--paper-850)]",
    "[&_b]:w-5 [&_b]:shrink-0 [&_b]:font-normal [&_b]:tabular-nums [&_b]:text-[color:var(--text-300)] [&_div]:min-w-0",
    "[&_p]:mt-1 [&_p]:flex [&_p]:flex-wrap [&_p]:gap-x-4",
    "[&_a]:break-all [&_a]:py-1 [&_a]:text-[color:var(--text-100)] [&_a]:underline [&_a]:decoration-[color:var(--rule-strong)] [&_a]:underline-offset-4 [&_a:hover]:decoration-[color:var(--lime)]"
].join(" ");

function Stats({block}: {block: Extract<ArticleBlock, {kind: "stats"}>}) {
    return (
        <div className="!mt-8 border-y border-[color:var(--rule)] py-6">
            <dl className="grid grid-cols-3 gap-3 sm:gap-4">
                {block.items.map((item) => (
                    <div key={item.label} className="flex min-w-0 flex-col gap-1.5">
                        <dt className="order-2 text-[13px] leading-snug text-[color:var(--text-300)] sm:text-[15px]">{item.label}</dt>
                        <dd className="order-1 font-display text-3xl font-bold leading-none tracking-tight text-[color:var(--text-100)] sm:text-4xl md:text-5xl">{item.value}</dd>
                    </div>
                ))}
            </dl>
            <p className="mt-4 text-[13px] text-[color:var(--text-300)]">{block.source}</p>
        </div>
    );
}

function ParadoxPanel({content}: {content: AdviceFatigueContent}) {
    const {paradox} = content;
    return (
        <TextDiagramPanel
            title={paradox.title}
            lines={drawGrid({headers: paradox.headers, widths: PARADOX_WIDTHS, rows: paradox.rows})}
            label={paradox.label}
            caption={paradox.caption}
            equivalentLabel={paradox.tableLabel}
            className="!my-10"
        >
            <div className="overflow-x-auto">
                <table>
                    <caption className="sr-only">{paradox.title}</caption>
                    <thead>
                        <tr>
                            <th scope="col"><span className="sr-only">{paradox.aspectLabel}</span></th>
                            <th scope="col">{paradox.headers[1]}</th>
                            <th scope="col">{paradox.headers[2]}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {paradox.rows.map((row, index) => (
                            <tr key={index}>
                                <th scope="row">{row[0]}</th>
                                <td>{row[1]}</td>
                                <td>{row[2]}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </TextDiagramPanel>
    );
}

/** "1. Capture" is a list item's own number in the HTML list. */
function withoutNumber(title: string) {
    return title.replace(/^\d+\.\s*/, "");
}

function FlowPanel({flow, content}: {flow: PerspectiveFlow; content: AdviceFatigueContent}) {
    return (
        <TextDiagramPanel
            title={flow.title}
            lines={drawFlow({
                steps: flow.steps,
                width: PERSPECTIVE_FLOW_WIDTHS.step,
                branch: {...flow.branch, width: PERSPECTIVE_FLOW_WIDTHS.branch}
            })}
            label={content.flow.label}
            caption={content.flow.caption}
            equivalentLabel={content.flow.listLabel}
            className="!my-10"
        >
            <ol>
                {flow.steps.map((step, index) => (
                    <li key={index}><strong>{withoutNumber(step.title)}.</strong> {step.body}</li>
                ))}
            </ol>
            <p className="mt-4"><strong>{flow.branch.title}:</strong> {flow.branch.body}</p>
        </TextDiagramPanel>
    );
}

function WorkedExample({locale, content}: {locale: string; content: AdviceFatigueContent}) {
    const {example} = content;
    return (
        <figure className="wide !my-12 flex flex-col gap-4" aria-label={example.label}>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {example.animals.map((animal) => (
                    <AnimalChatStill
                        key={animal.slug}
                        label={`${animal.name}: ${animal.power}`}
                        youLabel={locale === "id" ? "Kamu:" : "You:"}
                        you={example.question}
                        animal={{
                            name: animal.name,
                            power: animal.power,
                            avatarUrl: getSpeciesArtworkUrl(animal.slug),
                            bubbles: animal.bubbles
                        }}
                        note={ownPowerLine(locale, animal.name)}
                        step={{label: example.stepLabel, text: animal.step, accept: example.accept, other: example.other}}
                    />
                ))}
            </div>
            <figcaption className="editorial-caption max-w-[60ch]">{example.caption}</figcaption>
        </figure>
    );
}

function Block({block, locale, content, flow}: {block: ArticleBlock; locale: string; content: AdviceFatigueContent; flow: PerspectiveFlow}) {
    switch (block.kind) {
        case "p":
            return <p><InlineCopy text={block.text} /></p>;
        case "h3":
            return <h3 id={block.id} className="scroll-mt-28">{block.text}</h3>;
        case "ul":
            return <ul>{block.items.map((item, index) => <li key={index}><InlineCopy text={item} /></li>)}</ul>;
        case "ol":
            return <ol>{block.items.map((item, index) => <li key={index}><InlineCopy text={item} /></li>)}</ol>;
        case "stats":
            return <Stats block={block} />;
        case "panel":
            return block.panel === "paradox" ? <ParadoxPanel content={content} /> : <FlowPanel flow={flow} content={content} />;
        case "example":
            return <WorkedExample locale={locale} content={content} />;
    }
}

export default async function AdviceFatiguePage({params}: PageProps) {
    const locale = pageLocale(params.locale);
    const content = getAdviceFatigueContent(locale);
    const pageUrl = getAbsoluteUrl(locale, ADVICE_FATIGUE_PATH);
    const siteUrl = getSiteUrl();
    const flow = flowTold(locale, await loadArkWeek() ? arkWeekWordsOf((await loadLocaleMessages(locale)).arkWeek) : null);
    const wordCount = adviceFatigueWordCount(content, flow);
    const minutes = Math.max(1, Math.round(wordCount / WORDS_PER_MINUTE));
    const tocItems = [
        ...content.sections.map((section) => ({id: section.id, title: section.title})),
        {id: "faq", title: content.faqTitle},
        {id: "references", title: content.referencesTitle}
    ];

    const articleSchema = {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: content.title,
        description: content.metaDescription,
        inLanguage: locale,
        url: pageUrl,
        mainEntityOfPage: {"@type": "WebPage", "@id": pageUrl},
        image: getAbsoluteAssetUrl(ogImagePath("page", "advice-fatigue")),
        datePublished: ADVICE_FATIGUE_PUBLISHED,
        dateModified: ADVICE_FATIGUE_UPDATED,
        author: {"@type": "Organization", name: content.author, url: siteUrl},
        publisher: {
            "@type": "Organization",
            name: "AnimalDex",
            url: siteUrl,
            logo: {"@type": "ImageObject", url: new URL("/images/logo.webp", siteUrl).toString()}
        },
        keywords: content.keywords.join(", "),
        wordCount,
        citation: content.references.map((reference) => ({
            "@type": "CreativeWork",
            name: reference.citation,
            url: reference.links[0].href
        }))
    };
    const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        inLanguage: locale,
        url: pageUrl,
        mainEntity: content.faq.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {"@type": "Answer", text: plainInlineText(item.answer)}
        }))
    };

    return (
        <article className="editorial page">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([articleSchema, faqSchema])}} />

            {/* The article look's dimmest grey is too dim for captions and the contents list: one step lighter here. */}
            <div className="lg:grid lg:grid-cols-[minmax(0,56rem)_14rem] lg:justify-between lg:gap-12">
                <div className="min-w-0">
                    {/* Masthead, as the blog's articles have it: the title is the strongest thing on the page. */}
                    <header className="max-w-[44rem]">
                        <div className="flex flex-col gap-6">
                            <nav className="text-sm text-[color:var(--text-300)]">
                                <Link href="/blog" className="inline-block py-1 hover:text-[color:var(--text-100)]">{content.backLabel}</Link>
                            </nav>
                            <p className="label-sm">{content.eyebrow}</p>
                            <h1 className="page-title max-w-[22ch]">
                                {content.title}
                            </h1>
                            <p className="max-w-[48ch] text-lg leading-[1.55] text-[color:var(--text-200)] [text-wrap:pretty] md:text-xl">{content.dek}</p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[color:var(--rule)] pt-5 text-[13px] text-[color:var(--text-300)]">
                                <span className="font-semibold text-[color:var(--text-100)]">{content.author}</span>
                                <span aria-hidden="true" className="text-[color:var(--rule-strong)]">·</span>
                                <time dateTime={ADVICE_FATIGUE_PUBLISHED}>{content.publishedLabel}</time>
                                <span aria-hidden="true" className="text-[color:var(--rule-strong)]">·</span>
                                <span>{content.readingLabel.replace("{minutes}", String(minutes))}</span>
                            </div>
                        </div>
                    </header>

                    <div className="max-w-[44rem]">
                        <div className="mt-8 flex flex-col md:mt-10">
                            <ArticleTocInline items={tocItems} label={content.contentsLabel} />
                        </div>
                    </div>

                    <div className="editorial-prose mt-10 md:mt-14 [&>:not(.wide)]:max-w-[44rem]">
                        {content.lead.map((paragraph, index) => (
                            <p key={index} className={index === 0 ? "text-[color:var(--text-100)] md:text-[1.3rem] md:leading-[1.7]" : undefined}>
                                <InlineCopy text={paragraph} />
                            </p>
                        ))}

                        {content.sections.map((section) => (
                            <Fragment key={section.id}>
                                <h2 id={section.id} className="scroll-mt-28">{section.title}</h2>
                                {section.blocks.map((block, index) => (
                                    <Block key={`${section.id}-${index}`} block={block} locale={locale} content={content} flow={flow} />
                                ))}
                            </Fragment>
                        ))}
                    </div>

                    <div id="faq" className="mt-16 max-w-[44rem] scroll-mt-28 md:mt-24">
                        <FaqList title={content.faqTitle} items={content.faq} />
                    </div>

                    <section id="references" className="mt-16 max-w-[44rem] scroll-mt-28 md:mt-20">
                        <div>
                            <h2 className="part-title">{content.referencesTitle}</h2>
                            <ol className={REFERENCES_LOOK}>
                                {content.references.map((reference, index) => (
                                    <li key={reference.id} id={reference.id}>
                                        <b aria-hidden="true">{String(index + 1).padStart(2, "0")}</b>
                                        <div>
                                            {reference.note ? `${reference.citation} ${reference.note}` : reference.citation}
                                            <p>{reference.links.map((link) => <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>)}</p>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </section>

                    {/* The close: Talk first, then how it works and the app. */}
                    <div className="mt-16 max-w-[44rem] md:mt-24">
                        <section>
                            <h2 className="part-title">{content.cta.title}</h2>
                            <p className="part-intro">{content.cta.body}</p>
                            <div className="mt-6 flex flex-wrap items-center gap-3">
                                <Link href={TALK_HREF} className="btn btn-main">{content.cta.primary}</Link>
                                <Link href={HOW_IT_WORKS_PATH} className="btn btn-second">{content.cta.secondary}</Link>
                            </div>
                            <StoreLinks variant="text" className="!mt-3 -ml-4 !justify-start" />
                        </section>
                    </div>
                </div>

                <aside className="hidden lg:block">
                    <ArticleTocRail items={tocItems} label={content.contentsLabel} />
                </aside>
            </div>
        </article>
    );
}
