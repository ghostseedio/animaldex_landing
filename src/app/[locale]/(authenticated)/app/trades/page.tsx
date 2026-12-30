import {AppEmpty, AppMetric, AppPage, AppPageHeader} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import TradesClient from "@/app/[locale]/(authenticated)/app/trades/trades-client";
import {decorateCapture, getAuthenticatedAppContext, getAppCreditOffers, getAppDiscoverFeed, getAppProgression, getAppTrades} from "@/data/authenticated-app";
import {getUserCaptures} from "@/data/user-captures";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {isAppFeatureOn} from "@/lib/app-feature-flags";
import pausedFeature from "@/app/[locale]/(authenticated)/app/_components/paused-feature";
import {loadLocaleMessages} from "@/loaders/locale";
import {appMarketWords, fillAppMarketWords} from "@/lib/app-market-words";
import {pageTitle} from "@/loaders/app-page-title";

export const generateMetadata = pageTitle("appMarket.tradesTitle");

export default async function TradesPage({
    params,
    searchParams
}: {
    params: {locale: string};
    searchParams?: {theirCapture?: string};
}) {
    // Trades paused (shared SPEC section 3.2): the way in is hidden, a link here says so.
    if (!isAppFeatureOn(await loadAppFeatureFlags(), "trades")) return pausedFeature(params.locale, "appMarket.tradesTitle");
    const [context, progression, trades, creditOffers, rawCaptures, feed, messages] = await Promise.all([
        getAuthenticatedAppContext(),
        getAppProgression(),
        getAppTrades(),
        getAppCreditOffers(),
        getUserCaptures(2000),
        getAppDiscoverFeed(120),
        loadLocaleMessages(params.locale).catch(() => null)
    ]);
    const words = appMarketWords(messages?.appMarket);
    const captures = rawCaptures.map(decorateCapture);
    const pendingTrades = trades.filter((trade) => trade.status === "pending").length;
    const pendingCredits = creditOffers.filter((offer) => offer.status === "pending").length;
    const completedTrades = trades.filter((trade) => trade.status === "accepted").length;
    const completedCredits = creditOffers.filter((offer) => offer.status === "accepted").length;
    const publicCaptures = feed.filter((item) => item.ownerUserId !== context!.profile.id);
    const initialTheirCapture = searchParams?.theirCapture?.trim() || "";

    return (
        <AppPage>
            <AppPageHeader
                eyebrow={words.tradesEyebrow}
                title={words.tradesTitle}
                description={words.tradesDescription}
            />
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <AppMetric label={words.tradesPendingTrades} value={pendingTrades} accent="gold" />
                <AppMetric label={words.tradesPendingCredits} value={pendingCredits} accent="gold" />
                <AppMetric label={words.tradesCompleted} value={completedTrades + completedCredits} />
                <AppMetric label={words.tradesAccess} value={progression.tradeUnlocked ? words.tradesAccessOpen : words.tradesAccessLocked} accent="violet" />
            </section>
            {progression.tradeUnlocked ? (
                <TradesClient
                    trades={trades}
                    creditOffers={creditOffers}
                    userId={context!.profile.id}
                    captures={captures}
                    discover={publicCaptures}
                    locale={params.locale}
                    initialTheirCapture={initialTheirCapture}
                    words={words}
                />
            ) : (
                <AppEmpty
                    icon="trade"
                    title={words.tradesLockedTitle}
                    detail={fillAppMarketWords(words.tradesLockedDetail, {points: progression.tradeUnlockScore, now: progression.overallScore})}
                />
            )}
        </AppPage>
    );
}
