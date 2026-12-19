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
 * 40 min. ago" under it, and a tap opens the Ark on the animal. A snap the
 * server does not know, a failed read or a picture that will not load draws
 * nothing.
 *
 * The web port of `AnimalChatBlocks.swift` (AnimalDex, 2026-11-07).
 */

import SurfaceBoundary from "@/components/error-boundary";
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
import {askIsSpeciesArt, askSpeciesArtSlug, type AskImageSpec, type AskLoopSpec, type AskSnapSpec} from "@/lib/ask-animaldex/visuals";
import Link from "@/app/[locale]/_components/link";
import ArkSnapFrame, {ArkSnapPending} from "@/components/ask-animaldex/ark-snap-frame";
import ArkSnapClipFrame from "@/components/ask-animaldex/ark-snap-clip";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
import type {OrderRead} from "@/lib/ark-cards/reads";
import type {ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkCard} from "@/lib/ark-cards/types";
import {
    ARK_SNAP_FOR_REQUEST_RPC,
    ARK_SNAP_RPC,
    arkSnapAge,
    arkSnapCaption,
    arkSnapHref,
    arkSnapLabel,
    arkSnapPendingLabel,
    arkSnapRequestMode,
    arkSnapSoundLabel,
    createArkSnapReader,
    createArkSnapRequestReader,
    type ArkSnap,
    type ArkSnapRequestMode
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
    /** The reader's language, for the age under a snap ("40 min. ago"); left out: English. */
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

/** Stills proven to load, by address, for the page's lifetime (so a remount draws at once). */
const stillsLoaded = new Set<string>();

/**
 * The snap once it is read and its picture has loaded; null before, and for ever for a snap the server does not know,
 * a read that failed or a picture that will not load. The picture is loaded off screen first, so a missing still never
 * shows as a broken frame.
 */
function useArkSnap(snapId: string, read: (snapId: string) => Promise<ArkSnap | null>): ArkSnap | null {
    const [snap, setSnap] = useState<ArkSnap | null>(() => {
        if (read !== readPublicSnap) return null;
        const known = arkSnapReader.peek(snapId);
        return known && stillsLoaded.has(known.imageUrl) ? known : null;
    });

    useEffect(() => {
        let current = true;
        void read(snapId).then((found) => {
            if (!current) return;
            if (!found) {
                setSnap(null);
                return;
            }
            if (stillsLoaded.has(found.imageUrl)) {
                setSnap(found);
                return;
            }
            const probe = new window.Image();
            probe.onload = () => {
                stillsLoaded.add(found.imageUrl);
                if (current) setSnap(found);
            };
            // A picture that will not load is nothing; the next reply can try again.
            probe.onerror = () => undefined;
            probe.src = found.imageUrl;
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

type SnapRequestOutcome = {state: "waiting"} | {state: "gone"} | {state: "done"; snap: ArkSnap};

/**
 * The still a request becomes: "waiting" while the server takes the photo, the snap once it is done and its picture has
 * loaded, "gone" for good when it failed, timed out or its picture will not load (the placeholder is then removed and
 * nothing is drawn).
 */
function useArkSnapRequest(requestId: string, mode: ArkSnapRequestMode | null, wait: (requestId: string, mode: ArkSnapRequestMode | null) => Promise<ArkSnap | null>): SnapRequestOutcome {
    const [outcome, setOutcome] = useState<SnapRequestOutcome>(() => {
        if (wait !== waitForPublicSnap) return {state: "waiting"};
        const known = arkSnapRequestReader.peek(requestId);
        if (known === null) return {state: "gone"};
        return known && stillsLoaded.has(known.imageUrl) ? {state: "done", snap: known} : {state: "waiting"};
    });

    useEffect(() => {
        let current = true;
        void wait(requestId, mode).then((found) => {
            if (!current) return;
            if (!found) {
                setOutcome({state: "gone"});
                return;
            }
            if (stillsLoaded.has(found.imageUrl)) {
                setOutcome({state: "done", snap: found});
                return;
            }
            const probe = new window.Image();
            probe.onload = () => {
                stillsLoaded.add(found.imageUrl);
                if (current) setOutcome({state: "done", snap: found});
            };
            // A picture that will not load is nothing.
            probe.onerror = () => {
                if (current) setOutcome({state: "gone"});
            };
            probe.src = found.imageUrl;
        });
        return () => {
            current = false;
        };
    }, [requestId, mode, wait]);

    return outcome;
}

/** The snap, drawn: the picture ("On the Ark · 40 min. ago", a tap into the Ark), or for a clip the film in the moments' player. */
function ChatSnapStill({snap}: {snap: ArkSnap}) {
    const context = useContext(AnimalChatBlockContext);
    const [failed, setFailed] = useState(false);
    const age = arkSnapAge(snap.takenAt, context?.locale || "en");
    const caption = arkSnapCaption(context?.snapCaption, age);
    // The engine's activity word ("asleep") is English, so the label does not carry it into another language.
    const label = arkSnapLabel(context?.animalName, caption, null);
    if (snap.kind === "clip") {
        // A film that will not play is nothing, not a broken player.
        if (failed) return null;
        return (
            <ArkSnapClipFrame
                snap={snap}
                caption={caption}
                label={label}
                soundLabel={arkSnapSoundLabel(context?.snapSound)}
                href={arkSnapHref(snap)}
                link={Link}
                panelStyle={ASK_DIAGRAM_PANEL_STYLE}
                onFail={() => setFailed(true)}
            />
        );
    }
    return (
        <ArkSnapFrame
            snap={snap}
            caption={caption}
            label={label}
            href={arkSnapHref(snap)}
            link={Link}
            panelStyle={ASK_DIAGRAM_PANEL_STYLE}
        />
    );
}

/** A finished still, by its id: nothing until it is read and its picture has loaded, and nothing for ever if it is not there. */
function ChatSnapById({snapId}: {snapId: string}) {
    const context = useContext(AnimalChatBlockContext);
    const snap = useArkSnap(snapId, context?.readSnap ?? readPublicSnap);
    return snap ? <ChatSnapStill snap={snap} /> : null;
}

/** A still being taken (or a clip being filmed), by its request's id: "Taking a photo…" ("Filming…") in the same slot, then the still (the film), or nothing if it fails. */
function ChatSnapByRequest({requestId, kind, event}: {requestId: string; kind: "clip" | "pov" | null; event: string | null}) {
    const context = useContext(AnimalChatBlockContext);
    // A clip with an event is a replay of something the Ark recorded: the same "Filming…" and player, but a longer wait.
    const mode = arkSnapRequestMode(kind, event);
    const outcome = useArkSnapRequest(requestId, mode, context?.readSnapRequest ?? waitForPublicSnap);
    if (outcome.state === "gone") return null;
    if (outcome.state === "done") return <ChatSnapStill snap={outcome.snap} />;
    return (
        <ArkSnapPending
            label={arkSnapPendingLabel(mode, {taking: context?.snapTaking, filming: context?.snapFilming})}
            panelStyle={ASK_DIAGRAM_PANEL_STYLE}
            clip={mode === "replay" /* ARK-CLIPS: a live clip is the stills' 4:5; a replay is 9:16 */}
        />
    );
}

/**
 * The animal's own still from the Ark, in either form of the fence: a finished one by its id (nothing for one the server
 * does not know, a failed read or a still that will not load), or one being taken by its request (a placeholder, then the
 * still, or nothing). A drawn still has "On the Ark · 40 min. ago" under it and a tap into the Ark.
 */
export function AnimalChatSnapBlock({spec}: {spec: AskSnapSpec}) {
    if (spec.snap) return <ChatSnapById snapId={spec.snap} />;
    if (spec.request) return <ChatSnapByRequest requestId={spec.request} kind={spec.kind} event={spec.event} />;
    return null;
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
