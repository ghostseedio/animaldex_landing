"use client";

/**
 * Which of the two /talk/<slug> renders a reader gets (CC 5). The server's
 * HTML is the indexable landing page: the article, the sample exchange, the
 * questions and the Ask entry. Before the first paint in the browser this
 * swaps it for the full-screen chat (`TalkChat`, exactly what every
 * /talk/<slug> opened before) when the reader is signed in (the Supabase
 * auth cookie), or arrives with the chat's own query (`?card=` their card,
 * `?ask=` a carried question, `?chat=1` from the landing's own button). So
 * the signed-in experience is unchanged, and a signed-out reader sees the
 * landing, with the chat one tap away.
 */

import {createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ComponentType, type ReactNode} from "react";
import {useRouter, useSearchParams} from "next/navigation";
import type {TalkChatProps} from "@/app/[locale]/talk/talk-chat";
import {useTalkShell} from "@/app/[locale]/talk/talk-shell";
import Link from "@/app/[locale]/_components/link";
import {AiTag} from "@/components/ai-gate/ai-notices";
import {SPECIES_ASK_EVENT} from "@/lib/ask-animaldex/events";
import {getLocalePath} from "@/lib/site";
import {TALK_LANDING_WORDS, talkLandingWantsChat} from "@/lib/talk-landing";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The chat's code is most of what this page would load, and a signed-out reader sees the landing: so it is fetched only
 * for a reader who gets the chat, and the landing stays on screen until it is here. Kept once loaded, so the next
 * animal's chat opens in the same paint.
 */
let loadedChat: ComponentType<TalkChatProps> | null = null;
const loadChat = () => import("@/app/[locale]/talk/talk-chat").then((module) => (loadedChat = module.default));

/** The landing's way into the chat: `go` leads to this same page with the chat's own query. */
const OpenChat = createContext<{go: (search: string) => void; opening: boolean} | null>(null);

/** "Open the full chat". Without scripts it is a plain link to `?chat=1`. */
export function OpenChatLink({href, children}: {href: string; children: ReactNode}) {
    const chat = useContext(OpenChat);
    return (
        <Link
            href={href}
            data-ask-open=""
            onClick={(event) => {
                if (!chat || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                chat.go("?chat=1");
            }}
            aria-busy={chat?.opening || undefined}
            className={`btn btn-main ${chat?.opening ? "animate-pulse" : ""}`}
        >
            {children}
        </Link>
    );
}

type TalkLandingSwitchProps = {
    slug: string;
    name: string;
    power: string | null;
    locale: string;
    aiTagLabel: string;
    children: ReactNode;
};

export default function TalkLandingSwitch(props: TalkLandingSwitchProps) {
    const [, redraw] = useReducer((times: number) => times + 1, 0);
    return (
        <>
            {/* In a boundary of its own: a stored page does not know the query, and only this part of it waits for the browser. */}
            <Suspense fallback={null}><OnNewQuery redraw={redraw} /></Suspense>
            <LandingOrChat {...props} />
        </>
    );
}

/**
 * Draws the page again when the address has another query. The ways into the chat, Back and Forward all lead to this same
 * page, which the router then has in store: it draws nothing anew by itself.
 */
function OnNewQuery({redraw}: {redraw: () => void}) {
    const query = useSearchParams();
    useIsomorphicLayoutEffect(redraw, [query, redraw]);
    return null;
}

function LandingOrChat({slug, name, power, locale, aiTagLabel, children}: TalkLandingSwitchProps) {
    const router = useRouter();
    const [TalkChat, setTalkChat] = useState<ComponentType<TalkChatProps> | null>(null);
    const [opening, setOpening] = useState(false);
    const wanted = useRef(false);

    // The address, after every drawing and not only the first: see `OnNewQuery`.
    useIsomorphicLayoutEffect(() => {
        const wants = talkLandingWantsChat(window.location.search, document.cookie);
        if (wants === wanted.current) return;
        wanted.current = wants;
        if (!wants || loadedChat) {
            setTalkChat(() => (wants ? loadedChat : null));
            setOpening(false);
            return;
        }
        void loadChat().then((chat) => {
            if (wanted.current) setTalkChat(() => chat);
        }).catch(() => {
            wanted.current = false; // (It did not load: the landing, which is a whole page, stays, and a press tries again.)
        }).finally(() => setOpening(false));
    });
    useEffect(() => () => {
        wanted.current = false;
    }, []);

    const go = useCallback((search: string) => {
        setOpening(true);
        void loadChat().catch(() => undefined);
        router.push(getLocalePath(locale, `/talk/${slug}${search}`));
    }, [locale, router, slug]);
    const way = useMemo(() => ({go, opening}), [go, opening]);

    // The landing's Ask box and its questions. The site-wide chat they open everywhere else keeps away from Talk, where
    // the page is the chat: here they open this one, a question ready in its box and never sent for the reader.
    const onLanding = TalkChat === null;
    useEffect(() => {
        if (!onLanding) return;
        const onAsk = (event: Event) => {
            const question = (event as CustomEvent<{question?: string}>).detail?.question?.trim();
            go(question ? `?ask=${encodeURIComponent(question.slice(0, 900))}` : "?chat=1");
        };
        window.addEventListener(SPECIES_ASK_EVENT, onAsk);
        return () => window.removeEventListener(SPECIES_ASK_EVENT, onAsk);
    }, [go, onLanding]);
    const {openSidebar, words} = useTalkShell();

    if (TalkChat) return <TalkChat key={slug} slug={slug} name={name} power={power} locale={locale} />;

    return (
        <div className="flex h-full min-h-0 w-full min-w-0 flex-col bg-canvas-950" data-testid="talk-landing">
            <header className="flex shrink-0 items-center gap-2 border-b border-white/10 px-4 py-3">
                <button type="button" onClick={openSidebar} aria-label={words.openChats} title={words.openChats} className="-ml-1.5 grid h-9 w-9 shrink-0 place-items-center text-ink-200 lg:hidden">
                    <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden="true"><path d="M3.5 6h13M3.5 10h13M3.5 14h9" /></svg>
                </button>
                <Link href="/talk" className="-my-2 py-2 text-[13px] font-semibold text-ink-300 transition-colors hover:text-white">
                    {TALK_LANDING_WORDS.backToTalk}
                </Link>
                <span aria-hidden="true" className="text-ink-500">/</span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white">{name}</span>
                <AiTag label={aiTagLabel} />
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <OpenChat.Provider value={way}>{children}</OpenChat.Provider>
            </div>
        </div>
    );
}
