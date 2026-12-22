"use client";

/**
 * A reply's own pictures (the owner, 2026-11-07: "Messages seem to be lacking
 * visuals like showing ideas using symbols and ascii or including the trial
 * motion animation and even including images"). Two drawings the model may
 * choose, each the reply's one drawing:
 *
 *   - `animaldex-loop`: one of the animal's own Trial loops, its kind doing
 *     the real act, inline (no button: the step card and the Trials stay the
 *     offers);
 *   - `animaldex-image`: a picture AnimalDex already has: the animal's Power
 *     icon, or the species art of an animal it compares itself with. Nothing
 *     is generated, and the chat's avatar stays the species icon; these sit
 *     inside a reply, in the panel the text diagrams use.
 *
 * Both need the chat's animal, which the model never names: the chat supplies
 * it as `AnimalChatBlockContext`. Without it, or with nothing to show, a block
 * draws nothing (no raw JSON, no empty frame).
 *
 * A third drawing is the animal's own still from the shared Ark (ARK-SNAPS,
 * the owner, 2026-12-14): `animaldex-snap` names a real snapshot by uuid; the
 * block reads it (`ark_snap_v1`, public), shows the 4:5 still with "On the Ark ·
 * 40 minutes ago" under it; a tap on the still opens it full screen and the
 * caption opens the Ark on the animal. A photo being taken is the same frame
 * (the developing slot), and one that did not come is one honest line with
 * "Try again" in the owner's chat (SNAP-FIX 2026-12-19, `ark-snap-photo.tsx`).
 * A snap the server does not know draws nothing.
 *
 * Also here (2026-12-19): `animaldex-around`, who lives around the animal or
 * its day (AROUND-ME; `ArkAroundPanel` reads the Ark itself).
 *
 * The web port of `AnimalChatBlocks.swift` (AnimalDex, 2026-11-07).
 */

import SurfaceBoundary from "@/components/error-boundary";
import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {createContext, lazy, Suspense, useContext, useEffect, useMemo, useState} from "react";
import TrialMotion from "@/components/trial-motion/trial-motion";
import {useTrialMotionCaptionLanguage} from "@/components/trial-motion/use-trial-motion-storyboard";
import AnimalPowerIcon from "@/components/animal-detail/animal-powers/animal-power-icon";
import {useAnimalPowerIcon} from "@/components/animal-detail/animal-powers/use-animal-power-icon";
import {AskAnimalFace} from "@/components/ask-animaldex/ask-messenger";
import {ASK_DIAGRAM_PANEL_STYLE} from "@/components/ask-animaldex/assistant-markdown";
import {parseAnimalPowerIcon} from "@/lib/animal-power-icon";
import type {AnimalTrial} from "@/lib/animal-trials";
import {getSpeciesImageRoute} from "@/lib/species-image-public";
import {askIsSpeciesArt, askSpeciesArtSlug, type AskAroundSpec, type AskImageSpec, type AskLoopSpec, type AskSnapSpec} from "@/lib/ask-animaldex/visuals";
import Link from "@/app/[locale]/_components/link";
import ArkSnapPhoto, {type ArkSnapPhotoState} from "@/components/ask-animaldex/ark-snap-photo";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
import {trackEvent} from "@/lib/analytics";
import type {ArkAroundMentionRequest} from "@/lib/ark-around-me";
import type {OrderRead} from "@/lib/ark-cards/reads";
import type {ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkCard} from "@/lib/ark-cards/types";
import {
    ARK_SNAP_FOR_REQUEST_RPC,
    ARK_SNAP_REQUEST_RPC,
    ARK_SNAP_RPC,
    arkSnapRequestMode,
    createArkSnapReader,
    createArkSnapRequestReader,
    retryArkSnap,
    type ArkSnap,
    type ArkSnapRequestMode,
    type ArkSnapRetry
} from "@/lib/ark-snap";

/** What a reply's pictures may show of the animal in this chat: supplied by the chat, never by the model. */
export type AnimalChatBlockContextValue = {
    /** The animal this chat is with. */
    speciesProfileId: string | null;
    /** Its name, for the loop's label ("Luna's kind doing it"). */
    animalName: string;
    /**
     * Its Trials, when the chat has already read them ("{name}'s Trials").
     * Null or left out: a loop in a reply reads them itself, once a species
     * for the page (`/api/app/animal-trials`, as the chat reads them).
     */
    trials?: AnimalTrial[] | null;
    /**
     * Its Power's icon (the svg), when the chat already has it; null when it
     * has none. Left out: read by `speciesProfileId`, as `AnimalPowerIcon` does.
     */
    powerIconSvg?: string | null;
    /**
     * The owner's own card, whose animal a missed photo can be asked for again ("Try again", SNAP-FIX 2026-12-19). Null or left
     * out: no retry (a visit, a species chat, a gallery).
     */
    captureId?: string | null;
    /** ARK-PERIL: the owner's own animal on the Ark (its voyage id), where "Guide it live" opens the Ark steering it; left out: the Ark. */
    arkAnimalId?: string | null;
    /** How "Try again" asks for a new photo (`ark_snap_request_v1`); left out: that. Fixtures supply their own. */
    retrySnap?: (captureId: string) => Promise<ArkSnapRetry | null>;
    /**
     * AROUND-ME: a radar dot's "Make friends" / "Run away" in an `animaldex-around` block goes into this chat's message bar (nothing is
     * sent). Null or left out: the radar offers no buttons.
     */
    attachMention?: ((request: ArkAroundMentionRequest) => void) | null;
    /** The reader's language, for the age under a snap ("40 minutes ago"); left out: English. */
    locale?: string | null;
    /** The caption template with its `{age}` (`companions.ark.snap.caption`); left out: "On the Ark · {age}". */
    snapCaption?: string | null;
    /** "Taking a photo…" (`companions.ark.snap.taking`) for a still being taken; left out: English. */
    snapTaking?: string | null;
    /** "Filming…" (`companions.ark.snap.filming`) for a clip being filmed, and the clip's sound switch's name ("Sound"); left out: English. */
    snapFilming?: string | null;
    snapSound?: string | null;
    /** How a snap is read; left out: the public `ark_snap_v1`. A page that shows fixtures supplies its own. */
    readSnap?: (snapId: string) => Promise<ArkSnap | null>;
    /** How a still being taken (or a clip being filmed: `kind` "clip") is waited for (the 3 s poll of `ark_snap_for_request_v1`: 90 s, 180 s for a clip, 300 s for a replay); left out: that. Fixtures supply their own. */
    readSnapRequest?: (requestId: string, mode: ArkSnapRequestMode | null) => Promise<ArkSnap | null>;
    /**
     * 3.6 Ark cards (lane WEB-CARDS): the cards' own words in the reader's language (`companions.ark.cards`; left out:
     * English), how an order is read (left out: `voyage_animal_orders_for_v1`; null: not read at all, as in a fixture),
     * how a card's own button sends the person's message (a hint's "Spin twice"), how the Circle opens in place, and
     * what is on when the page shows fixtures (left out: the server's switches decide).
     */
    cardWords?: ArkCardWords | null;
    readOrder?: OrderRead | null;
    sendFromCard?: ((say: string) => void) | null;
    openCircle?: (() => void) | null;
    /** A `talk` action: focuses the composer. */
    focusComposer?: (() => void) | null;
    cardFlags?: Partial<Record<"cards" | "replays" | "circle", boolean>>;
    /** The clock the cards' relative times read (a fixture page pins it); left out: now. */
    cardNow?: number;
    /** The connection state an order card shows (a fixture page's offline and error pictures); left out: what its reads say. */
    cardNet?: "offline" | "error";
};

export const AnimalChatBlockContext = createContext<AnimalChatBlockContextValue | null>(null);

/** The loop's width cap: the reply column's width up to this, at 16:9. */
const LOOP_MAX_WIDTH = 360;
const STAGE_RADIUS = {borderRadius: "var(--r-inline)"} as const;

// MARK: - The Trials a loop is drawn from

/** Read Trials by species and caption language, kept for the page's lifetime; a failed read is not kept. */
const trialsRead = new Map<string, AnimalTrial[]>();
const trialsReading = new Map<string, Promise<AnimalTrial[] | null>>();

function trialsKey(speciesProfileId: string, lang: string | null) {
    return `${speciesProfileId.toLowerCase()}|${lang ?? "en"}`;
}

function readTrials(speciesProfileId: string, lang: string | null): Promise<AnimalTrial[] | null> {
    const key = trialsKey(speciesProfileId, lang);
    const known = trialsRead.get(key);
    if (known) return Promise.resolve(known);
    const reading = trialsReading.get(key);
    if (reading) return reading;
    const promise = fetch(`/api/app/animal-trials?speciesProfileId=${encodeURIComponent(speciesProfileId)}${lang ? `&lang=${lang}` : ""}`, {
        headers: {Accept: "application/json"}
    })
        .then((response) => (response.ok ? response.json() : null))
        .then((payload: {trials?: AnimalTrial[]} | null) => {
            const trials = payload?.trials && Array.isArray(payload.trials) ? payload.trials : null;
            if (trials) trialsRead.set(key, trials);
            return trials;
        })
        .catch(() => null)
        .finally(() => trialsReading.delete(key));
    trialsReading.set(key, promise);
    return promise;
}

/** The chat's Trials when it has them, else the ones this loop read (null until then). */
function useChatTrials(context: AnimalChatBlockContextValue | null): AnimalTrial[] | null {
    const lang = useTrialMotionCaptionLanguage();
    const given = context?.trials;
    const reads = Array.isArray(given) ? null : context?.speciesProfileId ?? null;
    const key = reads ? trialsKey(reads, lang) : null;
    const [read, setRead] = useState<AnimalTrial[] | null>(() => (key ? trialsRead.get(key) ?? null : null));

    useEffect(() => {
        if (!key || !reads) {
            setRead(null);
            return undefined;
        }
        const known = trialsRead.get(key);
        if (known) {
            setRead(known);
            return undefined;
        }
        let current = true;
        setRead(null);
        void readTrials(reads, lang).then((trials) => {
            if (current) setRead(trials);
        });
        return () => {
            current = false;
        };
    }, [key, reads, lang]);

    return Array.isArray(given) ? given : read;
}

// MARK: - The loop

/**
 * The animal's kind doing it: one of its Trial loops, the reply column's
 * width up to 360 px at 16:9, its caption under it. Reduce Motion is the
 * loop's own (`TrialMotion` holds its poster frame), as in the step card.
 */
export function AnimalChatLoopBlock({spec}: {spec: AskLoopSpec}) {
    const context = useContext(AnimalChatBlockContext);
    const trials = useChatTrials(context);
    const trial = trials?.find((entry) => entry.frequency === spec.frequency) ?? null;
    if (!context || !trial?.motionStoryboard) return null;

    const name = context.animalName.trim();
    const who = name ? `${name}'s kind doing it` : "Its kind doing it";
    const label = spec.caption ? `${who}: ${trial.title}. ${spec.caption}` : `${who}: ${trial.title}`;
    return (
        <div
            role="img"
            aria-label={label}
            className="flex w-full flex-col gap-2"
            style={ASK_DIAGRAM_PANEL_STYLE}
            data-testid={`chat-loop-${trial.frequency}`}
        >
            <div aria-hidden="true" className="w-full overflow-hidden" style={{...STAGE_RADIUS, maxWidth: LOOP_MAX_WIDTH}}>
                <TrialMotion storyboard={trial.motionStoryboard} captions={trial.motionCaptions ?? null} variant="stage" />
            </div>
            {spec.caption ? (
                <p aria-hidden="true" className="text-[11px] font-medium leading-4 text-ink-400">{spec.caption}</p>
            ) : null}
        </div>
    );
}

// MARK: - The image

/** The animal's Power icon or another species' art; anything else was never decoded. */
export function AnimalChatImageBlock({spec}: {spec: AskImageSpec}) {
    return spec.of === "power"
        ? <PowerImage caption={spec.caption} />
        : <SpeciesImage name={spec.name} caption={spec.caption} />;
}

/**
 * Its Power's icon at 64 px in the soft neon circle the Power-earned moment
 * uses, the caption beside it. No icon (yet, or ever): nothing, rather than
 * an empty circle.
 */
function PowerImage({caption}: {caption: string | null}) {
    const context = useContext(AnimalChatBlockContext);
    const given = context?.powerIconSvg;
    // Read by species only when the chat did not hand the svg down.
    const fetched = useAnimalPowerIcon(context && given === undefined ? context.speciesProfileId : null);
    const svg = given === undefined ? fetched : given;
    const shapes = useMemo(() => parseAnimalPowerIcon(svg), [svg]);
    if (!context || !shapes || !svg) return null;

    return (
        <div
            role="img"
            aria-label={caption ? `Its lesson's icon. ${caption}` : "Its lesson's icon"}
            className="flex w-full items-center gap-3.5"
            style={ASK_DIAGRAM_PANEL_STYLE}
            data-testid="chat-image-power"
        >
            <span
                aria-hidden="true"
                className="grid h-16 w-16 shrink-0 place-items-center rounded-full border-[1.5px] border-primary-400/55 bg-primary-400/[0.14] text-primary-300"
            >
                <AnimalPowerIcon svg={svg} size={34} gap={0} />
            </span>
            {caption ? (
                <p aria-hidden="true" className="min-w-0 text-[15px] font-semibold leading-[21px] text-ink-300">{caption}</p>
            ) : null}
        </div>
    );
}

/** Art proven to be a species' own (loaded, and not the route's stand-in), by slug, for the page's lifetime. */
const artChecked = new Map<string, boolean>();

/**
 * The species' art URL once it has loaded and is real art; null before, and
 * for a species the artwork route has nothing for. Loaded off screen first,
 * so a missing picture never shows as a frame or a stand-in.
 */
function useSpeciesArt(slug: string | null): string | null {
    const url = slug ? getSpeciesImageRoute(slug) : null;
    const [ok, setOk] = useState<boolean>(() => (slug ? artChecked.get(slug) === true : false));

    useEffect(() => {
        if (!slug || !url) {
            setOk(false);
            return undefined;
        }
        const known = artChecked.get(slug);
        if (known !== undefined) {
            setOk(known);
            return undefined;
        }
        let current = true;
        setOk(false);
        const probe = new window.Image();
        probe.onload = () => {
            const isArt = askIsSpeciesArt(probe.naturalWidth, probe.naturalHeight);
            artChecked.set(slug, isArt);
            if (current) setOk(isArt);
        };
        // A failed load is not remembered, so the next reply can try again.
        probe.onerror = () => undefined;
        probe.src = url;
        return () => {
            current = false;
        };
    }, [slug, url]);

    return ok ? url : null;
}

/**
 * Another animal's species art at 72 px, the art the chat's avatars use, its
 * name under it in micro text and the caption beside it.
 */
function SpeciesImage({name, caption}: {name: string; caption: string | null}) {
    const context = useContext(AnimalChatBlockContext);
    const art = useSpeciesArt(context ? askSpeciesArtSlug(name) : null);
    if (!context || !art) return null;

    return (
        <div
            role="img"
            aria-label={caption ? `${name}. ${caption}` : name}
            className="flex w-full items-center gap-3.5"
            style={ASK_DIAGRAM_PANEL_STYLE}
            data-testid="chat-image-species"
        >
            <div aria-hidden="true" className="flex w-24 shrink-0 flex-col items-center gap-1.5">
                <AskAnimalFace url={art} size={72} />
                <p className="line-clamp-2 w-full text-center text-[11px] font-medium leading-4 text-ink-300">{name}</p>
            </div>
            {caption ? (
                <p aria-hidden="true" className="min-w-0 text-[15px] font-semibold leading-[21px] text-ink-300">{caption}</p>
            ) : null}
        </div>
    );
}

// MARK: - The snap

/** The public read of a snap, once per snap for the page's lifetime (`createArkSnapReader`). */
const arkSnapReader = createArkSnapReader(async (snapId) => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return {data: null, error: new Error("no client")};
    const {data, error} = await supabase.rpc(ARK_SNAP_RPC, {p_snap: snapId});
    return {data, error};
});

const readPublicSnap = (snapId: string) => arkSnapReader.read(snapId);

/**
 * The snap once it is read; null before, and for ever for a snap the server does not know or a read that failed (the block
 * draws nothing then: no frame, no raw JSON). The picture itself loads inside its frame, over the sheen.
 */
function useArkSnap(snapId: string | null, read: (snapId: string) => Promise<ArkSnap | null>): ArkSnap | null {
    const [snap, setSnap] = useState<ArkSnap | null>(() => (snapId && read === readPublicSnap ? arkSnapReader.peek(snapId) ?? null : null));

    useEffect(() => {
        if (!snapId) {
            setSnap(null);
            return undefined;
        }
        let current = true;
        void read(snapId).then((found) => {
            if (current) setSnap(found);
        });
        return () => {
            current = false;
        };
    }, [snapId, read]);

    return snap;
}

/** The wait for a still being taken: one poll per request for the page's lifetime (`createArkSnapRequestReader`). */
const arkSnapRequestReader = createArkSnapRequestReader(async (requestId) => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return {data: null, error: new Error("no client")};
    const {data, error} = await supabase.rpc(ARK_SNAP_FOR_REQUEST_RPC, {p_request: requestId});
    return {data, error};
});

const waitForPublicSnap = (requestId: string, mode: ArkSnapRequestMode | null) => arkSnapRequestReader.read(requestId, mode);

/** When each request began to be waited for, so a remount (a recycled row) keeps the "Still developing…" clock. */
const requestStarted = new Map<string, number>();

type SnapRequestOutcome = {state: "waiting"} | {state: "gone"} | {state: "done"; snap: ArkSnap};

function knownOutcome(requestId: string, wait: (requestId: string, mode: ArkSnapRequestMode | null) => Promise<ArkSnap | null>): SnapRequestOutcome {
    if (wait !== waitForPublicSnap) return {state: "waiting"};
    const known = arkSnapRequestReader.peek(requestId);
    if (known === null) return {state: "gone"};
    return known ? {state: "done", snap: known} : {state: "waiting"};
}

/**
 * The still a request becomes: "waiting" while the server takes the photo, the snap once it is done, "gone" when it failed or
 * the wait (240 s, a film 300 s) ran out: the block then says it missed, with "Try again" in the owner's chat.
 */
function useArkSnapRequest(requestId: string | null, mode: ArkSnapRequestMode | null, wait: (requestId: string, mode: ArkSnapRequestMode | null) => Promise<ArkSnap | null>): SnapRequestOutcome {
    const [outcome, setOutcome] = useState<SnapRequestOutcome>(() => (requestId ? knownOutcome(requestId, wait) : {state: "gone"}));

    useEffect(() => {
        if (!requestId) return undefined;
        let current = true;
        if (!requestStarted.has(requestId)) requestStarted.set(requestId, Date.now());
        setOutcome(knownOutcome(requestId, wait));
        void wait(requestId, mode).then((found) => {
            if (current) setOutcome(found ? {state: "done", snap: found} : {state: "gone"});
        });
        return () => {
            current = false;
        };
    }, [requestId, mode, wait]);

    return outcome;
}

/**
 * A photo of the animal on the Ark, in either form of the fence (the web port of iOS `AnimalChatSnapBlock`): a finished one by its
 * id (nothing for one the server does not know), or one being taken by its request: the developing slot (the photo's own 4:5
 * frame and caption row), then the photo fading into it, or, when no clear shot came (the shooter failed, or nothing in the
 * server's own five minutes), one honest line with "Try again" in the owner's own chat. A tap on the photo opens it full screen;
 * the caption opens the Ark on the animal. `compactWidth` is the call's small card (one width for any kind).
 */
export function AnimalChatSnapBlock({spec, compactWidth = null, soundAllowed = true}: {spec: AskSnapSpec; compactWidth?: number | null; soundAllowed?: boolean}) {
    const context = useContext(AnimalChatBlockContext);
    // A new photo asked for from the missed line ("Try again"): it replaces the reply's own.
    const [retried, setRetried] = useState<ArkSnapRetry | null>(null);
    const retriedId = retried?.id ?? null;
    const snapId = retried ? (retried.kind === "snap" ? retried.id : null) : spec.snap;
    const requestId = retried ? (retried.kind === "request" ? retried.id : null) : spec.request;
    // A film is being made (a retry is always a photo); a replay's slot is the tall one.
    const mode = retried ? null : arkSnapRequestMode(spec.kind, spec.event);
    const film = mode === "clip" || mode === "replay";
    const snap = useArkSnap(snapId, context?.readSnap ?? readPublicSnap);
    const outcome = useArkSnapRequest(requestId, mode, context?.readSnapRequest ?? waitForPublicSnap);
    const captureId = context?.captureId ?? null;

    const retry = useMemo(() => {
        if (!captureId) return null;
        const ask = context?.retrySnap ?? ((id: string) => retryArkSnap(async (capture) => {
            const supabase = createSupabaseBrowserClient();
            if (!supabase) return {data: null, error: new Error("no client")};
            const {data, error} = await supabase.rpc(ARK_SNAP_REQUEST_RPC, {p_capture: capture});
            return {data, error};
        }, id));
        return async () => {
            const next = await ask(captureId);
            if (!next) return;
            trackEvent("ark_snap_retried");
            setRetried(next);
        };
    }, [captureId, context?.retrySnap]);

    const photoWords = useMemo(
        () => ({caption: context?.snapCaption, taking: context?.snapTaking, filming: context?.snapFilming}),
        [context?.snapCaption, context?.snapTaking, context?.snapFilming]
    );
    if (!context) return null;
    if (!snapId && !requestId) return null;

    const shown = snapId ? snap : outcome.state === "done" ? outcome.snap : null;
    const state: ArkSnapPhotoState = shown
        ? "ready"
        : snapId
            ? "none"
            : outcome.state === "gone"
                ? "missed"
                : "pending";
    return (
        <ArkSnapPhoto
            // A new source is a new block (its viewer, its broken-picture flag): the retry starts clean.
            key={retriedId ?? "reply"}
            snap={shown}
            state={state}
            animalName={context.animalName}
            locale={context.locale || "en"}
            film={film}
            tall={mode === "replay"}
            words={photoWords}
            link={Link}
            onRetry={retry}
            compactWidth={compactWidth}
            soundAllowed={soundAllowed}
            startedAt={requestId ? requestStarted.get(requestId) : undefined}
            onViewed={(viewed) => trackEvent(viewed.kind === "clip" ? "ark_snap_clip_viewed" : "ark_snap_viewed")}
        />
    );
}

// MARK: - Around me (`animaldex-around`)

/** The panel is its own chunk (the radar, its day, the atlas): a reply with none never loads it. */
const ArkAroundPanelLazy = lazy(() => import("@/components/ark/ark-around-panel").then((module) => ({default: module.ArkAroundPanel})));

/**
 * The animal's answer to "who's around you?" / "what's your day?" (AROUND-ME 2026-12-19, iOS `AnimalChatAroundBlock`): the radar of who
 * lives around it or its day, read from the Ark (`ArkAroundPanel` fetches itself). Only in the owner's own card chat (the context's card);
 * anywhere else, or when the read has nothing true to say, it draws nothing. A radar dot's button puts the @mention in the message bar.
 */
export function AnimalChatAroundBlock({spec}: {spec: AskAroundSpec}) {
    const context = useContext(AnimalChatBlockContext);
    const captureId = context?.captureId ?? null;
    const matchWords = useMatchWords();
    if (!context || !captureId) return null;
    return (
        <div
            role="group"
            aria-label={spec.show === "day" ? matchWords.chatAroundDay : matchWords.chatAroundWho}
            className="flex w-full max-w-[380px] flex-col border border-white/[0.06]"
            style={ASK_DIAGRAM_PANEL_STYLE}
            data-testid="chat-around"
            data-around={spec.show}
        >
            <SurfaceBoundary name="chat-around" resetKey={`${captureId}:${spec.show}`}>
                <Suspense fallback={<div className="h-[120px] animate-pulse rounded-inline bg-white/[0.04]" aria-hidden="true" />}>
                    <ArkAroundPanelLazy
                        captureId={captureId}
                        focus={spec.show}
                        centreName={context.animalName}
                        onMention={context.attachMention ?? undefined}
                    />
                </Suspense>
            </SurfaceBoundary>
        </div>
    );
}

// MARK: - The 3.6 Ark cards (`ark_card`)

/** The card renderer is its own chunk (the order card, the replay frame, the Circle): a reply with none never loads it. */
const ArkCardBlock = lazy(() => import("@/components/ask-animaldex/ark-card-block"));

/**
 * One `ark_card` (an order, the Circle, a friend, a recap, a warning): drawn by its variant's own component, and not at
 * all while its switch is off. The card's own words are the server's; the client's chrome is `cardWords`.
 */
export function AnimalChatArkCardBlock({card}: {card: ArkCard}) {
    // The boundary sits OUTSIDE the lazy chunk: a card that cannot load (a stale tab after a deploy) or draw is left out,
    // never the reply it sits under.
    return (
        <SurfaceBoundary name={`ark-card-${card.variant}`} resetKey={`${card.id}:${card.seq}`}>
            <Suspense fallback={null}>
                <ArkCardBlock card={card} />
            </Suspense>
        </SurfaceBoundary>
    );
}
