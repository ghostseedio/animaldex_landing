"use client";

import {usePathname} from "next/navigation";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import {trackEvent} from "@/lib/analytics";
import {appPromptFor} from "@/lib/page-app-prompt";
import {storePlatformFromUserAgent} from "@/lib/store-platform";
import {storeLinkPage} from "@/lib/store-links";

/**
 * The quiet "Get the app" prompts on the pages real visitors land on
 * (lib/page-app-prompt lists them). `top`: one line under the header, phones
 * only, a link to the smart link (/get/site/strip, which sends the phone to its
 * own store, so no device guessing and no layout change after hydration).
 * `end`: the two store buttons before the footer. The words are the header's
 * own "Get the app", already translated everywhere.
 */
export default function PageAppPrompt({position, label, ownInstallSlugs}: {position: "top" | "end"; label: string; ownInstallSlugs: readonly string[]}) {
    const pathname = usePathname();
    const plan = appPromptFor(pathname, ownInstallSlugs);
    if (!plan) return null;

    if (position === "top") {
        if (!plan.strip) return null;
        return (
            <div className="-mt-4 mb-3 px-4 md:hidden" data-app-prompt="strip">
                <a
                    href={`/get/site/strip?utm_campaign=${encodeURIComponent(plan.section)}`}
                    onClick={() => trackEvent("store_link_clicked", {
                        platform: {app_store: "ios", google_play: "android"}[storePlatformFromUserAgent(navigator.userAgent, navigator.maxTouchPoints) ?? "app_store"] ?? "ios",
                        placement: "page_strip",
                        ui_source: plan.section,
                        page_path: storeLinkPage(pathname).slice(0, 300),
                        button: "strip"
                    })}
                    className="flex h-10 items-center justify-between rounded-full border border-line-100 px-4 font-sans text-[0.8125rem] font-semibold text-ink-100"
                >
                    <span>AnimalDex</span>
                    <span className="rounded-full bg-primary-400 px-3 py-1 text-canvas-950">{label}</span>
                </a>
            </div>
        );
    }

    if (!plan.band) return null;
    return (
        <section aria-label={label} className="mx-auto w-full max-w-3xl px-4 pb-12 pt-4 text-center" data-app-prompt="band">
            <p className="font-display text-xl font-bold text-white">{label}</p>
            <StoreLinks className="!mt-4" />
        </section>
    );
}
