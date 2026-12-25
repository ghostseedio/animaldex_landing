import type {Metadata} from "next";
import Link from "next/link";
import {notFound} from "next/navigation";
import {readSharedOrderReplay} from "@/data/ark-order-replay";
import {localeConfig} from "@/i18n";
import {fillWords, orderReplayWords} from "@/ark-scene/replay-order/words";
import {getSpeciesArtworkUrl} from "@/data/species-artwork";
import {getOwnSpeciesArtworkResolver} from "@/data/species-artwork-index";
import {ARK_PATH, arkPageImage} from "@/lib/seo/ark-pages";
import {buildPageMetadata} from "@/lib/seo/page-metadata";
import {getLocalePath} from "@/lib/site";

/**
 * /ark/replay/<token> (lane R2; FLOWS.md §2.4 "Share"): a shared order replay as a link anyone can open. The player is
 * the replay page (`public/ark/replay.html`) in a frame; this page adds the words, the share preview (the species' art:
 * no server still while the render worker is off) and the way into the Ark. Species only: no owner, no animal name.
 * Not indexed. Not found when the share does not exist, expired, or the switch is off.
 *
 * Nothing here is in /ark's own bundle: its own route, server-rendered, and the player loads only in the frame.
 */

// (Built on its first request and kept 5 minutes, as /ark/overheard: the same for everyone, no session read.)
export const revalidate = 300;

export function generateStaticParams(): Array<{locale: string; token: string}> {
    return [];
}

type Props = {params: {locale: string; token: string}};

function pageLocale(locale: string) {
    return localeConfig.locales.includes(locale) ? locale : localeConfig.defaultLocale;
}

async function readShare(params: Props["params"]) {
    const locale = pageLocale(params.locale);
    const answer = await readSharedOrderReplay(params.token, locale, {shareOnly: true}).catch(() => null);
    if (!answer || !answer.ok) return null;
    const words = orderReplayWords(answer.words);
    const subject = answer.roster[0] ?? null;
    return {locale, answer, words, species: subject?.name ?? "", slug: subject?.model_slug ?? null};
}

export async function generateMetadata({params}: Props): Promise<Metadata> {
    const share = await readShare(params);
    if (!share) return {robots: {index: false, follow: false}};
    const drawing = share.slug ? (await getOwnSpeciesArtworkResolver())(share.slug) : null;
    return buildPageMetadata({
        locale: share.locale,
        path: `${ARK_PATH}/replay/${params.token}`,
        title: fillWords(share.words.pageTitle, {animal: share.species}),
        description: fillWords(share.words.pageDescription, {animal: share.species}),
        image: drawing ? getSpeciesArtworkUrl(share.slug ?? "", drawing) : arkPageImage(),
        imageAlt: share.species,
        noindex: true
    });
}

export default async function ArkReplayPage({params}: Props) {
    const share = await readShare(params);
    if (!share) notFound();
    const {locale, words, species} = share;
    const src = `/ark/replay.html?token=${encodeURIComponent(params.token.toLowerCase())}&lang=${encodeURIComponent(locale)}`;
    return (
        <main className="w-full bg-canvas-950 pb-16 text-ink-100">
            <header className="mx-auto w-full max-w-xl px-4 pb-4 pt-8">
                <h1 className="font-display text-3xl font-black leading-tight tracking-tight text-white">{fillWords(words.pageTitle, {animal: species})}</h1>
                <p className="mt-2 text-base leading-snug text-ink-200">{fillWords(words.pageDescription, {animal: species})}</p>
            </header>
            <div className="mx-auto w-full max-w-xl px-4">
                <iframe title={fillWords(words.frameTitle, {animal: species})} src={src} className="block aspect-[4/5] w-full border-0 bg-[#0e1f13]" allow="fullscreen" loading="eager" />
            </div>
            <p className="mx-auto w-full max-w-xl px-4 pt-6">
                <Link href={getLocalePath(locale, ARK_PATH)} className="font-bold text-primary-300 underline-offset-4 hover:underline">{words.pageCta}</Link>
            </p>
        </main>
    );
}
