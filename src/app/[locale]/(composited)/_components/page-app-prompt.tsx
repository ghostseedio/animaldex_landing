"use client";

import {usePathname} from "next/navigation";
import type {ReactNode} from "react";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import {trackEvent} from "@/lib/analytics";
import {appPromptFor} from "@/lib/page-app-prompt";
import {storePlatformFromUserAgent} from "@/lib/store-platform";
import {storeLinkPage} from "@/lib/store-links";

/**
 * The quiet "Get the app" prompts around a page, on the pages real visitors land on
 * (lib/page-app-prompt lists them). The strip: one line under the header, phones
 * only, a link to the smart link (/get/site/strip, which sends the phone to its
 * own store, so no device guessing and no layout change after hydration). The
 * band: the two store buttons before the footer. The words are the header's own
 * "Get the app", already translated everywhere.
 *
 * One component around the page, not one before it and one after: the lists it is told of travel with every page, and
 * travelled twice.
 */
export default function PageAppPrompts({label, ownInstallSlugs, children}: {label: string; ownInstallSlugs: readonly string[]; children: ReactNode}) {
    const pathname = usePathname();
    const plan = appPromptFor(pathname, ownInstallSlugs);

    return (
        <>
            {plan?.strip ? <AppStrip label={label} section={plan.section} pathname={pathname} /> : null}
            {children}
            {plan?.band ? (
                <section aria-label={label} className="mx-auto w-full max-w-[88rem] px-4 pb-16 md:px-8 md:pb-20" data-app-prompt="band">
                    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-t border-white/10 pt-8">
                        <p className="text-[1.25rem] font-semibold text-white">{label}</p>
                        <StoreLinks className="!mt-0 !justify-start" />
                    </div>
                </section>
            ) : null}
        </>
    );
}

function AppStrip({label, section, pathname}: {label: string; section: string; pathname: string}) {
    return (
        <aside aria-label={label} className="-mt-8 mb-6 md:hidden" data-app-prompt="strip">
            <a
                href={`/get/site/strip?utm_campaign=${encodeURIComponent(section)}`}
                onClick={() => trackEvent("store_link_clicked", {
                    platform: {app_store: "ios", google_play: "android"}[storePlatformFromUserAgent(navigator.userAgent, navigator.maxTouchPoints) ?? "app_store"] ?? "ios",
                    placement: "page_strip",
                    ui_source: section,
                    page_path: storeLinkPage(pathname).slice(0, 300),
                    button: "strip"
                })}
                className="flex min-h-[3.25rem] items-center justify-between border-b border-white/10 bg-white/[0.04] px-4 py-1.5 text-[0.9375rem] font-semibold text-ink-100"
            >
                <span>AnimalDex</span>
                <span className="btn btn-sm btn-second">{label}</span>
            </a>
        </aside>
    );
}
