import StoreLink from "@/components/store/store-link";
import {orderedStores, type AppStoreName, type StorePlacement} from "@/lib/store-links";

type InstallButtonsProps = {
    placement: StorePlacement;
    /** A fixed `utm_content` on both store links ("tierlist_strongest-animals"). */
    utmContent: string;
    /** GA4 `ui_source` of the click ("tierlist"). */
    uiSource: string;
    title: string;
    body?: string | null;
    labels: {appStore: string; googlePlay: string};
    /** Where on the page this block is, for GA (`position`): "top" or "after_first". */
    position?: string;
    className?: string;
};

const STORE_LABEL: Record<AppStoreName, keyof InstallButtonsProps["labels"]> = {
    app_store: "appStore",
    google_play: "googlePlay"
};

/**
 * The app offer. A phone sees one button, to its own store (`data-store` on the page, set before the first paint:
 * globals.css hides the other); a computer keeps both.
 */
export default function InstallButtons({placement, utmContent, uiSource, title, body = null, labels, position = "top", className = ""}: InstallButtonsProps) {
    return (
        <section
            aria-label={title}
            data-install-buttons={position}
            className={`box flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:p-5 ${className}`}
        >
            <div className="min-w-0">
                <p className="text-[1.25rem] font-semibold leading-tight text-white">{title}</p>
                {body ? <p className="mt-1 text-[0.9375rem] leading-6 text-ink-300">{body}</p> : null}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
                {orderedStores(null).map((store) => (
                    <StoreLink
                        key={store}
                        store={store}
                        placement={placement}
                        utmContent={utmContent}
                        uiSource={uiSource}
                        data-position={position}
                        data-store-only={store}
                        className="btn btn-main whitespace-nowrap"
                    >
                        {labels[STORE_LABEL[store]]}
                    </StoreLink>
                ))}
            </div>
        </section>
    );
}
