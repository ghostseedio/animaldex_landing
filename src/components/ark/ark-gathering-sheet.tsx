"use client";

/**
 * A gathering (lane gather-srv): your animal and up to three that can really
 * reach it talk turn by turn, or answer your question. Who may come is the
 * server's to say; before anything is spent the reader sees who is nearby. The
 * talk streams in, is kept, and can be heard with the overheard player's hook.
 * A sheet over the page on a phone, a window on a wide screen.
 */

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {createPortal} from "react-dom";
import ArkSpeciesIcon from "@/app/[locale]/(composited)/ark/ark-species-icon";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import ToLatestButton, {useThreadToLatest} from "@/components/ask-animaldex/to-latest-button";
import {AiNoticePassing} from "@/components/ai-gate/ai-notices";
import {useDialoguePlayer} from "@/components/ark/use-dialogue-player";
import {arkDialogueArtSlug} from "@/lib/ark-dialogue";
import {
    arkGatheringAsDialogue,
    arkGatheringFrame,
    arkGatheringNobody,
    arkGatheringPlayable,
    arkGatheringPrice,
    arkGatheringRefusal,
    arkGatheringRun,
    arkGatheringVoiced,
    arkGatheringWords,
    decodeArkGathering,
    decodeArkGatheringCandidates,
    decodeArkGatheringList,
    decodeArkGatheringOpen,
    decodeArkGatheringQuote,
    readArkGatheringStream,
    ARK_GATHERING_QUESTION_MAX,
    type ArkGathering,
    type ArkGatheringKind,
    type ArkGatheringOpen,
    type ArkGatheringParticipant,
    type ArkGatheringQuote,
    type ArkGatheringSummary,
    type ArkGatheringWords
} from "@/lib/ark-gathering";
import {askCreditOverflow} from "@/lib/ask-animaldex/overflow";
import ArkGatheringLiveView from "@/components/ark/ark-gathering-live-view";
import {arkLiveDeclineText, arkLiveWakeIn, decodeArkLiveStart, type ArkLiveGathering} from "@/lib/ark-gathering-live";
import {getLocalePath} from "@/lib/site";
import {AskUsageCost} from "@/components/ask-animaldex/ask-usage";
import {useAskDrawerLabels} from "@/components/ask-animaldex/ask-labels-store";
export type ArkGatheringTarget = {animalId?: string | null; captureId?: string | null};

/** The few words needed before the route's own arrive. */
const BEFORE_WORDS = {loading: "Loading…", loadFailed: "That didn’t load.", tryAgain: "Try again", close: "Close"};

type View =
    | {at: "start"}
    | {at: "finding"}
    | {at: "found"; companions: ArkGatheringParticipant[]; linesMax: number}
    | {at: "notice"; text: string; retry: "find" | "start" | null; credits: boolean}
    | {at: "talk"; live: boolean}
    // GATHER-LIVE: a live gathering on the Ark, followed here (`ark-gathering-live-view.tsx`).
    | {at: "live"; g: ArkLiveGathering};

async function readJson(url: string, init?: RequestInit): Promise<{status: number; body: Record<string, unknown> | null}> {
    try {
        const response = await fetch(url, {cache: "no-store", ...init});
        return {status: response.status, body: await response.json().catch(() => null)};
    } catch {
        return {status: 0, body: null};
    }
}

function post(body: unknown): RequestInit {
    return {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)};
}

function Face({one, size}: {one: ArkGatheringParticipant | undefined; size: 32 | 40}) {
    const slug = one?.modelSlug ?? arkDialogueArtSlug(one?.species ?? "");
    return (
        <span aria-hidden="true" className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#f6f1e7] ${size === 40 ? "h-10 w-10" : "h-8 w-8"}`}>
            <ArkSpeciesIcon src={arkNamedIconUrl(slug)} size={size} className="h-[82%] w-[82%] object-contain" />
        </span>
    );
}

export default function ArkGatheringSheet({target, name, locale, initialKind = "gather", onClose, docked = false}: {
    target: ArkGatheringTarget;
    /** The reader's animal, as the page names it. */
    name: string;
    locale: string;
    initialKind?: ArkGatheringKind;
    onClose: () => void;
    /** GATHER-LIVE (owner: "the group chat ui should open up on the right like normal chat does"): drawn in the chat panel, not over the page. */
    docked?: boolean;
}) {
    const pathname = usePathname();
    // USAGE-CLARITY: what the start costs, in the chat's own words.
    const usageLabels = useAskDrawerLabels()?.usage ?? null;
    const [words, setWords] = useState<ArkGatheringWords>(() => arkGatheringWords(BEFORE_WORDS, null));
    const [open, setOpen] = useState<ArkGatheringOpen | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [kind, setKind] = useState<ArkGatheringKind>(initialKind);
    const [question, setQuestion] = useState("");
    const [view, setView] = useState<View>({at: "start"});
    const [gathering, setGathering] = useState<ArkGathering | null>(null);
    const [earlier, setEarlier] = useState<ArkGatheringSummary[]>([]);
    const [removing, setRemoving] = useState<string | null>(null);
    const [quote, setQuote] = useState<ArkGatheringQuote | null>(null);
    const [voicing, setVoicing] = useState(false);
    const [voiceRefusal, setVoiceRefusal] = useState<string | null>(null);
    /** GATHER-LIVE: Credits per animal that comes, when live gatherings are on for this reader (null: the talk-only gathering). */
    const [livePrice, setLivePrice] = useState<number | null>(null);
    const companions = useRef<string[]>([]);
    const requestId = useRef<string | null>(null);
    const voiceRequestId = useRef<string | null>(null);
    const stream = useRef<AbortController | null>(null);
    const wantsSound = useRef(false);
    const panel = useRef<HTMLDivElement | null>(null);
    const scroller = useRef<HTMLDivElement | null>(null);

    const playable = gathering ? arkGatheringPlayable(gathering) : false;
    const dialogue = useMemo(() => gathering && arkGatheringPlayable(gathering) ? arkGatheringAsDialogue(gathering) : null, [gathering]);
    const {status, line, word, play, pause} = useDialoguePlayer(dialogue);

    const who = target.animalId ? `animal=${encodeURIComponent(target.animalId)}` : `capture=${encodeURIComponent(target.captureId ?? "")}`;

    useEffect(() => {
        let live = true;
        setLoadFailed(false);
        readJson(`/api/ark/gathering/open?${who}&locale=${encodeURIComponent(locale)}`).then(({body}) => {
            if (!live) return;
            if (!body?.open) {
                setLoadFailed(true);
                return;
            }
            if (body.words) setWords(arkGatheringWords(body.words, BEFORE_WORDS));
            setOpen(decodeArkGatheringOpen(body.open));
        });
        return () => {
            live = false;
        };
    }, [who, locale, attempt]);

    const mine = open?.animalId ?? target.animalId ?? null;
    const loadEarlier = useCallback(async () => {
        const {body} = await readJson("/api/ark/gathering");
        if (body?.available) setEarlier(decodeArkGatheringList(body.data).filter((one) => !mine || one.participants.some((p) => p.isYou && p.animalId === mine)));
    }, [mine]);

    useEffect(() => {
        if (open && view.at === "start") void loadEarlier();
    }, [open, view.at, loadEarlier]);

    useEffect(() => () => stream.current?.abort(), []);

    const request = useCallback((action: "candidates" | "start", extra: Record<string, unknown> = {}) => ({
        action,
        kind,
        animalId: target.animalId ?? undefined,
        captureId: target.captureId ?? undefined,
        question: kind === "ask" ? question.trim() : undefined,
        locale,
        utc_offset_minutes: -new Date().getTimezoneOffset(),
        // (GATHER-LIVE: asked for; the server makes it live only while ark_gatherings_live lets this reader.)
        live: kind === "gather",
        ...extra
    }), [kind, question, locale, target.animalId, target.captureId]);

    /** A JSON answer that is not a stream or a list of companions. */
    const notice = useCallback((body: Record<string, unknown> | null, code: number, retry: "find" | "start") => {
        const found = decodeArkGatheringCandidates(body);
        if (found.state === "nobody") {
            setView({at: "notice", text: arkGatheringNobody(found, words), retry: "find", credits: false});
            return;
        }
        const reason = code === 401 ? "sign_in_required" : code === 403 ? "age_restricted" : found.state === "refused" ? found.reason : "retry";
        const overflow = askCreditOverflow(body?.credit_overflow);
        const credits = reason === "daily_limit_reached" && overflow?.available === true && overflow.eligible !== false;
        const final = ["sign_in_required", "age_restricted", "off", "restricted", "not_yours", "not_on_ark", "not_found", "daily_limit_reached", "insufficient_credits"].includes(reason);
        setView({at: "notice", text: arkGatheringRefusal(reason, words), retry: final ? null : retry, credits});
    }, [words]);

    const find = useCallback(async () => {
        setView({at: "finding"});
        setGathering(null);
        const {status: code, body} = await readJson("/api/ark/gathering", post(request("candidates")));
        const found = decodeArkGatheringCandidates(body);
        if (found.state !== "found") {
            notice(body, code, "find");
            return;
        }
        companions.current = found.companions.map((one) => one.animalId);
        requestId.current = null;
        const price = (body?.live as {price_per_animal?: unknown} | undefined)?.price_per_animal;
        setLivePrice(typeof price === "number" && price >= 0 ? price : null);
        setView({at: "found", companions: found.companions, linesMax: found.linesMax});
    }, [request, notice]);

    /** What is said, line by line as it arrives (null: the connection failed first). */
    const listen = useCallback(async (said: ReadableStream<Uint8Array> | null, controller: AbortController) => {
        let run = arkGatheringRun(kind, kind === "ask" ? question.trim() : null);
        try {
            if (said) {
                await readArkGatheringStream(said, (frame) => {
                    run = arkGatheringFrame(run, frame);
                    setGathering(run.gathering);
                });
            }
        } catch {
            // Cut off: said below.
        }
        if (controller.signal.aborted) return;
        if (run.finished) {
            requestId.current = null;
            setView({at: "talk", live: false});
        } else {
            setView({at: "notice", text: words.interrupted, retry: "start", credits: false});
        }
    }, [kind, question, words]);

    const start = useCallback(async (payWithCredits = false) => {
        stream.current?.abort();
        const controller = new AbortController();
        stream.current = controller;
        // The same id again after a cut connection, so what was said is replayed and never charged twice.
        requestId.current = payWithCredits ? crypto.randomUUID() : requestId.current ?? crypto.randomUUID();
        setGathering(arkGatheringRun(kind, kind === "ask" ? question.trim() : null).gathering);
        setQuote(null);
        setVoiceRefusal(null);
        voiceRequestId.current = null;
        setView({at: "talk", live: true});
        let said: ReadableStream<Uint8Array> | null = null;
        try {
            const response = await fetch("/api/ark/gathering", {
                ...post(request("start", {animalIds: companions.current, requestId: requestId.current, payWithCredits})),
                cache: "no-store",
                signal: controller.signal
            });
            if (!(response.headers.get("content-type") ?? "").includes("text/event-stream") || !response.body) {
                const body = await response.json().catch(() => null);
                setGathering(null);
                requestId.current = null;
                notice(body, response.status, "start");
                return;
            }
            said = response.body;
        } catch {
            if (controller.signal.aborted) return;
        }
        await listen(said, controller);
    }, [kind, question, request, notice, listen]);

    /** GATHER-LIVE: the animals are asked and those who agree set off; the answer is the order card, at once. */
    const startLive = useCallback(async () => {
        requestId.current ??= crypto.randomUUID();
        setView({at: "finding"});
        const response = await fetch("/api/ark/gathering", {
            ...post(request("start", {animalIds: companions.current, requestId: requestId.current})),
            cache: "no-store"
        }).catch(() => null);
        // Words instead of an order card: nobody sets off, and what is said is shown as in a talk.
        if (response?.body && (response.headers.get("content-type") ?? "").includes("text/event-stream")) {
            stream.current?.abort();
            stream.current = new AbortController();
            setView({at: "talk", live: true});
            await listen(response.body, stream.current);
            return;
        }
        const code = response?.status ?? 0;
        const body = (response ? await response.json().catch(() => null) : null) as Record<string, unknown> | null;
        const g = decodeArkLiveStart(body);
        if (g) {
            requestId.current = null;
            setView({at: "live", g});
            return;
        }
        const reason = typeof body?.reason === "string" ? body.reason : null;
        if (reason === "nobody_agreed") {
            requestId.current = null;
            const declined = decodeArkLiveStart({live: true, gathering: {id: "00000000-0000-4000-8000-000000000000", declined: body?.declined}})?.declined ?? [];
            const why = declined.map((d) => arkLiveDeclineText(d, words, Date.now())).filter(Boolean).join(" ");
            setView({at: "notice", text: `${words.nobodyAgreed}${why ? ` ${why}` : ""}`, retry: "find", credits: false});
            return;
        }
        if (reason === "host_cannot") {
            requestId.current = null;
            const detail = body?.reason_detail as {reason?: string; wakes_at?: number} | undefined;
            const text = detail?.reason === "asleep" && typeof detail.wakes_at === "number"
                ? words.hostAsleep.replace("{name}", name).replace("{wake}", arkLiveWakeIn(detail.wakes_at, Date.now(), words))
                : words.hostCannot.replace("{name}", name);
            setView({at: "notice", text, retry: null, credits: false});
            return;
        }
        if (reason === "insufficient_credits") {
            requestId.current = null;
            setView({at: "notice", text: words.needCredits.replace("{n}", String(body?.credit_cost ?? "")), retry: null, credits: false});
            return;
        }
        notice(body, code, "start");
    }, [request, notice, words, name, listen]);

    const show = useCallback(async (id: string) => {
        setView({at: "finding"});
        const {body} = await readJson(`/api/ark/gathering/${encodeURIComponent(id)}`);
        const read = body?.available ? decodeArkGathering(body.data) : null;
        if (!read) {
            setView({at: "notice", text: words.loadFailed, retry: null, credits: false});
            return;
        }
        setQuote(null);
        setVoiceRefusal(null);
        voiceRequestId.current = null;
        setKind(read.kind);
        setGathering(read);
        setView({at: "talk", live: false});
    }, [words]);

    const remove = useCallback(async (id: string) => {
        if (removing !== id) {
            setRemoving(id);
            return;
        }
        setRemoving(null);
        const {body} = await readJson(`/api/ark/gathering/${encodeURIComponent(id)}`, {method: "DELETE"});
        if (body?.available) setEarlier((list) => list.filter((one) => one.id !== id));
    }, [removing]);

    // The price of the voices, once the talk is stored and has none yet. With voices off it answers unavailable.
    const askable = view.at === "talk" && !view.live ? gathering?.id ?? null : null;
    useEffect(() => {
        if (!askable || playable) return;
        let live = true;
        readJson(`/api/ark/gathering/${encodeURIComponent(askable)}/voice`).then(({body}) => {
            if (live && body?.available) setQuote(decodeArkGatheringQuote(body.data));
        });
        return () => {
            live = false;
        };
    }, [askable, playable]);

    const hear = async () => {
        if (!gathering?.id) return;
        const id = gathering.id;
        setVoicing(true);
        setVoiceRefusal(null);
        // One id until the server answers, so a second tap or a retry is one unlock.
        voiceRequestId.current ??= crypto.randomUUID();
        const {body} = await readJson(`/api/ark/gathering/${encodeURIComponent(id)}/voice`, post({requestId: voiceRequestId.current}));
        setVoicing(false);
        const answer = arkGatheringVoiced(gathering, body);
        if ("reason" in answer) {
            if (body) voiceRequestId.current = null;
            setVoiceRefusal(arkGatheringRefusal(answer.reason === "retry" ? "speech_failed" : answer.reason, words));
            return;
        }
        voiceRequestId.current = null;
        wantsSound.current = true;
        setGathering((now) => now && now.id === id ? answer.gathering : now);
    };

    useEffect(() => {
        if (!playable || !wantsSound.current) return;
        wantsSound.current = false;
        play();
    }, [playable, play]);

    const back = () => {
        stream.current?.abort();
        pause();
        setGathering(null);
        setQuote(null);
        requestId.current = null;
        setView({at: "start"});
    };

    // Escape closes this and nothing under it.
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            onClose();
        };
        window.addEventListener("keydown", onKey, true);
        const before = document.activeElement as HTMLElement | null;
        panel.current?.focus();
        return () => {
            window.removeEventListener("keydown", onKey, true);
            before?.focus?.();
        };
    }, [onClose]);

    const said = gathering?.lines.length ?? 0;
    const spoken = status === "idle" ? -1 : line;
    const {shows: showsLatest, measure, toLatest, follows} = useThreadToLatest(scroller, view.at === "talk" ? gathering : view.at);
    useEffect(() => {
        // Heard, it goes along with the line spoken; while it is being written, with the newest one until the reader scrolls back up.
        const at = spoken >= 0 ? spoken : view.at === "talk" && view.live && follows() ? said - 1 : -1;
        if (at >= 0) panel.current?.querySelector(`[data-line="${at}"]`)?.scrollIntoView({block: "nearest", behavior: "smooth"});
    }, [spoken, said, view, follows]);

    // In the Ark's full screen only what is inside its frame is drawn.
    const frame = typeof document === "undefined" ? null : document.fullscreenElement ?? document.body;
    if (!frame) return null;

    // One entry (owner 2026-12-19, as iOS): "Gather nearby animals"; typing a question in the optional field turns it into an ask.
    const title = words.gather;
    const button = "w-full bg-primary-400 px-4 py-3 text-sm font-bold text-canvas-950 transition-colors hover:bg-primary-300 disabled:opacity-60";
    const quiet = "w-full border border-white/15 px-4 py-2.5 text-sm font-semibold text-ink-100 transition-colors hover:text-white";
    const byId = new Map((gathering?.participants ?? []).map((one) => [one.animalId, one]));
    const calledBy = (one: ArkGatheringParticipant | undefined) => one?.nickname ? `${one.nickname} · ${one.species}` : one?.species ?? "";
    const blocked = open && !open.canGather ? arkGatheringRefusal(open.reason, words) : null;

    const body = (
            <div
                ref={panel}
                role="dialog"
                aria-modal={docked ? undefined : true}
                aria-label={title}
                tabIndex={-1}
                data-ark-gathering={open ? view.at : "loading"}
                onClick={(event) => event.stopPropagation()}
                className={docked ? "flex h-full min-h-0 w-full flex-col bg-canvas-950 text-left text-ink-100 outline-none" : "flex max-h-[88dvh] w-full flex-col border-t border-white/10 bg-canvas-950 text-left text-ink-100 outline-none sm:max-h-[80dvh] sm:max-w-[34rem] sm:border"}
            >
                <header className="flex items-start gap-3 border-b border-white/10 px-4 py-3">
                    {view.at !== "start" && open ? (
                        <button type="button" onClick={back} aria-label={words.back} className="-ml-1 flex h-9 w-9 shrink-0 items-center justify-center text-ink-200 hover:text-white">
                            <svg viewBox="0 0 24 24" className="h-5 w-5 rtl:rotate-180" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
                        </button>
                    ) : null}
                    <div className="min-w-0 flex-1">
                        <h2 className="text-[15px] font-bold leading-snug text-white">{title}</h2>
                        <p className="mt-0.5 text-[12px] leading-snug text-ink-300">
                            {view.at === "talk" && gathering?.id ? words.label : name}
                        </p>
                    </div>
                    <button type="button" onClick={onClose} aria-label={words.close} className="-mr-1 flex h-9 w-9 shrink-0 items-center justify-center text-ink-200 hover:text-white">
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                    </button>
                </header>

                <div ref={scroller} onScroll={measure} className={view.at === "live" ? "hidden" : "min-h-0 flex-1 overflow-y-auto"}>
                    {!open ? (
                        <div className="px-4 py-8 text-center text-sm text-ink-300">
                            {loadFailed ? (
                                <>
                                    <p>{words.loadFailed}</p>
                                    <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-3 border border-white/15 px-4 py-2 font-semibold text-ink-100 hover:text-white">{words.tryAgain}</button>
                                </>
                            ) : words.loading}
                        </div>
                    ) : view.at === "start" ? (
                        <>
                            {blocked ? (
                                <div className="space-y-3 px-4 py-6 text-center text-sm text-ink-100">
                                    <p>{blocked}</p>
                                    {open.reason === "sign_in_required" ? <Link href={getLocalePath(locale, `/account?next=${encodeURIComponent(pathname)}`)} className="inline-block font-bold text-primary-300 underline-offset-4 hover:underline">{words.signInAction}</Link> : null}
                                </div>
                            ) : (
                                <form
                                    className="space-y-3 px-4 py-4"
                                    onSubmit={(event) => {
                                        event.preventDefault();
                                        void find();
                                    }}
                                >
                                    <p className="text-[14px] leading-6 text-ink-200">{(kind === "ask" ? words.askIntro : words.intro).replace("{name}", name)}</p>
                                    <label className="block">
                                        <textarea
                                            value={question}
                                            onChange={(event) => {
                                                setQuestion(event.target.value);
                                                // Nothing typed gathers them; a question asks them.
                                                setKind(event.target.value.trim() ? "ask" : "gather");
                                            }}
                                            maxLength={ARK_GATHERING_QUESTION_MAX}
                                            rows={2}
                                            aria-label={words.askPlaceholder}
                                            placeholder={words.askPlaceholder}
                                            className="w-full resize-none border border-white/15 bg-transparent px-3 py-2 text-[16px] leading-6 text-white placeholder:text-ink-400 focus:border-primary-300 focus:outline-none"
                                            data-testid="ark-gathering-ask-field"
                                        />
                                    </label>
                                    <button type="submit" className={button}>{words.find}</button>
                                </form>
                            )}
                            {earlier.length ? (
                                <section className="border-t border-white/10">
                                    <h3 className="px-4 pt-3 text-[11px] font-bold uppercase tracking-wide text-ink-400">{words.earlier}</h3>
                                    <ul>
                                        {earlier.map((one) => (
                                            <li key={one.id} className="flex items-center gap-2 px-4">
                                                <button type="button" onClick={() => show(one.id)} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left hover:text-white">
                                                    <span className="flex shrink-0 -space-x-2">{one.participants.filter((p) => !p.isYou).slice(0, 3).map((p) => <Face key={p.animalId} one={p} size={32} />)}</span>
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-[13.5px]">{one.question ?? one.firstLine}</span>
                                                        {one.createdAt ? <span className="block text-[11.5px] text-ink-400">{new Date(one.createdAt).toLocaleDateString(locale, {day: "numeric", month: "short"})}</span> : null}
                                                    </span>
                                                </button>
                                                <button type="button" onClick={() => remove(one.id)} className={`shrink-0 px-2 py-2 text-[12px] font-semibold ${removing === one.id ? "text-[#ff9c8a]" : "text-ink-400 hover:text-white"}`}>
                                                    {removing === one.id ? words.removeConfirm : words.remove}
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            ) : null}
                        </>
                    ) : view.at === "finding" ? (
                        <p role="status" className="px-4 py-8 text-center text-sm text-ink-300">{words.finding}</p>
                    ) : view.at === "found" ? (
                        <div className="px-4 py-4">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">{words.with}</p>
                            <ul className="mt-1">
                                {view.companions.map((one) => (
                                    <li key={one.animalId} className="flex items-center gap-3 py-2">
                                        <Face one={one} size={40} />
                                        <span className="min-w-0 flex-1 text-[15px] font-semibold text-white">{one.species}</span>
                                        {one.awakeNow === false ? <span className="shrink-0 text-[12px] text-ink-400">{words.resting}</span> : null}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ) : view.at === "notice" ? (
                        <p role="status" className="px-5 py-8 text-center text-[15px] leading-6 text-ink-100">{view.text}</p>
                    ) : view.at === "live" ? null : (
                        <>
                        <AiNoticePassing text={words.aiNotice} />
                        <ol>
                            {gathering?.question ? <li className="border-b border-white/10 px-4 py-3 text-[14px] leading-6 text-ink-200">{gathering.question}</li> : null}
                            {gathering?.lines.map((one, index) => {
                                const speaker = byId.get(one.animalId);
                                const lit = index === line && (status === "playing" || status === "paused");
                                return (
                                    <li key={one.n} data-line={index} data-speaker={speaker?.isYou ? "you" : "other"} aria-current={lit ? "true" : undefined} className={`flex gap-3 px-4 py-2.5 transition-colors ${lit ? "bg-white/[0.06]" : ""}`}>
                                        <Face one={speaker} size={40} />
                                        <div className="min-w-0 flex-1">
                                            <p className={`text-[11px] font-bold uppercase tracking-wide ${speaker?.isYou ? "text-primary-300" : "text-[#9fb0ff]"}`}>
                                                {calledBy(speaker)}
                                                {speaker?.isYou ? <span className="ml-1.5 font-semibold normal-case tracking-normal text-ink-400">{words.yours}</span> : null}
                                            </p>
                                            <p className="text-[15px] leading-6">
                                                {lit && one.words.length
                                                    ? one.words.map((token, at) => (
                                                        <span key={at} data-lit={at === word ? "" : undefined} className={at === word ? "text-primary-300" : undefined}>{at ? " " : ""}{token.text}</span>
                                                    ))
                                                    : one.text || (one.failed ? <span className="text-ink-400">{words.lineFailed}</span> : <span aria-hidden="true" className="motion-safe:animate-pulse">…</span>)}
                                            </p>
                                        </div>
                                    </li>
                                );
                            })}
                        </ol>
                        </>
                    )}
                </div>

                <div className="relative">
                    {showsLatest && view.at === "talk" ? <ToLatestButton label={words.latestMessages} onClick={toLatest} className="bottom-2 right-4 rtl:left-4 rtl:right-auto" /> : null}
                </div>
                {view.at === "live" ? <ArkGatheringLiveView initial={view.g} words={words} name={name} locale={locale} onAgain={back} /> : null}
                {open && view.at !== "start" && view.at !== "finding" && view.at !== "live" ? (
                    <footer className="space-y-2 border-t border-white/10 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
                        {view.at === "found" ? (
                            <>
                                {livePrice !== null && kind === "gather" ? (
                                    <>
                                        <button type="button" onClick={() => startLive()} className={button} data-ark-gathering-start="live">
                                            {livePrice === 0 ? words.liveStartFree : livePrice * view.companions.length === 1 ? words.liveStartOne : words.liveStart.replace("{n}", String(livePrice * view.companions.length))}
                                        </button>
                                        <p className="text-center text-[12px] text-ink-400 [text-wrap:balance]">{words.liveCost}</p>
                                    </>
                                ) : (
                                    <>
                                        <button type="button" onClick={() => start()} className={button} data-ark-gathering-start="">{kind === "ask" ? words.startAsk : words.startGather}</button>
                                        <p className="text-center text-[12px] text-ink-400 [text-wrap:balance]">{words.cost.replace("{n}", String(view.linesMax))}</p>
                                        {usageLabels ? <AskUsageCost labels={usageLabels} /> : null}
                                    </>
                                )}
                            </>
                        ) : view.at === "notice" ? (
                            <>
                                {view.credits ? <button type="button" onClick={() => start(true)} className={button}>{words.useCredits}</button> : null}
                                {view.retry ? <button type="button" onClick={view.retry === "start" ? () => (livePrice !== null && kind === "gather" ? startLive() : start()) : () => find()} className={view.credits ? quiet : button}>{words.tryAgain}</button> : null}
                                <button type="button" onClick={back} className={quiet}>{words.back}</button>
                            </>
                        ) : view.at === "talk" && view.live ? (
                            <p role="status" className="py-2 text-center text-sm text-ink-300">{words.talking}</p>
                        ) : view.at === "talk" ? (
                            <>
                                {playable ? (
                                    <button type="button" onClick={status === "playing" ? pause : play} className={button}>
                                        {status === "playing" ? words.pause : status === "done" ? words.playAgain : words.play}
                                    </button>
                                ) : voicing ? (
                                    <p role="status" className="py-2 text-center text-sm text-ink-200">{words.making}</p>
                                ) : quote?.available ? (
                                    <button type="button" onClick={hear} className={button} data-ark-gathering-hear="">
                                        {quote.voiced ? words.hearIt : `${words.hearIt} · ${arkGatheringPrice(quote, words)}`}
                                    </button>
                                ) : null}
                                {voiceRefusal ? <p role="alert" className="text-center text-[13px] text-ink-100">{voiceRefusal}</p> : null}
                                {open.canGather ? <button type="button" onClick={back} className={quiet}>{words.again}</button> : null}
                            </>
                        ) : null}
                    </footer>
                ) : null}
            </div>
    );
    if (docked) return body;
    return createPortal(
        // A portal's events still climb React's tree: they stop here, so what is underneath never acts on them.
        <div
            className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 sm:items-center"
            onClick={(event) => {
                event.stopPropagation();
                onClose();
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onTouchStart={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
        >
            {body}
        </div>,
        frame
    );
}
