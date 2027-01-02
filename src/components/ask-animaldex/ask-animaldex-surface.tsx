"use client";

/**
 * The floating "Talk to…" pill, and the conversation it opens.
 *
 * One concept (DECISIONS §8, 2026-11-01): the generic "Ask AnimalDex"
 * assistant is retired from public pages.
 * - A species page keeps its animal's pill, "Talk to the {animal}", which
 *   opens the drawer. A page may give the pill its own words and question: on
 *   a lesson page the animal's says "Summarise this".
 * - Elsewhere, only where the header hides its own Talk button (below
 *   1280 px), a "Talk to an animal" pill links to /talk, once the hero has
 *   scrolled away.
 * - Either pill appears once the first screen has scrolled away (the hero
 *   carries its own Talk button; a page with its own words for the pill has no
 *   other, so there it shows at once), and steps aside whenever it would sit
 *   over something tappable, so it never covers a link, a button or a field.
 *
 * Mounted once for the whole site. The panel itself is loaded on demand, so a
 * reader who never opens it never downloads the markdown renderer, the visual
 * mediums or the chart — this sits on every page, including the SEO ones.
 *
 * It also answers the `animaldex:ask` event that species pages already
 * dispatch, which is how an inline "Why?" link anywhere on a page starts a real
 * conversation without that page knowing anything about this component.
 */

import {startTransition, useCallback, useEffect, useRef, useState, type ReactNode} from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import {useAskAnimalDex} from "@/components/ask-animaldex/ask-animaldex-provider";
import {loadAskDrawerLabels, useAskDrawerLabels} from "@/components/ask-animaldex/ask-labels-store";
import {closeArkTalk, useArkTalkTarget} from "@/components/ark/ark-talk-store";
import {useAwareActive} from "@/components/ark/ark-aware-store";
import SurfaceBoundary from "@/components/error-boundary";
import {prefetchAskContextFor} from "@/components/ask-animaldex/ask-context-prefetch";
import {callAfterSignIn} from "@/lib/ask-animaldex/call-after-sign-in";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {SPECIES_ASK_EVENT} from "@/lib/ask-animaldex/events";
import type {AskSubject} from "@/lib/ask-animaldex/subject";
import {onIdle} from "@/lib/on-idle";
import type {AskLauncherWords} from "@/loaders/ask-labels";

// While the panel's code loads, its frame with the animal's header, never an
// empty screen (newcomer UX vet, 2026-10-30, P0-2).
/** A chat with another person's Ark animal (`ark_talk_others`), only once someone starts one. */
const ArkTalkHost = dynamic(() => import("@/components/ark/ark-talk-host"), {ssr: false});
/** ARK-AWARE (the apps' lane ARK-AWARE): the person's own animal speaks up while they are present with it; only loaded while they are. */
const ArkAwareHost = dynamic(() => import("@/components/ark/ark-aware-host"), {ssr: false});
const AskDrawer = dynamic(() => import("@/components/ask-animaldex/ask-drawer"), {ssr: false, loading: () => <AskDrawerShell />});

/**
 * The drawer's frame as it opens: the animal's face and name in the header
 * and on its card, and the animal typing, until the conversation itself has
 * loaded. Kept to the provider's subject, so this stays small on every page.
 */
function AskDrawerShell() {
    const {subject, avatarUrl, close} = useAskAnimalDex();
    const name = subject.scope === "species" ? subject.name : null;
    const face = (size: number) => (
        <span className="relative shrink-0 overflow-hidden rounded-full bg-white/[0.06]" style={{width: size, height: size}}>
            {avatarUrl && name ? <Image src={avatarUrl} unoptimized alt="" fill sizes={`${size}px`} className="object-contain p-[8%]" /> : null}
        </span>
    );
    return (
        <>
            <button type="button" aria-hidden="true" tabIndex={-1} onClick={close} className="fixed inset-0 z-[60] bg-canvas-950/60 backdrop-blur-[2px] lg:hidden" />
            <div
                role="dialog"
                aria-modal="false"
                aria-busy="true"
                aria-label={name ?? undefined}
                className="ask-panel fixed inset-x-0 bottom-0 z-[61] flex h-[85vh] flex-col border-t border-white/12 bg-canvas-950 shadow-[0_-12px_40px_rgba(0,0,0,0.5)] lg:inset-y-0 lg:left-auto lg:right-0 lg:h-auto lg:w-[26rem] lg:border-l lg:border-t-0 lg:shadow-[-12px_0_40px_rgba(0,0,0,0.45)]"
                data-testid="ask-drawer-shell"
            >
                <header className="flex shrink-0 items-center gap-2.5 border-b border-white/10 px-4 pb-3 pt-4 lg:pt-3">
                    {face(32)}
                    <p className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{name}</p>
                </header>
                <div className="flex flex-1 flex-col items-center px-6 pt-10 text-center">
                    {name ? (
                        <>
                            {face(96)}
                            <p className="mt-3 font-display text-2xl font-bold leading-8 text-white">{name}</p>
                        </>
                    ) : null}
                    <span aria-hidden="true" className="mt-8 flex gap-[5px]">
                        {[0, 1, 2].map((dot) => (
                            <span key={dot} className="ask-typing-dot h-[7px] w-[7px] rounded-full bg-white/75" style={{animationDelay: `${dot * 150}ms`}} />
                        ))}
                    </span>
                </div>
            </div>
        </>
    );
}

/** What a person can tap: a pill resting over any of these would hide it. */
const TAPPABLE = "a[href], button, input, select, textarea, summary, label, video[controls], [role='button'], [role='link'], [role='tab'], [tabindex]:not([tabindex='-1'])";

/** Pages where a floating pill would compete with the page's own task. */
const QUIET_PATHS = [/^\/account(\/|$)/, /^\/checkout(\/|$)/, /^\/billing(\/|$)/, /^\/legal(\/|$)/, /^\/admin(\/|$)/];

/**
 * Whether a pill at `rect` would rest over tappable content. Samples a grid
 * of points across the pill and asks what lies beneath, ignoring the pill.
 */
function coversTappable(pill: HTMLElement): boolean {
    const rect = pill.getBoundingClientRect();
    if (rect.width === 0) return false;
    const inset = 4;
    const xs = [rect.left + inset, rect.left + rect.width / 2, rect.right - inset];
    const ys = [rect.top + inset, rect.top + rect.height / 2, rect.bottom - inset];
    for (const x of xs) {
        for (const y of ys) {
            for (const element of document.elementsFromPoint(x, y)) {
                if (element === pill || pill.contains(element)) continue;
                if (element.closest(TAPPABLE)) return true;
            }
        }
    }
    return false;
}

/**
 * Shown or hidden, for a pill that must never cover tappable content: checked
 * when scrolling settles, on resize and when focus moves; `afterHero` holds it
 * back until the first screen has scrolled away.
 */
function usePillPlacement(enabled: boolean, afterHero: boolean) {
    const ref = useRef<HTMLElement | null>(null);
    const [shown, setShown] = useState(false);
    const evaluate = useCallback(() => {
        const pill = ref.current;
        if (!pill) return;
        const active = document.activeElement;
        const typing = active instanceof HTMLElement && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
        const pastHero = !afterHero || window.scrollY > window.innerHeight * 0.75;
        setShown(pastHero && !typing && !coversTappable(pill));
    }, [afterHero]);

    useEffect(() => {
        if (!enabled) return;
        let timer = 0;
        const settle = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(evaluate, 140);
        };
        evaluate();
        // Content that loads in after the first paint (images, embeds) moves things under the pill.
        const late = window.setTimeout(evaluate, 1200);
        window.addEventListener("scroll", settle, {passive: true});
        window.addEventListener("resize", settle);
        document.addEventListener("focusin", settle);
        document.addEventListener("focusout", settle);
        return () => {
            window.clearTimeout(timer);
            window.clearTimeout(late);
            window.removeEventListener("scroll", settle);
            window.removeEventListener("resize", settle);
            document.removeEventListener("focusin", settle);
            document.removeEventListener("focusout", settle);
        };
    }, [enabled, evaluate]);

    return {ref, shown};
}

/**
 * The pill's shell. Hidden, it stays in place (to be measured) but fades out,
 * takes no pointer and leaves the tab order. Motion is the site's state-change
 * curve; under reduced motion it only fades.
 */
function FloatingPill({
    shown,
    pillRef,
    className = "",
    children
}: {
    shown: boolean;
    pillRef: (element: HTMLElement | null) => void;
    className?: string;
    children: (props: {tabIndex: number; className: string}) => ReactNode;
}) {
    return (
        <div
            ref={pillRef}
            aria-hidden={shown ? undefined : true}
            className={`fixed right-4 z-[55] bottom-[calc(1.25rem+env(safe-area-inset-bottom))] transition-[opacity,transform] duration-[240ms] [transition-timing-function:cubic-bezier(.2,.8,.2,1)] motion-reduce:translate-y-0 motion-reduce:transition-opacity lg:right-6 lg:bottom-6 ${
                shown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0"
            } ${className}`}
        >
            {children({
                tabIndex: shown ? 0 : -1,
                className: "group flex min-h-12 items-center gap-2 rounded-control border-[1.5px] border-primary-300/55 bg-canvas-950 py-2 pl-2 pr-4 text-[0.9375rem] font-semibold text-white transition-colors hover:border-primary-300 hover:bg-canvas-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300"
            })}
        </div>
    );
}

function TalkGlyph() {
    return (
        <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary-400 text-[#07100B]">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 5.5h16v10H9.5L5 19.5v-4H4z" />
            </svg>
        </span>
    );
}

/** The conversation's code and its words, which hold nothing about the reader or the animal. */
function warmConversation(locale: string) {
    // The words first: they are small, and behind the code a slow line would bring them last.
    void loadAskDrawerLabels(locale).catch(() => undefined);
    void import("@/components/ask-animaldex/ask-drawer").catch(() => undefined);
}

/** The conversation and this animal's context, on the first sign of intent on the pill: the drawer then opens ready. */
function warmDrawer(locale: string, subject: AskSubject) {
    warmConversation(locale);
    prefetchAskContextFor(locale, subject);
}

export default function AskAnimalDexSurface({words}: {words: AskLauncherWords}) {
    const talkingToArkAnimal = useArkTalkTarget() !== null;
    // The Ark's chat shows the same words: asked for beside its code, not after it.
    useAskDrawerLabels(talkingToArkAnimal);
    const aware = useAwareActive();
    return (
        <>
            <AskSurface words={words} />
            {aware ? <SurfaceBoundary name="ark-aware-host" onError={() => undefined}><ArkAwareHost /></SurfaceBoundary> : null}
            {/* A chat that cannot draw closes itself and leaves the page (the Ark, its scene) as it was, never the framework's error screen. */}
            {talkingToArkAnimal ? <SurfaceBoundary name="ark-talk-host" onError={() => closeArkTalk()}><ArkTalkHost /></SurfaceBoundary> : null}
        </>
    );
}

function AskSurface({words}: {words: AskLauncherWords}) {
    const {isOpen, open, close, subject, avatarUrl, launcher, locale} = useAskAnimalDex();
    // On the Talk page the page is the chat: a drawer left open elsewhere closes, so it doesn't reopen on the next page.
    const onTalk = subject.kind === "talk";
    useEffect(() => {
        if (onTalk && isOpen) close();
    }, [onTalk, isOpen, close]);
    // Back from signing in for a call: this page's chat opens again, and the call in it (`call-after-sign-in.ts`).
    useEffect(() => {
        if (!onTalk && requestHasSupabaseAuthCookie(document.cookie) && callAfterSignIn()?.path === window.location.pathname) open();
    }, [onTalk, open]);
    const [mounted, setMounted] = useState(false);
    // The chat's words, asked for as it opens at the latest. If they cannot be had, the drawer closes, as it does when
    // its code cannot be had.
    const labels = useAskDrawerLabels(false);
    useEffect(() => {
        if (!isOpen || labels) return;
        let gone = false;
        loadAskDrawerLabels(locale).catch(() => {
            if (!gone) close();
        });
        return () => {
            gone = true;
        };
    }, [isOpen, labels, locale, close]);

    // A finger or the pointer coming to any control that opens the chat (`data-ask-open`) starts the conversation's
    // code and words. Not the animal's context: a finger that only scrolls past would ask the server for it.
    useEffect(() => {
        const onNear = (event: Event) => {
            if (event.target instanceof Element && event.target.closest("[data-ask-open]")) warmConversation(locale);
        };
        const kinds = ["pointerover", "touchstart", "focusin"];
        kinds.forEach((kind) => document.addEventListener(kind, onNear, {passive: true}));
        return () => kinds.forEach((kind) => document.removeEventListener(kind, onNear));
    }, [locale]);

    // The launcher is client-only chrome. Rendering it during hydration of a
    // statically generated page would put it in the HTML of every cached SEO
    // page for no benefit.
    useEffect(() => setMounted(true), []);

    useEffect(() => {
        const onAsk = (event: Event) => {
            const detail = (event as CustomEvent<{question?: string}>).detail;
            open(detail?.question);
        };
        window.addEventListener(SPECIES_ASK_EVENT, onAsk);
        return () => window.removeEventListener(SPECIES_ASK_EVENT, onAsk);
    }, [open]);

    // On a species page the animal itself answers, so the pill is the
    // animal: its picture and its name.
    const speaksAsAnimal = subject.scope === "species" && Boolean(subject.name);
    const quiet = onTalk
        || isOpen
        // A card has its own Talk to it button in its action bar (docs/companion-loop/SPEC.md, phase 3).
        || subject.kind === "capture"
        // The web app has its own Companions tab and a tab bar at the foot of the screen.
        || subject.kind === "collection"
        // A shared post (/p/…) carries its own "Talk to the …" beside the store buttons.
        || subject.path.startsWith("/p/")
        || QUIET_PATHS.some((pattern) => pattern.test(subject.path))
        // A species page, before it has said which animal it is: nothing, not the generic pill.
        || (subject.kind === "species" && !speaksAsAnimal);
    // The tap paints the drawer's frame in its own frame; the conversation (a
    // large component) mounts in the next one, as a transition, so the tap is
    // never kept waiting on its render (INP 700 ms on a 4x-slowed phone before).
    const [conversationReady, setConversationReady] = useState(false);
    useEffect(() => {
        if (!isOpen) {
            setConversationReady(false);
            return;
        }
        const frame = requestAnimationFrame(() => startTransition(() => setConversationReady(true)));
        return () => cancelAnimationFrame(frame);
    }, [isOpen]);
    // Both pills wait for the first screen to scroll away: the hero carries its own Talk button. A page's own pill has no other.
    const placement = usePillPlacement(mounted && !quiet, !launcher);
    // A species page's primary action is its animal's chat: once the page is
    // idle, the conversation's words and code come in, so the drawer opens on the tap
    // instead of after a download (the context is read on intent, not here).
    useEffect(() => {
        if (!mounted || quiet || !speaksAsAnimal) return;
        return onIdle(() => warmConversation(locale), 2500);
    }, [mounted, quiet, speaksAsAnimal, locale]);
    const setPillRef = useCallback((element: HTMLElement | null) => {
        placement.ref.current = element;
    }, [placement.ref]);

    if (!mounted) return null;

    // The Talk page is the conversation itself: no launcher and no drawer over it.
    if (onTalk) return null;

    if (isOpen) return conversationReady && labels ? <SurfaceBoundary name="ask-drawer" onError={() => close()}><AskDrawer labels={labels} /></SurfaceBoundary> : <AskDrawerShell />;

    if (quiet) return null;

    if (speaksAsAnimal) {
        const label = launcher?.label ?? words.speakLauncher.replace("{animal}", subject.name ?? "");
        return (
            <FloatingPill shown={placement.shown} pillRef={setPillRef}>
                {({tabIndex, className}) => (
                    <button
                        type="button"
                        onClick={() => open(launcher?.question)}
                        onPointerEnter={() => warmDrawer(locale, subject)}
                        onPointerDown={() => warmDrawer(locale, subject)}
                        onTouchStart={() => warmDrawer(locale, subject)}
                        onFocus={() => warmDrawer(locale, subject)}
                        tabIndex={tabIndex}
                        className={className}
                    >
                        {avatarUrl ? (
                            <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full border border-white/15">
                                <Image src={avatarUrl} unoptimized alt="" fill sizes="32px" className="object-cover" />
                                <span
                                    aria-hidden="true"
                                    className="absolute -bottom-0.5 -right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-primary-400 text-canvas-950"
                                >
                                    <svg viewBox="0 0 20 20" className="h-2 w-2" fill="currentColor">
                                        <path d="M3 4h14v9H8l-4 3v-3H3z" />
                                    </svg>
                                </span>
                            </span>
                        ) : <TalkGlyph />}
                        {label}
                    </button>
                )}
            </FloatingPill>
        );
    }

    // Everywhere else: only where the header's own Talk button is hidden.
    return (
        <FloatingPill shown={placement.shown} pillRef={setPillRef} className="xl:hidden">
            {({tabIndex, className}) => (
                <Link href="/talk" tabIndex={tabIndex} className={className}>
                    <TalkGlyph />
                    {words.launcher}
                </Link>
            )}
        </FloatingPill>
    );
}
