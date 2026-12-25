import PageOffer from "@/components/store/page-offer";
import {tierListUtmContent} from "@/lib/tier-list-ask";

/** The app offer right under a list's #1 animal. */
export default function ListOffer({slug, language = "en", className}: {slug: string; language?: string; className?: string}) {
    return <PageOffer placement="tierlist" utmContent={tierListUtmContent(slug)} uiSource="list_offer" language={language} className={className} />;
}
