import {loadLocaleMessages} from "@/loaders/locale";
import {appMarketWords} from "@/lib/app-market-words";
import {EarningsClient} from "./earnings-client";

export const dynamic = "force-dynamic";

export default async function EarningsPage({params}: {params: {locale: string}}) {
    const messages = await loadLocaleMessages(params.locale).catch(() => null);
    return <EarningsClient words={appMarketWords(messages?.appMarket)} />;
}
