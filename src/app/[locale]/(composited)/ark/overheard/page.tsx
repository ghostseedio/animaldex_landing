import type {Metadata} from "next";
import Link from "next/link";
import {notFound} from "next/navigation";
import ArkSpeciesIcon from "@/app/[locale]/(composited)/ark/ark-species-icon";
import {ARK_PLACEHOLDER_ICON} from "@/ark-scene/placeholder-icon";
import ArkOverheardHear from "@/components/ark/ark-overheard-hear";
import {Breadcrumbs} from "@/components/seo/text-page";
import {arkDialogueWordsFor} from "@/data/ark-dialogues";
import {arkSwitchOn} from "@/data/ark-talk";
import {getSpeciesArtworkUrl} from "@/data/species-artwork";
import {getOwnSpeciesArtworkResolver} from "@/data/species-artwork-index";
import {localeConfig} from "@/i18n";
import {arkDialogueArtSlug, arkDialogueHeading, arkDialogueSpeakerNames, decodeArkDialogue, decodeArkDialogueList, type ArkDialogue} from "@/lib/ark-dialogue";
import {ARK_DIALOGUES_FLAG} from "@/lib/ark-talk";
import {ARK_PATH, arkPageImage} from "@/lib/seo/ark-pages";
import {buildPageMetadata} from "@/lib/seo/page-metadata";
import {getLocalePath} from "@/lib/site";
import {createSupabasePublicClient} from "@/lib/supabase/server";
import {getPageWords, word} from "@/loaders/page-words";

/**
 * /ark/overheard (ark-talk-others DESIGN §6, §7.2): the newest conversations
 * between Ark animals, as text anyone can read, each with "Hear it". The words
 * live on their own page; /ark stays visual. Not found while
 * `ark_animal_dialogues` is off.
 *
 * A public, indexable page: cached, built on its first request (never during
 * the build, which reads no database) and refreshed every 5 minutes.
 */

const PATH = `${ARK_PATH}/overheard`;
const COUNT = 12;

export const revalidate = 300;

export function generateStaticParams(): Array<{locale: string}> {
    return [];
}

type Props = {params: {locale: string}};

function pageLocale(locale: string) {
    return localeConfig.locales.includes(locale) ? locale : localeConfig.defaultLocale;
}

/** The newest conversations with every line: the same for every reader. */
async function readOverheard(): Promise<ArkDialogue[]> {
    const client = createSupabasePublicClient();
    if (!client) return [];
    const feed = await client.rpc("ark_dialogues_feed_v1", {p_limit: COUNT, p_before: null});
    if (feed.error) throw new Error(feed.error.message);
    const full = await Promise.all(decodeArkDialogueList(feed.data).map((one) => client.rpc("ark_dialogue_v1", {p_id: one.id})));
    return full.flatMap((answer) => decodeArkDialogue(answer.data) ?? []);
}

export async function generateMetadata({params}: Props): Promise<Metadata> {
    const locale = pageLocale(params.locale);
    const words = await arkDialogueWordsFor(locale);
    return buildPageMetadata({
        locale,
        path: PATH,
        title: words.metaTitle,
        description: words.metaDescription,
        image: arkPageImage(),
        imageAlt: words.title
    });
}

export default async function ArkOverheardPage({params}: Props) {
    if (!(await arkSwitchOn(ARK_DIALOGUES_FLAG))) notFound();
    const locale = pageLocale(params.locale);
    const [words, seo, dialogues, drawingOf] = await Promise.all([
        arkDialogueWordsFor(locale),
        getPageWords(locale, "seo"),
        readOverheard().catch(() => [] as ArkDialogue[]),
        getOwnSpeciesArtworkResolver()
    ]);
    /** The speaker's own drawing, or the generic figure: only a file the listing holds is asked for. */
    const iconOf = (species: string) => {
        const slug = arkDialogueArtSlug(species);
        const file = drawingOf(slug);
        return file ? getSpeciesArtworkUrl(slug, file) : ARK_PLACEHOLDER_ICON;
    };
    const crumbs = [
        {name: word(seo, "breadcrumbHome"), href: "/"},
        {name: word(seo, "breadcrumbArk"), href: ARK_PATH},
        {name: words.title, href: PATH}
    ];

    return (
        <div className="page flex flex-col gap-8 md:gap-10">
            <header className="page-head">
                <Breadcrumbs items={crumbs} label={word(seo, "breadcrumbLabel")} />
                <h1>{words.title}</h1>
                <p>{words.intro}</p>
            </header>
            {dialogues.length ? (
                <div className="max-w-3xl divide-y divide-white/10 border-y border-white/10">
                    {dialogues.map((dialogue) => {
                        const names = dialogue.speakers.map((speaker) => speaker.species);
                        const called = arkDialogueSpeakerNames(dialogue, words);
                        return (
                            <article key={dialogue.id} id={dialogue.id} className="scroll-mt-20 py-6">
                                <div className="flex items-center gap-3">
                                    <span aria-hidden="true" className="flex shrink-0 -space-x-2">
                                        {names.slice(0, 2).map((species, at) => (
                                            <span key={at} className={`h-11 w-11 rounded-full ${dialogue.speakers[at]?.who.mine ? "ring-2 ring-primary-300" : ""}`}>
                                                <ArkSpeciesIcon src={iconOf(species)} size={44} className="h-11 w-11 object-contain" />
                                            </span>
                                        ))}
                                    </span>
                                    <div className="min-w-0">
                                        <h2 className="part-title-sm">{arkDialogueHeading(dialogue, words)}</h2>
                                        <p className="label-sm">{dialogue.overheard ? words.labelOverheard : words.labelEvent}</p>
                                    </div>
                                </div>
                                <dl className="mt-4 space-y-2" lang="en">
                                    {dialogue.lines.map((line) => (
                                        <div key={line.n}>
                                            <dt className={`inline font-semibold ${line.speaker === "a" ? "text-primary-300" : "text-white"}`}>{called[line.speaker] ?? line.species}: </dt>
                                            <dd className="inline leading-7 text-ink-200">{line.text}</dd>
                                        </div>
                                    ))}
                                </dl>
                                {dialogue.lesson ? (
                                    <p className="mt-4 text-ink-200"><span className="font-semibold text-white">{words.lesson}: </span><span lang="en">{dialogue.lesson}</span></p>
                                ) : null}
                                {dialogue.voiceState !== "text_only" ? <ArkOverheardHear id={dialogue.id} locale={locale} words={words} voiced={dialogue.voiceState === "voiced"} /> : null}
                            </article>
                        );
                    })}
                </div>
            ) : <p className="text-ink-300">{words.empty}</p>}
            <Link href={getLocalePath(locale, ARK_PATH)} className="btn btn-second w-fit">{words.meet}</Link>
        </div>
    );
}
