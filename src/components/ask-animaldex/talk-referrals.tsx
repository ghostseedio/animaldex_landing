"use client";

/**
 * Whom the animal sent them on to (the new Talk, `talk-chat.ts`): up to two of their other animals under the reply, each with its face, its
 * name and why it knows this better, or one wild kind they can talk to. A tap opens that animal's own chat, where today's single
 * referral opens it too; a kind's opens the kind's public chat. Nothing beside it asks for a photo.
 */

import Link from "@/app/[locale]/_components/link";
import {AskAnimalFace} from "@/components/ask-animaldex/ask-messenger";
import {useChatCaptureId} from "@/components/companions/use-companions";
import {companionDisplayName, talkReferralHref, type AskCompanionReferral} from "@/lib/ask-animaldex/companion-loop";
import {getSpeciesImageRoute} from "@/lib/species-image-public";

export type TalkReferralWords = {
    /** "Talk to {name}". */
    talkTo: string;
    /** "{nickname} the {animal}". */
    displayName: string;
};

type OpenReferral = (referral: AskCompanionReferral) => boolean;

function TalkReferralRow({referral, words, onOpen}: {referral: AskCompanionReferral; words: TalkReferralWords; onOpen?: OpenReferral}) {
    // That animal's chat on the card you last talked through, else the one the server named.
    const captureId = useChatCaptureId(referral.wild ? null : referral.speciesProfileId, referral.captureId);
    const target = {...referral, captureId};
    const href = talkReferralHref(target);
    if (!href) return null;
    const slug = referral.slug ?? referral.talkSlug;
    return (
        <Link
            href={href}
            // At the Companions tab's root the chat switches in place; elsewhere, and for a wild kind, the link opens the chat.
            onClick={onOpen && !referral.wild ? (click: React.MouseEvent<HTMLAnchorElement>) => { if (onOpen(target)) click.preventDefault(); } : undefined}
            className="flex min-h-[52px] w-full max-w-[420px] items-center gap-2.5 rounded-chip bg-white/[0.05] px-3 py-2 text-start transition-colors hover:bg-white/10 active:bg-white/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-300"
            data-testid="talk-referral"
            data-wild={referral.wild ? "1" : undefined}
        >
            <AskAnimalFace url={slug ? getSpeciesImageRoute(slug) : null} size={36} />
            <span className="min-w-0 flex-1">
                <bdi className="block break-words text-[14px] font-semibold leading-5 text-white">
                    {words.talkTo.replace("{name}", companionDisplayName(referral.nickname, referral.animal, words.displayName))}
                </bdi>{" "}
                {referral.reason ? <bdi className="line-clamp-2 break-words text-[13px] leading-[18px] text-ink-300">{referral.reason}</bdi> : null}
            </span>
        </Link>
    );
}

export default function TalkReferrals({referrals, words, onOpen}: {referrals: readonly AskCompanionReferral[]; words: TalkReferralWords; onOpen?: OpenReferral}) {
    if (referrals.length === 0) return null;
    return (
        <div className="flex w-full flex-col items-start gap-1.5" data-testid="talk-referrals">
            {referrals.map((referral) => <TalkReferralRow key={referral.speciesProfileId} referral={referral} words={words} onOpen={onOpen} />)}
        </div>
    );
}
