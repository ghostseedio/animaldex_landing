import InstagramImportClient from "./instagram-import-client";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {isAppFeatureOn} from "@/lib/app-feature-flags";
import {loadLocaleMessages} from "@/loaders/locale";
import {appImportWords} from "@/lib/app-import-words";
import pausedFeature from "@/app/[locale]/(authenticated)/app/_components/paused-feature";
import {pageTitle} from "@/loaders/app-page-title";

export const dynamic = "force-dynamic";
export const generateMetadata = pageTitle("appShell.instagram");

export default async function InstagramImportPage({params}: {params: {locale: string}}) {
    // Instagram import paused (shared SPEC section 3.2).
    if (!isAppFeatureOn(await loadAppFeatureFlags(), "instagram_import")) return pausedFeature(params.locale, "appShell.instagram");
    const messages = await loadLocaleMessages(params.locale).catch(() => null);
    return <InstagramImportClient words={appImportWords(messages?.appImport)} />;
}
