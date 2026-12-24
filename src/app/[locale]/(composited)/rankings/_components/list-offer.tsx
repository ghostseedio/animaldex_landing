import InstallButtons from "@/components/store/install-buttons";
import {LIST_OFFER_STORES, LIST_OFFER_TITLE} from "@/lib/list-offer";
import {tierListUtmContent} from "@/lib/tier-list-ask";

/** The app offer right under a list's #1 animal. Nothing for a language it has no words in. */
export default function ListOffer({slug, language = "en", className}: {slug: string; language?: string; className?: string}) {
    const title = LIST_OFFER_TITLE[language];
    if (!title) return null;
    return (
        <InstallButtons
            placement="tierlist"
            utmContent={tierListUtmContent(slug)}
            uiSource="list_offer"
            position="after_first"
            title={title}
            labels={LIST_OFFER_STORES}
            className={className}
        />
    );
}
