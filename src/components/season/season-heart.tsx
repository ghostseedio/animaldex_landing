"use client";

/** "Get a heart · 5 Credits", or the sentence that stands where no more help. The same words and order as in the apps. */

import {useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {useSeason} from "@/components/season/season-known";
import {SECOND, SECOND_BUTTON, TYPE, type SeasonSay} from "@/components/season/season-parts";
import SeasonSign, {HEART} from "@/components/season/season-signs";
import {seasonBuyHeart} from "@/components/season/season-store";
import {useAppAddress} from "@/components/season/use-season-talk";
import {withNumber, type SeasonOffer} from "@/lib/season";

const SENTENCES = {full: "heartsFull", enough: "heartsEnough", final: "heartsFinal"} as const;

export default function SeasonHeartSale({offer, season, n, say: {words, locale}, onBought}: {
    offer: SeasonOffer; season: number; n: number; say: SeasonSay;
    /** The purchase was answered: the page is read again. */
    onBought: () => Promise<void>;
}) {
    const {page} = useSeason();
    const address = useAppAddress();
    const [busy, setBusy] = useState(false);
    /** What the last press came to, where it got no heart. */
    const [no, setNo] = useState<"credits" | "notNow" | null>(null);

    if (offer.reason) return <p className={`${TYPE.callout} ${SECOND}`} data-testid="season-heart-full">{words[SENTENCES[offer.reason]]}</p>;

    const buy = async () => {
        if (busy) return;
        setBusy(true);
        setNo(null);
        const answer = await seasonBuyHeart(season, n, offer.price);
        if (answer?.reason === "credits") setNo("credits");
        else if (!answer || answer.reason === "moment") setNo("notNow");
        if (answer && answer.reason !== "credits" && answer.reason !== "moment") await onBought();
        setBusy(false);
    };

    return (
        <div className="flex w-full max-w-[22rem] flex-col items-center gap-2">
            {/* (Nothing is for sale until the week's page is read: what a bought heart costs one must stand there first.) */}
            <button type="button" onClick={() => void buy()} disabled={busy || !page} aria-busy={busy} className={`${SECOND_BUTTON} disabled:opacity-60`} data-testid="season-heart">
                <SeasonSign name="heart" size={18} className={HEART} />{words.getHeart} · {withNumber(words.creditsCount, offer.price, locale)}
            </button>
            {page?.sale?.crownOnly ? <p className={`text-white ${TYPE.label}`} data-testid="season-heart-crown-only">{words.crownOnly}</p> : null}
            {no ? <p className={`text-white ${TYPE.callout}`} role="status" data-testid="season-heart-no">{no === "credits" ? words.moreCredits : words.notNow}</p> : null}
            {no === "credits" ? <Link href={address("/app/credits")} className="link py-1">{words.getCredits}</Link> : null}
            <p className={`${TYPE.label} ${SECOND}`}>{words.heartWeek}</p>
        </div>
    );
}
