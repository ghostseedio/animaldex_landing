"use client";

/**
 * The chat with an Ark animal: the site's own conversation (`AskConversation`), about that one animal, or a calm card
 * when it is not talking (ark-talk-others DESIGN §3, §7.2). The panel on /ark (`ark-talk-panel.tsx`) and the app's Ark
 * panel both draw this.
 *
 * `inPlace` (the /ark panel): nothing leaves the Ark page. Your own animal, a herd, a reader the animals' own chats are
 * off for, and "talk to its kind instead" all answer here, as the species' public chat (`ArkKindChat`), in the same
 * panel; only signing in is a page of its own. Without it (the app's panel, already on a Talk page) those go to
 * `/talk/<species>` as before.
 */

import {useCallback, useEffect, useMemo, useState} from "react";
import {usePathname, useRouter} from "next/navigation";
import AskConversation, {type AskConversationPage} from "@/components/ask-animaldex/ask-conversation";
import {useAskDrawerLabels} from "@/components/ask-animaldex/ask-labels-store";
import {useArkTalk} from "@/components/ark/use-ark-talk";
import {loadArkTalkOn} from "@/components/ark/ark-talk-access";
import type {ArkTalkTarget} from "@/components/ark/ark-talk-store";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";
import {trackEvent} from "@/lib/analytics";
import {arkTalkCard, ARK_TALK_VOICES_FLAG, type ArkTalkReason} from "@/lib/ark-talk";
import {askDeclaredSubject} from "@/lib/ask-animaldex/subject";
import {talkWords, type TalkWords} from "@/lib/ask-animaldex/talk";
import {getLocalePath} from "@/lib/site";
import {getSpeciesImageRoute} from "@/lib/species-image-public";

function slugOf(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** The animal and its kind answer in the same panel: which one is asked is settled here, once, and shown by the chat below. */
export default function ArkTalkChat({target, locale, onClose, inPlace = false}: {target: ArkTalkTarget; locale: string; onClose: () => void; inPlace?: boolean}) {
    const [kindInstead, setKindInstead] = useState(false);
    const [animalsOn, setAnimalsOn] = useState<boolean | null>(null);
    const needsSwitch = inPlace && !target.kindOnly;
    useEffect(() => {
        if (!needsSwitch) return;
        let gone = false;
        void loadArkTalkOn().then((on) => {
            if (!gone) setAnimalsOn(on);
        });
        return () => {
            gone = true;
        };
    }, [needsSwitch]);
    const showKind = useCallback(() => setKindInstead(true), []);
    if (inPlace && (target.kindOnly || kindInstead || animalsOn === false)) return <ArkKindChat target={target} onClose={onClose} />;
    if (needsSwitch && animalsOn === null) return <ArkTalkWaiting onClose={onClose} />;
    return <ArkAnimalChat target={target} locale={locale} onClose={onClose} onKind={inPlace ? showKind : null} />;
}

/** The three typing dots, in the panel's own frame, with a way out: the chat is being got ready (a slow connection must not trap the panel). */
function ArkTalkWaiting({onClose}: {onClose: () => void}) {
    const labels = useAskDrawerLabels();
    return (
        <div className="flex h-full min-h-0 w-full flex-col bg-canvas-950" data-testid="ark-talk-waiting">
            <header className="flex shrink-0 items-center gap-2.5 border-b border-white/10 px-4 py-3">
                <button type="button" onClick={onClose} aria-label={labels?.close} className="-ml-1.5 grid h-9 w-9 place-items-center text-ink-200 transition-colors hover:bg-white/8 hover:text-white">
                    <span aria-hidden="true">✕</span>
                </button>
            </header>
            <div className="flex flex-1 items-center justify-center">
                <span aria-busy="true" className="flex gap-[5px]">
                    {[0, 1, 2].map((dot) => (
                        <span key={dot} className="ask-typing-dot h-[7px] w-[7px] bg-white/75" style={{animationDelay: `${dot * 150}ms`}} />
                    ))}
                </span>
            </div>
        </div>
    );
}

/**
 * The species' public chat, in the Ark's panel: the same conversation as the Talk page's (same thread, `/talk/<slug>`),
 * without the Talk page around it. A close control at every width; "Ask another animal" is left out, since another
 * animal is one tap on the Ark away.
 */
function ArkKindChat({target, onClose}: {target: ArkTalkTarget; onClose: () => void}) {
    const labels = useAskDrawerLabels();
    const slug = target.modelSlug ?? slugOf(target.name);
    const name = target.name;
    const page = useMemo<AskConversationPage | null>(() => (labels ? {
        onMenu: onClose,
        words: {...talkWords(undefined), ...(labels.talk ?? {}), askAnother: "", signUpForMore: ""} as TalkWords,
        onAskAnother: () => undefined,
        initialQuestion: null,
        appHref: "/#download",
        dockClose: {label: labels.close},
        subject: {
            subject: askDeclaredSubject(`/talk/${slug}`, {scope: "species", slug, name, title: name}, null),
            avatarUrl: getSpeciesImageRoute(slug),
            companionSpeciesProfileId: null
        }
    } : null), [labels, onClose, slug, name]);
    if (!labels || !page) return <ArkTalkWaiting onClose={onClose} />;
    return <AskConversation key={slug} labels={labels} presentation="page" page={page} />;
}

function ArkAnimalChat({target, locale, onClose, onKind}: {target: ArkTalkTarget; locale: string; onClose: () => void; onKind: (() => void) | null}) {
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

    // Your own animal: your own chat with it, in place on the Ark, else on its Talk page.
    useEffect(() => {
        if (reason !== "mine") return;
        if (onKind) {
            onKind();
            return;
        }
        onClose();
        router.push(getLocalePath(locale, `/talk/${slug}`));
    }, [reason, slug, locale, router, onClose, onKind]);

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
                                    // Its kind answers right here on the Ark; signing in is a page of its own.
                                    if (card.action!.kind === "species" && onKind) {
                                        onKind();
                                        return;
                                    }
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
