import Link from "@/app/[locale]/_components/link";
import SpeciesArtworkImage from "@/app/[locale]/(composited)/animals/species-artwork-image";
import SpeciesAskAnimalDex from "@/app/[locale]/(composited)/animals/[slug]/species-ask-animaldex";
import TalkLandingSwitch, {OpenChatLink} from "@/app/[locale]/talk/[slug]/talk-landing-switch";
import {AskSubjectBridge} from "@/components/ask-animaldex/ask-animaldex-provider";
import StoreLink from "@/components/store/store-link";
import {getSpeciesArtworkUrl} from "@/data/species-artwork";
import {hasExactSpeciesArtworkInSnapshot} from "@/data/species-artwork-index";
import type {TalkLandingPage} from "@/data/talk-landing-pages";
import {getScopedTranslator} from "@/loaders/translation";
import {optimizedImageUrl} from "@/lib/optimized-image-url";
import {breadcrumbJsonLd, jsonLdHtml, webPageJsonLd, type JsonLd} from "@/lib/seo/structured-data";
import {ogImagePath} from "@/lib/og/og-image";
import {getSpeciesImageRoute} from "@/lib/species-image-public";
import {TALK_LANDING_WORDS} from "@/lib/talk-landing";

/**
 * The indexable /talk/<slug> page (CC 5), signed out: "Talk to a Cheetah",
 * the field guide's own opening line, one sample exchange quoted from the
 * field guide, the species page's Ask entry (its chips are the three
 * questions; the drawer it opens meters the daily limits), the artwork, the
 * store buttons and the way to the species page. Every fact is a field of
 * the species snapshot, named in `talkLandingFieldSources`; nothing here is
 * written about the animal. English only, like its facts.
 */
export default async function TalkLanding({page, locale}: {page: TalkLandingPage; locale: string}) {
    const [t, askT] = await Promise.all([getScopedTranslator(locale, "animals"), getScopedTranslator(locale, "askAnimalDex")]);
    const words = TALK_LANDING_WORDS;
    const path = `/talk/${page.slug}`;
    const face = getSpeciesImageRoute(page.slug);
    const schema: JsonLd[] = [
        webPageJsonLd({
            locale: "en",
            path,
            name: page.title,
            description: page.description,
            image: ogImagePath("talk", page.slug),
            dateModified: page.updatedAt
        }),
        breadcrumbJsonLd("en", [{name: "AnimalDex", path: "/"}, {name: "Talk", path: "/talk"}, {name: page.heading, path}])
    ];
    // FAQ only where the three questions have real answers from the catalogue's field guide (talkLandingFaq).
    if (page.faq) {
        schema.push({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: page.faq.map((item) => ({
                "@type": "Question",
                name: item.question,
                acceptedAnswer: {"@type": "Answer", text: item.answer}
            }))
        });
    }
    const fieldGuideOf = words.fieldGuideOf.replace("{animal}", page.name);

    return (
        <TalkLandingSwitch slug={page.slug} name={page.name} power={page.power?.name ?? null} locale={locale} aiTagLabel={askT("aiTagLabel")}>
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: jsonLdHtml(schema)}} />
            {/* Tells the site-wide assistant which animal this page is about: the Ask entry below opens its chat. */}
            <AskSubjectBridge scope="species" slug={page.slug} name={page.name} title={page.name} summary={page.opening.text} avatarUrl={face} />
            <article className="mx-auto flex w-full max-w-[760px] flex-col gap-10 px-4 pb-16 pt-6 md:pt-10">
                <header className="flex flex-col gap-6 md:flex-row md:items-start md:gap-8">
                    <SpeciesArtworkImage
                        slug={page.slug}
                        // The page's largest picture: from this site when the committed listing has the file, without the
                        // route's redirect and a second server to connect to.
                        src={hasExactSpeciesArtworkInSnapshot(page.slug) ? optimizedImageUrl(getSpeciesArtworkUrl(page.slug, `${page.slug}.webp`), 640) : undefined}
                        alt={page.imageAlt}
                        priority
                        fit="padded"
                        sizes="(min-width: 768px) 220px, 60vw"
                        className="mx-auto aspect-square w-[60vw] max-w-[220px] shrink-0 rounded-control md:mx-0 md:w-[220px]"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-3">
                        <h1 className="page-title">{page.heading}</h1>
                        <p className="text-[1.0625rem] leading-7 text-ink-200">
                            {page.power ? <span className="font-semibold text-primary-300">{page.power.name}. </span> : null}
                            {words.answersAsItself}
                        </p>
                        {/*
                          The opening line. No catalogue snapshot carries a greeting (2026-11-13), so this is
                          the first field-guide fact, as a neutral intro, never put in the animal's mouth
                          (talkLandingOpening); the field is page.opening.field.
                        */}
                        <blockquote className="border-l-2 border-white/20 pl-4">
                            <p className="label-sm">
                                {page.opening.kind === "greeting" ? page.name : words.fromFieldGuide}
                            </p>
                            <p className="mt-1 text-base leading-7 text-ink-100">{page.opening.text}</p>
                        </blockquote>
                        <div className="flex flex-wrap gap-3 pt-2 [&>*]:grow sm:[&>*]:grow-0">
                            <OpenChatLink href={`${path}?chat=1`}>{words.openChat}</OpenChatLink>
                            <Link href={page.speciesPath} className="btn btn-second">{words.readGuide.replace("{animal}", page.name)}</Link>
                        </div>
                    </div>
                </header>

                {page.exchange ? (
                    <section aria-labelledby="talk-sample" className="flex flex-col gap-3">
                        <h2 id="talk-sample" className="part-title-sm">{words.sampleExchange}</h2>
                        <p className="leading-7 text-ink-300">{words.sampleExchangeHint.replace("{animal}", page.name)}</p>
                        {/* The reply is the field guide's own text, verbatim: page.exchange.field names the column. */}
                        <div className="flex flex-col gap-2">
                            <div className="flex justify-end pl-[18%]">
                                <p className="max-w-full rounded-bubble bg-primary-400 px-3.5 py-2.5 leading-6 text-[#07100B]" aria-label={`${words.you}: ${page.exchange.prompt}`}>
                                    {page.exchange.prompt}
                                </p>
                            </div>
                            <div className="flex justify-start pr-[12%]">
                                <div className="max-w-full rounded-bubble bg-white/[0.08] px-3.5 py-2.5">
                                    <p className="label-sm">
                                        {fieldGuideOf} · {page.exchange.topic}
                                    </p>
                                    <p className="mt-1 leading-6 text-ink-100">{page.exchange.answer}</p>
                                </div>
                            </div>
                        </div>
                    </section>
                ) : null}

                {/*
                  The species page's Ask entry, as it is today: its chips are the three field-guide
                  questions and the animal's lesson in simple words; the conversation it opens is the site-wide drawer, which meters the daily
                  limits (SPECIES_ASK_DAILY_LIMITS) and shows the sign-in prompt at the limit.
                  TODO(CC 2): once the inline Ask box and the "limit reached" panel land, mount them
                  here in place of the hand-off and wire the panel's store button to this page.
                */}
                <SpeciesAskAnimalDex
                    slug={page.slug}
                    animalName={page.name}
                    suggestions={[...page.questions.map((item) => item.prompt), words.lessonSimply].map((prompt) => ({label: prompt, prompt}))}
                    labels={{
                        title: t("askTitle"),
                        description: t("askDescription"),
                        placeholder: t("askPlaceholder"),
                        submit: t("askSubmit"),
                        noscript: t("askNoscript"),
                        layers: {
                            biology: {title: t("askLayerBiology"), caption: t("askLayerBiologyCaption")},
                            why: {title: t("askLayerWhy"), caption: t("askLayerWhyCaption")},
                            lesson: {title: t("askLayerLesson"), caption: t("askLayerLessonCaption")},
                            symbolism: {title: t("askLayerSymbolism"), caption: t("askLayerSymbolismCaption")}
                        }
                    }}
                />

                {page.questions.length > 0 ? (
                    <section aria-labelledby="talk-questions" className="flex flex-col gap-4">
                        <h2 id="talk-questions" className="part-title-sm">{words.questions.replace("{animal}", page.name)}</h2>
                        {/* Each answer is the field guide's own line (item.field). The FAQ JSON-LD above lists exactly these when all three are catalogue fields. */}
                        <dl className="flex flex-col divide-y divide-white/10 border-y border-white/10">
                            {page.questions.map((item) => (
                                <div key={item.field + item.prompt} className="flex flex-col gap-1 py-4">
                                    <dt className="text-[1.0625rem] font-semibold text-white">{item.question}</dt>
                                    <dd className="leading-7 text-ink-200">{item.answer}</dd>
                                    <dd className="label-sm">{fieldGuideOf} · {item.topic}</dd>
                                </div>
                            ))}
                        </dl>
                    </section>
                ) : null}

                <section aria-labelledby="talk-app" className="flex flex-col gap-2">
                    <h2 id="talk-app" className="part-title-sm">{words.getApp.replace("{animal}", page.name)}</h2>
                    <p className="leading-7 text-ink-300">{words.getAppHint}</p>
                    {/*
                      StoreLink as it is today: placement "page_talk" (the campaign), and the page path as
                      utm_content on click. TODO(CC 3): once buildStoreUrl lands in src/lib/store-links.ts,
                      build these hrefs with utm_content=talk_<slug> instead.
                    */}
                    {/* A phone sees the button to its own store (`data-store-only`, globals.css). */}
                    <div className="flex flex-wrap gap-3 pt-2">
                        <StoreLink store="app_store" placement="page_talk" data-store-only="app_store" className="btn btn-second">{words.appStore}</StoreLink>
                        <StoreLink store="google_play" placement="page_talk" data-store-only="google_play" className="btn btn-second">{words.googlePlay}</StoreLink>
                    </div>
                </section>

                <footer className="flex flex-col gap-2">
                    <p className="text-center text-[0.8125rem] leading-5 text-ink-400">
                        {askT("disclaimer")}{" "}
                        <Link href="/legal/ai-and-safety" className="underline underline-offset-2 hover:text-white">{askT("aiSafetyLink")}</Link>
                    </p>
                </footer>
            </article>
        </TalkLandingSwitch>
    );
}
