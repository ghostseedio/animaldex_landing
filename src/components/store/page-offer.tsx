import InstallButtons from "@/components/store/install-buttons";
import {LIST_OFFER_STORES, LIST_OFFER_TITLE} from "@/lib/list-offer";
import type {StorePlacement} from "@/lib/store-links";

type PageOfferProps = {
    placement: StorePlacement;
    /** The button's name in Play's `utm_content` and the click event. */
    utmContent: string;
    uiSource: string;
    language?: string;
    className?: string;
};

/**
 * The one app offer of a page. The page itself names the campaign (lib/list-campaigns), so two pages never share one.
 * A language without its own words shows the app's name, never English words on a translated page.
 */
export default function PageOffer({placement, utmContent, uiSource, language = "en", className}: PageOfferProps) {
    return (
        <InstallButtons
            placement={placement}
            utmContent={utmContent}
            uiSource={uiSource}
            position="after_first"
            title={LIST_OFFER_TITLE[language] ?? "AnimalDex"}
            labels={LIST_OFFER_STORES}
            className={className}
        />
    );
}
