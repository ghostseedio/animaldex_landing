import {AppPageHeader} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import TrainBackLink from "@/app/[locale]/(authenticated)/app/train/train-back-link";
import {
    getTrainAnimalPacks,
    getTrainPackEligibleCaptures
} from "@/data/train-modules";
import {getScopedTranslator} from "@/loaders/translation";
import {loadLocaleMessages} from "@/loaders/locale";
import {appMarketWords} from "@/lib/app-market-words";
import PacksClient from "./packs-client";

export default async function PacksPage({params}: {params: {locale: string}}) {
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
                <TrainBackLink />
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
