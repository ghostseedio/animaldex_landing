import {redirect} from "next/navigation";
import GuidesListClient from "@/app/[locale]/(authenticated)/app/guides/guides-list-client";
import {PROFILE_SHOP_LABEL_KEYS} from "@/app/[locale]/(composited)/u/[handle]/profile-shop-labels";
import {getAuthenticatedAppContext} from "@/data/authenticated-app";
import {getMyWildlifeGuidePurchases, getMyWildlifeGuides} from "@/data/virtual-wildlife-guides";
import {getScopedTranslator} from "@/loaders/translation";
import {loadLocaleMessages} from "@/loaders/locale";
import {appGuidesWords} from "@/lib/app-guides-words";
import {pageProfileWords} from "@/lib/page-profile-words";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {isAppFeatureOn} from "@/lib/app-feature-flags";
import {pageTitle} from "@/loaders/app-page-title";

export const dynamic = "force-dynamic";
export const generateMetadata = pageTitle("appShell.guides");

/** The author's virtual Wildlife Guides: every guide, the places growing into one, and sharing. */
export default async function GuidesPage({params}: {params: {locale: string}}) {
    const context = await getAuthenticatedAppContext();
    if (!context) redirect(`/${params.locale}/account?next=${encodeURIComponent(`/${params.locale}/app/guides`)}`);
    const [mine, bought, t, flags, messages] = await Promise.all([
        getMyWildlifeGuides(),
        getMyWildlifeGuidePurchases(),
        getScopedTranslator(params.locale, "profile"),
        loadAppFeatureFlags().catch(() => ({})),
        loadLocaleMessages(params.locale).catch(() => null)
    ]);
    const words = appGuidesWords(messages?.appGuides);
    const labels = Object.fromEntries(PROFILE_SHOP_LABEL_KEYS.map((key) => [key, t(`shop.${key}`)]));
    return <GuidesListClient initial={mine} bought={bought} labels={labels} locale={params.locale} guideSales={isAppFeatureOn(flags, "guide_sales")} words={words} profileWords={pageProfileWords(messages?.pageProfile)} />;
}
