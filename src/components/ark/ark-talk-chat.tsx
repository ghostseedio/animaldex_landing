"use client";

/**
 * A visitor's chat with another person's Ark animal: the site's own
 * conversation (`AskConversation`), about that one animal, or a calm card
 * when it is not talking (ark-talk-others DESIGN §3, §7.2). The dock, the
 * sheet and the app's Ark panel all draw this.
 */

import {useEffect, useMemo, useState} from "react";
import {usePathname, useRouter} from "next/navigation";
import AskConversation, {type AskConversationPage} from "@/components/ask-animaldex/ask-conversation";
import {useAskDrawerLabels} from "@/components/ask-animaldex/ask-labels-store";
import {useArkTalk} from "@/components/ark/use-ark-talk";
import type {ArkTalkTarget} from "@/components/ark/ark-talk-store";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";
import {trackEvent} from "@/lib/analytics";
import {arkTalkCard, ARK_TALK_VOICES_FLAG, type ArkTalkReason} from "@/lib/ark-talk";
import {askDeclaredSubject} from "@/lib/ask-animaldex/subject";
import type {TalkWords} from "@/lib/ask-animaldex/talk";
import {getLocalePath} from "@/lib/site";
import {getSpeciesImageRoute} from "@/lib/species-image-public";

function slugOf(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export default function ArkTalkChat({target, locale, onClose}: {target: ArkTalkTarget; locale: string; onClose: () => void}) {
    const router = useRouter();
    const pathname = usePathname() ?? "/ark";
    const labels = useAskDrawerLabels();
    const {answer, failed, reload} = useArkTalk(target.animalId, locale);
    const voices = useAppFeatureFlag(ARK_TALK_VOICES_FLAG);
    const [refused, setRefused] = useState<ArkTalkReason | null>(null);
    const open = answer?.open ?? null;
    const words = answer?.words ?? null;
    const name = open?.name || target.name;
    const slug = open?.modelSlug ?? target.modelSlug ?? slugOf(name);
    const reason = refused ?? open?.reason ?? null;
    const talking = Boolean(open) && !reason;

    useEffect(() => {
        if (!open) return;
        if (reason) trackEvent("ark_talk_blocked_reason", {reason, species_slug: slug});
        else trackEvent("ark_talk_open", {species_slug: slug});
    }, [open, reason, slug]);

    // Your own animal: your own chat with it.
    useEffect(() => {
        if (reason !== "mine") return;
        onClose();
        router.push(getLocalePath(locale, `/talk/${slug}`));
    }, [reason, slug, locale, router, onClose]);

    const page = useMemo<AskConversationPage | null>(() => (open && words && labels && talking ? {
        onMenu: onClose,
        // The Talk page's words go unused here: a visitor is offered no other animal and no sign-up line.
        words: (labels.talk ?? {}) as TalkWords,
        onAskAnother: () => undefined,
        initialQuestion: null,
        appHref: "/#download",
        subject: {
            subject: {
                ...askDeclaredSubject(`/talk/${slug}`, {scope: "species", slug, name, title: name}, null),
                ark: {animalId: open.animalId, speciesProfileId: open.speciesProfileId}
            },
            avatarUrl: getSpeciesImageRoute(slug),
            companionSpeciesProfileId: null
        },
        arkTalk: {open, words, voices, onUnavailable: setRefused}
    } : null), [open, words, labels, talking, voices, slug, name, onClose]);

    if (page && labels) return <AskConversation key={target.animalId} labels={labels} presentation="page" page={page} />;

    const card = open && words && reason ? arkTalkCard(reason, words, {name, hasSpeciesChat: Boolean(open.modelSlug ?? target.modelSlug), backInHours: open.backInHours}) : null;
    return (
        <div className="flex h-full min-h-0 w-full flex-col bg-canvas-950" data-testid="ark-talk-card">
            <header className="flex shrink-0 items-center gap-2.5 border-b border-white/10 px-4 py-3">
                <p className="min-w-0 flex-1 truncate text-[15px] font-semibold text-white">{name}</p>
                <button type="button" onClick={onClose} aria-label={words?.close ?? labels?.close} className="grid h-9 w-9 place-items-center text-ink-200 transition-colors hover:bg-white/8 hover:text-white">
                    <span aria-hidden="true">✕</span>
                </button>
            </header>
            <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center" aria-live="polite">
                <span aria-hidden="true" className="relative h-24 w-24">
                    {/* eslint-disable-next-line @next/next/no-img-element -- the artwork route redirects, which next/image refuses */}
                    <img src={getSpeciesImageRoute(slug)} alt="" className="h-24 w-24 object-contain" />
                </span>
                {card ? (
                    <>
                        <p className="max-w-[34ch] text-[15px] leading-6 text-ink-100">{card.text}</p>
                        {card.action ? (
                            <button
                                type="button"
                                onClick={() => {
                                    onClose();
                                    router.push(card.action!.kind === "signin"
                                        ? getLocalePath(locale, `/account?next=${encodeURIComponent(pathname)}`)
                                        : getLocalePath(locale, `/talk/${slug}`));
                                }}
                                className="bg-primary-400 px-4 py-2.5 text-sm font-bold text-canvas-950 transition-colors hover:bg-primary-300"
                            >
                                {card.action.label}
                            </button>
                        ) : null}
                    </>
                ) : failed || (open && !labels) ? (
                    <>
                        <p className="text-[15px] leading-6 text-ink-100">{words?.loadFailed ?? labels?.errorGeneric}</p>
                        <button type="button" onClick={reload} className="border border-white/15 px-4 py-2 text-sm font-semibold text-ink-100 hover:text-white">
                            {words?.tryAgain ?? labels?.tryAgain}
                        </button>
                    </>
                ) : (
                    <span aria-busy="true" className="flex gap-[5px]">
                        {[0, 1, 2].map((dot) => (
                            <span key={dot} className="ask-typing-dot h-[7px] w-[7px] bg-white/75" style={{animationDelay: `${dot * 150}ms`}} />
                        ))}
                    </span>
                )}
            </div>
        </div>
    );
}
