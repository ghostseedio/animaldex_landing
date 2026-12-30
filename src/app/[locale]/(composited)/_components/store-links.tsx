"use client";

import {usePathname} from "next/navigation";
import StoreLink from "@/components/store/store-link";
import {pageStorePlacement, storeLinks, type StorePlacement} from "@/lib/store-links";

type StoreLinksProps = {
    className?: string;
    variant?: "button" | "text";
    /** Where these buttons are, for install attribution; by default the page's section (`page_animals`). */
    placement?: StorePlacement;
};

/**
 * The two stores. A phone sees its own alone (`data-store` on the page, set before the first paint: globals.css hides
 * the other), a computer sees both.
 */
export default function StoreLinks({className = "", variant = "button", placement}: StoreLinksProps) {
    const pathname = usePathname();
    const resolvedPlacement = placement ?? pageStorePlacement(pathname);

    return (
        <div className={`mt-8 flex flex-wrap justify-center gap-2 ${className}`}>
            {storeLinks.map((store) => (
                <StoreLink
                    key={store.store}
                    store={store.store}
                    placement={resolvedPlacement}
                    button={variant === "text" ? "text_link" : "button"}
                    data-store-only={store.store}
                    className={variant === "text" ? "btn btn-text underline decoration-white/30 underline-offset-[6px]" : "btn btn-main min-w-[10.5rem]"}
                >
                    {store.name}
                </StoreLink>
            ))}
        </div>
    );
}
