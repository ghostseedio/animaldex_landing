import {AppPageHeader} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import pausedFeature from "@/app/[locale]/(authenticated)/app/_components/paused-feature";
import trainBackLink from "@/app/[locale]/(authenticated)/app/train/train-back-link";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {
    getTrainAnimalPacks,
    getTrainPackEligibleCaptures
} from "@/data/train-modules";
import {getScopedTranslator} from "@/loaders/translation";
import {loadLocaleMessages} from "@/loaders/locale";
import {isAppFeatureOn} from "@/lib/app-feature-flags";
import {appMarketWords} from "@/lib/app-market-words";
import PacksClient from "./packs-client";
import {pageTitle} from "@/loaders/app-page-title";

export const generateMetadata = pageTitle("appMarket.packsTitle");

export default async function PacksPage({params}: {params: {locale: string}}) {
    // Card packs paused (shared SPEC section 3.2, as `routeToCurrentUserPack` in the iPhone app): a link to one says so.
    if (!isAppFeatureOn(await loadAppFeatureFlags(), "card_packs")) return pausedFeature(params.locale, "appMarket.packsTitle");
    const [packs, eligibleCaptures, t, messages] = await Promise.all([
        getTrainAnimalPacks(),
        getTrainPackEligibleCaptures(),
        getScopedTranslator(params.locale, "battleTier"),
        loadLocaleMessages(params.locale).catch(() => null)
    ]);
    const words = appMarketWords(messages?.appMarket);

    return (
        <div className="space-y-8">
            <div>
                {await trainBackLink(params.locale, "/app/collection", "appShell.collection")}
                <div className="mt-5">
                    <AppPageHeader
                        eyebrow={words.packsEyebrow}
                        title={words.packsTitle}
                        description={words.packsDescription}
                    />
                </div>
            </div>

            <PacksClient initialPacks={packs} initialEligibleCaptures={eligibleCaptures} unratedLabel={t("unrated")} words={words} locale={params.locale} />
        </div>
    );
}
