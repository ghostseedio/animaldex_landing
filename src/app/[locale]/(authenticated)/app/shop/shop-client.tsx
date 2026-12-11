"use client";

import {EarningsClient} from "@/app/[locale]/(authenticated)/app/earnings/earnings-client";
import {OwnerShopGuides} from "@/app/[locale]/(composited)/u/[handle]/profile-shop-guides";
import type {ProfileShopLabels} from "@/app/[locale]/(composited)/u/[handle]/profile-shop-labels";
import {GuideCoverTiles} from "@/components/wildlife-guides/guide-ui";
import {GroupRows, GroupSection} from "@/components/ui/grouped-list";
import Link from "@/app/[locale]/_components/link";
import type {GuideBought, MyWildlifeGuides} from "@/lib/virtual-wildlife-guides";
import {APP_GUIDES_WORDS_EN, type AppGuidesWords} from "@/lib/app-guides-words";
import {APP_MARKET_WORDS_EN, type AppMarketWords} from "@/lib/app-market-words";
import {PAGE_PROFILE_WORDS_EN, type PageProfileWords} from "@/lib/page-profile-words";

/** "Your shop & earnings" (C34-PROFILE, CONTRACT §4): Your shop, then Earnings, then the guides you bought. */
export default function ShopClient({initial, bought, labels, locale, guideSales, words = APP_GUIDES_WORDS_EN, marketWords = APP_MARKET_WORDS_EN, profileWords = PAGE_PROFILE_WORDS_EN}: {
    initial: MyWildlifeGuides | null;
    bought: GuideBought[];
    labels: ProfileShopLabels;
    locale: string;
    guideSales: boolean;
    words?: AppGuidesWords;
    marketWords?: AppMarketWords;
    profileWords?: PageProfileWords;
}) {
    return (
        <div className="mx-auto flex w-full max-w-xl flex-col gap-6 pb-24 pt-6" data-testid="shop-page">
            <div className="px-5">
                <h1 className="font-display text-[30px] font-bold leading-tight text-white">{words.s34ShopTitle}</h1>
                <p className="mt-2 text-[15px] leading-6 text-white/70" data-testid="shop-purpose">{words.purposeAuthorLine}</p>
            </div>
            <OwnerShopGuides initial={initial} labels={labels} locale={locale} guideSales={guideSales} words={profileWords} shopWords={words} />
            <EarningsClient words={marketWords} variant="shop" shopWords={words} />
            {bought.length > 0 ? (
                <GroupSection title={words.s34Bought} testId="shop-bought">
                    <GroupRows inset={72}>
                        {bought.map((item) => (
                            <Link key={item.purchaseId} href={`/app/guides/bought/${item.guide.id}`} className="flex min-h-[60px] items-center gap-3 px-4 py-2 transition-colors hover:bg-white/[0.04]">
                                <span className="h-11 w-11 shrink-0 overflow-hidden rounded-panel"><GuideCoverTiles media={item.guide.coverMedia} banner={item.guide.banner} size={44} /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[16px] font-medium text-white">{item.guide.title}</span>
                                    <span className="mt-0.5 block truncate text-[13px] text-white/55">{item.status === "refunded" ? words.refunded : item.guide.areaLabel}</span>
                                </span>
                            </Link>
                        ))}
                    </GroupRows>
                </GroupSection>
            ) : null}
        </div>
    );
}
