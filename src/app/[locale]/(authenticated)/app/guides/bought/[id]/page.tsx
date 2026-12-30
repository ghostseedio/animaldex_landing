import type {Metadata} from "next";
import {notFound, redirect} from "next/navigation";
import GuideDetail from "@/components/wildlife-guides/guide-detail";
import {getAuthenticatedAppContext} from "@/data/authenticated-app";
import {getBoughtWildlifeGuide} from "@/data/virtual-wildlife-guides";
import {isUuid} from "@/lib/virtual-wildlife-guides";
import {loadLocaleMessages} from "@/loaders/locale";
import {appGuidesWords} from "@/lib/app-guides-words";
import {readOnce, titleFromWords} from "@/loaders/app-page-title";

export const dynamic = "force-dynamic";

const readGuide = readOnce(getBoughtWildlifeGuide);

export async function generateMetadata({params}: {params: {locale: string; id: string}}): Promise<Metadata> {
    const guide = isUuid(params.id) ? await readGuide(params.id) : null;
    return guide?.title?.trim() ? {title: guide.title.trim()} : titleFromWords(params.locale, "appShell.guides");
}

/** A guide you bought: always readable, even after the author pauses it. */
export default async function BoughtGuidePage({params}: {params: {locale: string; id: string}}) {
    const context = await getAuthenticatedAppContext();
    if (!context) redirect(`/${params.locale}/account?next=${encodeURIComponent(`/${params.locale}/app/guides/bought/${params.id}`)}`);
    if (!isUuid(params.id)) notFound();
    const guide = await readGuide(params.id);
    if (!guide) notFound();
    const messages = await loadLocaleMessages(params.locale).catch(() => null);
    return <GuideDetail guide={guide} locale={params.locale} viewerLoaded words={appGuidesWords(messages?.appGuides)} />;
}
