"use client";

import {useState} from "react";
import {useRouter} from "next/navigation";
import GuideAgentPanel, {GuideAgentEntry} from "@/components/wildlife-guides/guide-agent-panel";
import {AppPage, AppPageHeader} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import {OwnerShopGuides} from "@/app/[locale]/(composited)/u/[handle]/profile-shop-guides";
import Link from "@/app/[locale]/_components/link";
import {GUIDE_BAND, GuideBandHeader, GuideCoverTiles} from "@/components/wildlife-guides/guide-ui";
import type {ProfileShopLabels} from "@/app/[locale]/(composited)/u/[handle]/profile-shop-labels";
import type {GuideBought, GuideSeller, MyWildlifeGuides} from "@/lib/virtual-wildlife-guides";
import {APP_GUIDES_WORDS_EN, fillGuideWords, type AppGuidesWords} from "@/lib/app-guides-words";
import {PAGE_PROFILE_WORDS_EN, type PageProfileWords} from "@/lib/page-profile-words";

/** The author's name as buyers see it (lib guideAuthorName), with the fallback in the reader's words. */
function authorName(seller: GuideSeller | null | undefined, words: AppGuidesWords) {
    if (seller?.username?.trim()) return `@${seller.username.trim().replace(/^@/, "")}`;
    if (seller?.displayName?.trim()) return seller.displayName.trim();
    return words.anExplorer;
}

export default function GuidesListClient({initial, bought, labels, locale, guideSales, words = APP_GUIDES_WORDS_EN, profileWords = PAGE_PROFILE_WORDS_EN}: {initial: MyWildlifeGuides | null; bought: GuideBought[]; labels: ProfileShopLabels; locale: string; guideSales: boolean; words?: AppGuidesWords; profileWords?: PageProfileWords}) {
    /** iOS `ShopPresentation.guideEarnSteps`, in the reader's words. */
    const earnSteps = [
        {title: words.howStep1Title, detail: words.howStep1Detail},
        {title: words.howStep2Title, detail: words.howStep2Detail},
        {title: words.howStep3Title, detail: words.howStep3Detail},
        {title: words.howStep4Title, detail: words.howStep4Detail},
        {title: words.howStep5Title, detail: words.howStep5Detail}
    ];
    const router = useRouter();
    const [askOpen, setAskOpen] = useState(false);
    const hasGuides = (initial?.guides.length ?? 0) > 0;
    return (
        <AppPage narrow>
            <div className="px-[18px] pt-6">
                <AppPageHeader
                    eyebrow={words.shop}
                    title={words.title}
                    description={words.listDescription}
                />
                <p className="mt-3 text-[15px] leading-6 text-white/80" data-testid="guides-purpose">{words.purposeAuthorLine}</p>
            </div>
            <div className="flex flex-col">
                {hasGuides ? (
                    askOpen ? (
                        <GuideAgentPanel words={words} onChange={() => router.refresh()} onClose={() => setAskOpen(false)} />
                    ) : (
                        <GuideAgentEntry
                            title={words.askEditTitle}
                            detail={words.askEditDetail}
                            onOpen={() => setAskOpen(true)}
                        />
                    )
                ) : null}
                <OwnerShopGuides initial={initial} labels={labels} locale={locale} guideSales={guideSales} words={profileWords} />
                {bought.length > 0 ? (
                    <>
                        <GuideBandHeader title={words.boughtHeader} />
                        {bought.map((item) => (
                            <Link
                                key={item.purchaseId}
                                href={`/app/guides/bought/${item.guide.id}`}
                                className={`${GUIDE_BAND} flex items-start gap-3.5 px-[18px] py-3 transition hover:bg-[#262626]`}
                            >
                                <GuideCoverTiles media={item.guide.coverMedia} banner={item.guide.banner} size={64} />
                                <span className="min-w-0 flex-1">
                                    <span className="line-clamp-2 block text-sm font-semibold text-white">{item.guide.title}</span>
                                    <span className="mt-1 block truncate text-xs text-white/60">{item.guide.areaLabel}</span>
                                    {item.status === "refunded" ? (
                                        <span className="mt-1 block text-[10px] font-extrabold uppercase tracking-[0.06em] text-white/40">{words.refunded}</span>
                                    ) : item.seller ? (
                                        <span className="mt-1 block truncate text-[11px] font-semibold text-white/40">{fillGuideWords(words.byAuthor, {name: authorName(item.seller, words)})}</span>
                                    ) : null}
                                </span>
                            </Link>
                        ))}
                    </>
                ) : null}
                <GuideBandHeader title={words.howHeader} />
                {earnSteps.map((step, index) => (
                    <div key={index} className={`${GUIDE_BAND} flex items-start gap-3 px-[18px] py-3.5`}>
                        <span className="w-5 shrink-0 font-display text-sm font-bold tabular-nums text-white/40">{index + 1}</span>
                        <span className="min-w-0">
                            <span className="block text-sm font-semibold text-white">{step.title}</span>
                            <span className="mt-0.5 block text-xs leading-5 text-white/60">{step.detail}</span>
                        </span>
                    </div>
                ))}
            </div>
        </AppPage>
    );
}
