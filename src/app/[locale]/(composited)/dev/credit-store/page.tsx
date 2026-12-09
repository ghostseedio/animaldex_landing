import type {Metadata} from "next";
import {notFound} from "next/navigation";
import CreditsClient from "@/app/[locale]/(authenticated)/app/credits/credits-client";
import {AppCreditsProvider} from "@/app/[locale]/(authenticated)/app/_components/app-credits";
import {WebStoreAvailabilityProvider} from "@/app/[locale]/(authenticated)/app/_components/web-store-availability";
import {getCreditsWords} from "@/loaders/credits-words";
import {getScopedTranslator} from "@/loaders/translation";

/**
 * DEV ONLY: the Credit store (`/app/credits`) without a signed-in session, every product on sale and the catalog's
 * prices. Pro or not comes from `/api/app/billing/status` (the shot script mocks it). 404s in production.
 */

export const metadata: Metadata = {title: "Credit store preview", robots: {index: false, follow: false}};

export default async function CreditStorePreviewPage({params}: {params: {locale: string}}) {
    if (process.env.NODE_ENV === "production") notFound();
    const [words, t] = await Promise.all([getCreditsWords(params.locale), getScopedTranslator(params.locale, "appCredits")]);
    return (
        <AppCreditsProvider initialBalance={12}>
            <WebStoreAvailabilityProvider availability={{purchase_25: true, purchase_100: true, pro_upgrade: true, pro_annual: true}}>
                <div className="mx-auto max-w-3xl px-4 py-6">
                    <CreditsClient
                        words={words}
                        packDetails={{purchase_25: t("packDetail25"), purchase_100: t("packDetail100")}}
                        account={{email: "preview@example.com", provider: null}}
                    />
                </div>
            </WebStoreAvailabilityProvider>
        </AppCreditsProvider>
    );
}
