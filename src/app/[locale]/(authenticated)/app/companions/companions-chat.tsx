"use client";

/**
 * The Companions tab as the chat (the owner, 2026-11-06; iOS
 * `CompanionsTabView`'s chat root): the animal they were with last, open, in
 * the conversation the Talk page renders full-screen; the others a switch
 * away, like a model switcher. On a wide screen their animals are a column
 * beside the chat; on a phone the header's name (or its menu button) opens
 * them in the chat's side menu (cards polish, 2026-12-18: the hamburger at the top left opens it, a swipe right too; it lists
 * their animals' chats only, those that are gone last, and the chat's own options are the ⋯ popover at the top right). A tap
 * puts that animal's own conversation here.
 * Nothing moves between conversations: what was said to one animal stays
 * with it. The chat stays on its animal while the tab lives, so a message
 * from another animal is a dot on the switch, never a chat that changes
 * under them.
 */

import {type CSSProperties, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from "react";
import {usePathname, useRouter} from "next/navigation";
import {plusItemInput, takePhotoOpensCameraApp, type CaptureEntry} from "@/lib/capture-entry";
import {setPendingCaptureFile} from "@/lib/capture-handoff";
import {useAppShellChrome} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import AskConversation, {type AskConversationPage, type AskDrawerLabels} from "@/components/ask-animaldex/ask-conversation";
import {AskSubjectBridge} from "@/components/ask-animaldex/ask-animaldex-provider";
import {chatCaptureIdFor} from "@/components/companions/use-companions";
import {askDeclaredSubject} from "@/lib/ask-animaldex/subject";
import type {TalkWords} from "@/lib/ask-animaldex/talk";
import type {CompanionWords} from "@/lib/companion-bond";
import type {CompanionCard} from "@/lib/companion-cards";
import type {rosterLine, RosterLocalLast} from "@/lib/companion-roster";
import type {CompanionTabRow} from "@/lib/companion-rows";
import {pickCompanionToOpen, rememberCompanion, rememberedCompanion, type CompanionsOpeningMemory} from "@/lib/companions-opening";
import {COMPANIONS_SWITCH_EVENT} from "@/components/companions/use-companion-roster";
import {referAnimal} from "@/components/debates/use-debates";
import {CompanionRow} from "./companion-row";
import ChatSideMenu from "./chat-side-menu";
import {getSpeciesImageRoute} from "@/lib/species-image-public";
import {ArkPanelButton, ArkSplit} from "@/components/ark/ark-panel";

export type CompanionsChatEntry = {row: CompanionTabRow; line: ReturnType<typeof rosterLine>; time: number | null; /** The message its row in the side menu shows. */ said: RosterLocalLast};

/** With more animals than fit a screen, a field to find one. */
const SEARCH_FROM = 9;

/** Before the first paint in the browser; a plain effect on the server, where there is no paint. */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Fills from where it sits to the foot of the viewport: the thread runs behind the phone's floating tab bar. */
function useFillToFoot(ref: React.RefObject<HTMLDivElement | null>): string | undefined {
    const [height, setHeight] = useState<string | undefined>(undefined);
    useIsomorphicLayoutEffect(() => {
        const element = ref.current;
        if (!element) return;
        const measure = () => {
            const top = Math.max(0, Math.round(element.getBoundingClientRect().top + window.scrollY));
            setHeight(`calc(100dvh - ${top}px)`);
        };
        measure();
        window.addEventListener("resize", measure);
        // The shell's own row above the chat goes once the chat is up; measured only at the first
        // paint, that left the row's height empty under the composer on a phone (perf pass,
        // 2026-11-06). The page's height changes with it, so that is when to measure again.
        const page = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
        page?.observe(document.body);
        return () => {
            window.removeEventListener("resize", measure);
            page?.disconnect();
        };
    }, [ref]);
    return height;
}

export default function CompanionsChat({entries, cards, words, labels, talk, locale}: {
    entries: CompanionsChatEntry[];
    cards: CompanionCard[];
    words: CompanionWords;
    labels: AskDrawerLabels;
    talk: TalkWords;
    locale: string;
}) {
    const pathname = usePathname() ?? "/app/companions";
    // The phone's tab bar shows under the chat on arrival (contract notes, round 2) and goes while the composer has
    // the keyboard (the shell sees the focus).
    const {profileName} = useAppShellChrome();
    const rows = useMemo(() => entries.map((entry) => entry.row), [entries]);
    const [switchedTo, setSwitchedTo] = useState<string | null>(null);
    // A switch made in the chat itself ("Ask another animal", a referral card, "Try X's way",
    // 2026-11-07): the animal and the referral its chat opens on.
    const [switchedReferral, setSwitchedReferral] = useState<{speciesProfileId: string; referralId: string | null} | null>(null);
    // The picker of their other animals, with the problem the chat is on.
    const [picker, setPicker] = useState<{problem: string} | null>(null);
    // Read for the first draw: this chat only ever draws in the browser (companions-page loads it
    // with ssr: false). Read in an effect, the first draw opened the newest animal's whole thread
    // and the next one swapped in the remembered animal's (bug hunt, 2026-11-07).
    const [remembered] = useState<CompanionsOpeningMemory | null>(() => rememberedCompanion());

    const lastAtOf = useCallback(
        (row: CompanionTabRow) => entries.find((entry) => entry.row === row)?.time ?? row.lastActivityAt,
        [entries]
    );
    const current = useMemo(
        () => rows.find((row) => row.speciesProfileId === switchedTo) ?? pickCompanionToOpen(rows, lastAtOf, remembered),
        [rows, switchedTo, lastAtOf, remembered]
    );
    useEffect(() => {
        if (!current || switchedTo === current.speciesProfileId) return;
        setSwitchedTo(current.speciesProfileId);
        // The row too, so the next visit opens on it before anything loads.
        rememberCompanion(current.speciesProfileId, Date.now(), {
            captureId: current.captureId, animal: current.animal, displayName: current.displayName, slug: current.slug
        });
    }, [current, switchedTo]);
    // The side menu's pick, when this chat is already on screen.
    useEffect(() => {
        const onSwitch = (event: Event) => {
            const id = (event as CustomEvent<string>).detail;
            // A transition: the menu closes on the tap's own frame, and the other animal's
            // thread draws after it without holding the page (perf pass, 2026-11-06).
            if (typeof id === "string") startTransition(() => setSwitchedTo(id));
        };
        window.addEventListener(COMPANIONS_SWITCH_EVENT, onSwitch);
        return () => window.removeEventListener(COMPANIONS_SWITCH_EVENT, onSwitch);
    }, []);

    const frame = useRef<HTMLDivElement | null>(null);
    const height = useFillToFoot(frame);
    const othersUnread = current ? rows.filter((row) => row.speciesProfileId !== current.speciesProfileId && row.unreadCount > 0).length : 0;
    const captureId = current ? chatCaptureIdFor(cards, current.speciesProfileId, current.captureId) : null;
    const avatarUrl = current?.slug ? getSpeciesImageRoute(current.slug) : null;
    // Their animals, with their alive tags (3.4 round 3, R8): the header's hamburger (and a swipe right, and the animal's pill in
    // the composer) opens the side menu, at every width.
    const [switcherOpen, setSwitcherOpen] = useState(false);
    const openSwitcher = useCallback(() => setSwitcherOpen(true), []);
    const closeSwitcher = useCallback(() => setSwitcherOpen(false), []);
    const pickFromSwitcher = useCallback((speciesProfileId: string) => {
        setSwitcherOpen(false);
        const row = rows.find((candidate) => candidate.speciesProfileId === speciesProfileId);
        if (row) rememberCompanion(row.speciesProfileId, Date.now(), {captureId: row.captureId, animal: row.animal, displayName: row.displayName, slug: row.slug});
        startTransition(() => setSwitchedTo(speciesProfileId));
    }, [rows]);
    const lifeCaptureIdFor = useCallback((entry: CompanionsChatEntry) => chatCaptureIdFor(cards, entry.row.speciesProfileId, entry.row.captureId), [cards]);
    const currentSpeciesId = current?.speciesProfileId ?? null;
    // The menu lists their animals' chats only; the chat's own options are the ⋯ popover in its bar.
    const renderMenu = useCallback(() => (
        <ChatSideMenu
            entries={entries}
            currentId={currentSpeciesId}
            lifeCaptureIdFor={lifeCaptureIdFor}
            words={words}
            locale={locale}
            onPick={pickFromSwitcher}
            onClose={closeSwitcher}
        />
    ), [entries, currentSpeciesId, lifeCaptureIdFor, words, locale, pickFromSwitcher, closeSwitcher]);
    // Another of their animals, in this tab, on the problem it was sent (the inline-chat rule:
    // nothing in a conversation opens a window). False when it is not one of theirs here.
    const openAnimalInPlace = useCallback((target: {speciesProfileId: string | null; captureId: string | null}, referralId: string | null) => {
        const row = rows.find((candidate) => target.speciesProfileId !== null && candidate.speciesProfileId === target.speciesProfileId)
            ?? rows.find((candidate) => target.captureId !== null && candidate.captureId === target.captureId);
        if (!row) return false;
        setSwitchedReferral({speciesProfileId: row.speciesProfileId, referralId});
        rememberCompanion(row.speciesProfileId, Date.now(), {captureId: row.captureId, animal: row.animal, displayName: row.displayName, slug: row.slug});
        startTransition(() => setSwitchedTo(row.speciesProfileId));
        return true;
    }, [rows]);
    const askAnotherAnimal = useCallback((problem: string) => setPicker({problem}), []);
    // A pick: the server is told (`refer_animal`), so that animal opens on the problem; told or not, it opens.
    const pickAnother = useCallback(async (row: CompanionTabRow, from: string | null) => {
        const problem = (picker?.problem ?? "").trim();
        setPicker(null);
        // The server wants at least ten characters of problem; with less the other animal still opens, just not told anything.
        const result = problem.length >= 10
            ? await referAnimal({fromSpeciesProfileId: from, toSpeciesProfileId: row.speciesProfileId, toCaptureId: row.captureId, problem})
            : null;
        openAnimalInPlace({speciesProfileId: row.speciesProfileId, captureId: row.captureId}, result?.ok ? result.value : null);
    }, [picker, openAnimalInPlace]);

    // The "+" (the owner, 2026-11-06, after the Claude app): the phone's camera
    // app or the camera roll opens at once, from the tap on the item; the
    // picked file goes to the capture page's review (no scanner). A desktop
    // has no camera app, so its "Take a photo" is the scanner page.
    const router = useRouter();
    const [coarsePointer, setCoarsePointer] = useState(true);
    useEffect(() => {
        try {
            setCoarsePointer(window.matchMedia("(pointer: coarse)").matches);
        } catch {
            setCoarsePointer(true);
        }
    }, []);
    const onCaptureFile = useCallback((entry: CaptureEntry, file: File) => {
        setPendingCaptureFile(entry, file);
        router.push(`/app/capture?entry=${entry}`);
    }, [router]);

    // The subject as a value, never a row: the roster hands back new rows on every reload (a
    // message read, a thread changed), and a new subject object made the conversation read its
    // context and every owner fetch again, whose read reloaded the roster: a loop that ran for as
    // long as the chat was open (perf pass, 2026-11-06).
    const currentId = current?.speciesProfileId ?? null;
    const currentSlug = current?.slug ?? null;
    const currentAnimal = current?.animal ?? null;
    const currentTitle = current?.displayName ?? null;
    const subject = useMemo(
        () => (currentId ? askDeclaredSubject(pathname, {scope: "species", slug: currentSlug, name: currentAnimal, title: currentTitle, captureId}, null) : null),
        [currentId, pathname, currentSlug, currentAnimal, currentTitle, captureId]
    );

    const page = useMemo<AskConversationPage | null>(() => (currentId && subject
        ? {
            onMenu: openSwitcher,
            words: talk,
            onAskAnother: openSwitcher,
            onAskAnotherAnimal: rows.length > 1 ? askAnotherAnimal : null,
            onOpenAnimal: openAnimalInPlace,
            initialQuestion: null,
            appHref: "/#download",
            // The Ark beside the chat, like an artifact (the owner, 2026-11-10).
            headerAccessory: <ArkPanelButton />,
            subject: {
                subject,
                avatarUrl,
                companionSpeciesProfileId: currentId
            },
            switcher: {
                // In every language (R8): the header's button opens the switcher of their animals.
                label: words.ark.appNav.yourAnimals,
                othersUnread,
                onOpen: openSwitcher,
                menu: {open: switcherOpen, render: renderMenu},
                // The person's name, for the fixed greeting under the animal's face (the owner, 2026-11-06).
                personName: profileName ?? null,
                // The "+" by the composer: a new animal (the Claude app's "+").
                capture: {
                    label: words.list.captureAnAnimal,
                    items: [
                        takePhotoOpensCameraApp(coarsePointer)
                            ? {key: "camera", label: words.list.takePhoto, ...plusItemInput("camera")}
                            : {key: "camera", label: words.list.takePhoto, href: "/app/capture"},
                        {key: "library", label: words.list.uploadFromRoll, ...plusItemInput("library")}
                    ],
                    onFile: onCaptureFile
                }
            }
        }
        : null), [currentId, subject, openSwitcher, switcherOpen, renderMenu, talk, avatarUrl, words.ark.appNav.yourAnimals, words.list.captureAnAnimal, words.list.takePhoto, words.list.uploadFromRoll, othersUnread, coarsePointer, onCaptureFile, profileName, rows.length, askAnotherAnimal, openAnimalInPlace]);

    const arkSubject = useMemo(() => ({slug: currentSlug, name: currentAnimal, speciesProfileId: currentId, captureId}), [currentSlug, currentAnimal, currentId, captureId]);
    if (!current || !page) return null;
    return (
        <div
            ref={frame}
            // What the floating tab bar covers of it (3.4 round 3, R15: the bar shows on arrival): the message field stands above that.
            // With the keyboard up, or on a desktop, the bar is gone and this is 0.
            style={{height, "--chat-foot": "var(--app-tabbar-h, 0px)"} as CSSProperties}
            // (The shell leaves room under a page for the tab bar: here the chat runs behind it, so the page itself never scrolls.)
            className="-mx-4 -mt-7 mb-[calc(-3.25rem-var(--app-tabbar-h,0px))] flex min-h-[420px] overflow-hidden sm:-mx-7 lg:-mx-10 lg:-my-10"
            data-testid="companions-chat"
        >
            <main className="flex min-w-0 flex-1 flex-col">
                <AskSubjectBridge
                    scope="species"
                    slug={current.slug}
                    name={current.animal}
                    title={current.displayName}
                    captureId={captureId}
                    avatarUrl={avatarUrl}
                    companionSpeciesProfileId={current.speciesProfileId}
                    referralId={switchedReferral?.speciesProfileId === current.speciesProfileId ? switchedReferral.referralId : null}
                />
                <ArkSplit subject={arkSubject} words={talk} locale={locale}>
                    <AskConversation key={current.speciesProfileId} labels={labels} presentation="page" page={page} />
                </ArkSplit>
            </main>
            {/* "Ask another animal" (the owner, 2026-11-07): their other animals in the switcher's look, without this one. */}
            {picker ? (
                <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center" onClick={() => setPicker(null)} data-testid="ask-another-sheet">
                    <div className="max-h-[85vh] w-full max-w-md overflow-y-auto bg-[#0b0b0b] pb-[env(safe-area-inset-bottom,0px)]" onClick={(event) => event.stopPropagation()}>
                        <p className="px-5 pb-2 pt-5 font-display text-[20px] font-bold leading-6 text-white">{words.list.switcher}</p>
                        <div className="px-2 pb-3">
                            {entries.filter(({row}) => row.speciesProfileId !== current.speciesProfileId).map(({row, line, time}) => (
                                <CompanionRow key={row.speciesProfileId} row={row} line={line} time={time} locale={locale} words={words} href={null} onSelect={() => void pickAnother(row, current.speciesProfileId)} lifeCaptureId={chatCaptureIdFor(cards, row.speciesProfileId, row.captureId)} compact />
                            ))}
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
