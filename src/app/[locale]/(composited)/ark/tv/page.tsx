import type {Metadata} from "next";
import ArkTvLoader from "@/components/ark-tv/ark-tv-loader";
import {localeConfig} from "@/i18n";
import {arkDirection, arkLanguage} from "@/lib/ark-languages";
import {ARK_TV_PATH, arkTvPlayerWordsOf} from "@/lib/ark-tv";
import {arkPageImage} from "@/lib/seo/ark-pages";
import {buildPageMetadata} from "@/lib/seo/page-metadata";
import {getArkMessages} from "@/loaders/ark-words";

/**
 * /ark/tv (ARK-TV-APP, owner 2026-12-22: "yes add ark tv in the app too"): Ark TV, the real Ark's stories as a plain video,
 * light enough for a phone that struggles with the 3D Ark. The source is the server's config row (`ark_tv_config_v1()`, behind
 * the `ark_tv` switch and, while `ark_tv_testers_only` is on, the tester list), never code: with the switch off, or for a reader
 * it is not for, the page says Ark TV is not on right now. Works signed out when the server says it is on.
 *
 * Its own route and its own client chunk: nothing of the player is in /ark's JavaScript. Not in the sitemap and `noindex`
 * (a player page with no text of its own). `?lang=<app language>` reads it in any of the Ark's 45 languages, as /ark does.
 */

type Props = {params: {locale: string}; searchParams: {lang?: string}};

function pageLocale(locale: string) {
    return localeConfig.locales.includes(locale) ? locale : localeConfig.defaultLocale;
}

export async function generateMetadata({params, searchParams}: Props): Promise<Metadata> {
    const locale = pageLocale(params.locale);
    const {messages} = await getArkMessages(arkLanguage(searchParams.lang) ?? locale);
    const words = arkTvPlayerWordsOf(messages.ark);
    return buildPageMetadata({
        locale,
        path: ARK_TV_PATH,
        title: "Ark TV",
        description: `${words.tv.watch}. ${words.tv.subtitle}`,
        image: arkPageImage(),
        imageAlt: "Ark TV",
        noindex: true
    });
}

export default async function ArkTvPage({params, searchParams}: Props) {
    const locale = pageLocale(params.locale);
    const {language, messages} = await getArkMessages(arkLanguage(searchParams.lang) ?? locale);
    const words = arkTvPlayerWordsOf(messages.ark);
    return (
        <main className="w-full bg-canvas-950 pb-16 text-ink-100" dir={arkDirection(language)} lang={language}>
            <div className="mx-auto w-full max-w-5xl px-4 pt-6 md:px-8 md:pt-10">
                <h1 className="font-display text-3xl font-black leading-tight tracking-tight text-white md:text-4xl">Ark TV</h1>
                <p className="mb-5 mt-2 text-[16px] leading-6 text-ink-200">{words.tv.subtitle}</p>
                <ArkTvLoader words={words} />
            </div>
        </main>
    );
}
