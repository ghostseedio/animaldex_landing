import {redirect} from "next/navigation";
import ShopClient from "@/app/[locale]/(authenticated)/app/shop/shop-client";
import {PROFILE_SHOP_LABEL_KEYS} from "@/app/[locale]/(composited)/u/[handle]/profile-shop-labels";
import {getAuthenticatedAppContext} from "@/data/authenticated-app";
import {getMyWildlifeGuidePurchases, getMyWildlifeGuides} from "@/data/virtual-wildlife-guides";
import {getScopedTranslator} from "@/loaders/translation";
import {loadLocaleMessages} from "@/loaders/locale";
import {appGuidesWords} from "@/lib/app-guides-words";
import {appMarketWords} from "@/lib/app-market-words";
import {pageProfileWords} from "@/lib/page-profile-words";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {isAppFeatureOn} from "@/lib/app-feature-flags";
import {pageTitle} from "@/loaders/app-page-title";

export const dynamic = "force-dynamic";
export const generateMetadata = pageTitle("appGuides.s34ShopTitle");

/**
 * "Your shop & earnings" (C34-PROFILE, CONTRACT §4 + §9): the author's guides as one grouped list, then Earnings with
 * Available / Pending and ONE Withdraw, History and creator rewards. Reached from the own Profile's row; it is always
 * there, whatever `guide_sales` / `creator_earnings` say (with sales off nothing is for sale, and the list says so).
 */
export default async function ShopPage({params}: {params: {locale: string}}) {
    const context = await getAuthenticatedAppContext();
    if (!context) redirect(`/${params.locale}/account?next=${encodeURIComponent(`/${params.locale}/app/shop`)}`);
    const [mine, bought, t, flags, messages] = await Promise.all([
        getMyWildlifeGuides(),
        getMyWildlifeGuidePurchases(),
        getScopedTranslator(params.locale, "profile"),
        loadAppFeatureFlags().catch(() => ({})),
        loadLocaleMessages(params.locale).catch(() => null)
    ]);
    const labels = Object.fromEntries(PROFILE_SHOP_LABEL_KEYS.map((key) => [key, t(`shop.${key}`)]));
    return (
        <ShopClient
            initial={mine}
            bought={bought}
            labels={labels}
            locale={params.locale}
            guideSales={isAppFeatureOn(flags, "guide_sales")}
            words={appGuidesWords(messages?.appGuides)}
            marketWords={appMarketWords(messages?.appMarket)}
            profileWords={pageProfileWords(messages?.pageProfile)}
        />
    );
}
