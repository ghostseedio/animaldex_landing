import {notFound, redirect} from "next/navigation";
import GuideEditorClient from "@/app/[locale]/(authenticated)/app/guides/[id]/guide-editor-client";
import {getAuthenticatedAppContext} from "@/data/authenticated-app";
import {getMyWildlifeGuide} from "@/data/virtual-wildlife-guides";
import {isUuid} from "@/lib/virtual-wildlife-guides";
import {loadLocaleMessages} from "@/loaders/locale";
import {appGuidesWords} from "@/lib/app-guides-words";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {isAppFeatureOn} from "@/lib/app-feature-flags";

export const dynamic = "force-dynamic";

export default async function GuideEditorPage({params}: {params: {locale: string; id: string}}) {
    const context = await getAuthenticatedAppContext();
    if (!context) redirect(`/${params.locale}/account?next=${encodeURIComponent(`/${params.locale}/app/guides/${params.id}`)}`);
    if (!isUuid(params.id)) notFound();
    const guide = await getMyWildlifeGuide(params.id);
    if (!guide) notFound();
    const [messages, flags] = await Promise.all([loadLocaleMessages(params.locale).catch(() => null), loadAppFeatureFlags().catch(() => ({}))]);
    return <GuideEditorClient initial={guide} words={appGuidesWords(messages?.appGuides)} guideSales={isAppFeatureOn(flags, "guide_sales")} />;
}
