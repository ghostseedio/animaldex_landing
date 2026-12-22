"use client";

/**
 * `ArkSnapPhoto`: one Ark photo (or film) of an animal as the chat and the order card draw it (SNAP-FIX and ARK-CLIPS 2026-12-19,
 * the web port of iOS `AnimalChatSnapBlock`'s drawing). The caller reads the picture (a snap read, or a request's wait); this
 * draws what the read stands at, in the app's one way:
 *
 *   state "pending"  the developing slot: the photo's own 4:5 frame with a sheen and the caption row ("Taking a photo…",
 *                    "Still developing…" after 25 s; "Filming…" for a film) so the photo takes its place with nothing moving;
 *   state "ready"    the photo fading in over the sheen (`snap` is set), a tap opens it full screen (zoom, pan, pull down,
 *                    Share), the caption row ("On the Ark · 40 minutes ago", "Where I am · …", "A portrait of my kind") opens
 *                    the Ark on the animal; a film plays muted in the same frame with a "silent · 0:06" chip, a tap opens it
 *                    full screen with sound;
 *   state "missed"   one quiet honest line, "Couldn't get a clear shot. Try again in a bit.", and "Try again" when `onRetry` is set
 *                    (the owner's own chat);
 *   state "none"     nothing (no frame, no raw JSON).
 *
 * A picture that will not load turns into the missed line by itself (its "Try again" reads it again). Words come from the
 * reader's `snap*` match words (`useMatchWords`), `words` overrides any of them (the chat passes its own caption, taking and
 * filming words). Edge to edge, like iOS: no panel around it.
 */

import React, {useCallback, useMemo, useState, type ComponentType} from "react";
import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import ArkSnapFrame, {ArkSnapMissed, ArkSnapPending, arkSnapSlotWidth, type ArkSnapLinkProps} from "@/components/ask-animaldex/ark-snap-frame";
import ArkSnapClipFrame from "@/components/ask-animaldex/ark-snap-clip";
import {ArkSnapClipViewer, ArkSnapViewer} from "@/components/ask-animaldex/ark-snap-viewer";
import type {MatchWords} from "@/lib/match-words";
import {
    ARK_SNAP_CAPTION_EN,
    ARK_SNAP_DEVELOPING_EN,
    ARK_SNAP_FILMING_EN,
    ARK_SNAP_TAKING_EN,
    arkSnapCaptionFor,
    arkSnapHref,
    arkSnapSpoken,
    type ArkSnap
} from "@/lib/ark-snap";

/** Where the photo stands. */
export type ArkSnapPhotoState = "pending" | "ready" | "missed" | "none";

/** Every word the photo says (all reader's words: `snap*` match words, and the chat's `companions.ark.snap` ones). */
export type ArkSnapPhotoWords = {
    taking: string;
    filming: string;
    developing: string;
    missedPhoto: string;
    missedClip: string;
    tryAgain: string;
    /** "On the Ark · {age}" */
    caption: string;
    /** "Where I am · {age}" */
    place: string;
    portrait: string;
    moment: string;
    opensArk: string;
    close: string;
    share: string;
    soundOn: string;
    tapForSound: string;
    photoOf: string;
    photoOfIt: string;
    videoOf: string;
    videoOfIt: string;
    placeOf: string;
};

/**
 * The words from the reader's match words, the chat's own caption / taking / filming words laid over them (they live in
 * `companions.ark.snap`, left out: English).
 */
export function arkSnapPhotoWords(match: MatchWords, chat?: {caption?: string | null; taking?: string | null; filming?: string | null}): ArkSnapPhotoWords {
    const pick = (word: string | null | undefined, fallback: string) => (word && word.trim() ? word : fallback);
    return {
        taking: pick(chat?.taking, ARK_SNAP_TAKING_EN),
        filming: pick(chat?.filming, ARK_SNAP_FILMING_EN),
        developing: pick(match.snapDeveloping, ARK_SNAP_DEVELOPING_EN),
        missedPhoto: match.snapMissedPhoto,
        missedClip: match.snapMissedClip,
        tryAgain: match.tryAgain,
        caption: pick(chat?.caption, ARK_SNAP_CAPTION_EN),
        place: match.snapPlace,
        portrait: match.snapPortrait,
        moment: match.snapMoment,
        opensArk: match.snapOpensArk,
        close: match.snapClose,
        share: match.snapShare,
        soundOn: match.snapSoundOn,
        tapForSound: match.snapTapForSound,
        photoOf: match.snapPhotoOf,
        photoOfIt: match.snapPhotoOfIt,
        videoOf: match.snapVideoOf,
        videoOfIt: match.snapVideoOfIt,
        placeOf: match.snapPlaceOf
    };
}

/** A plain anchor, for a caller with no router (a test, a gallery). */
function PlainAnchor({href, children, ...rest}: ArkSnapLinkProps) {
    return <a href={href} aria-label={rest["aria-label"]} className={rest.className} style={rest.style} data-testid={rest["data-testid"]}>{children}</a>;
}

export type ArkSnapPhotoProps = {
    /** The read of the picture: set when `state` is "ready". */
    snap: ArkSnap | null;
    state: ArkSnapPhotoState;
    /** The animal's name, for what a screen reader says. */
    animalName?: string | null;
    /** The reader's language, for the age ("40 minutes ago"); left out: English. */
    locale?: string | null;
    /** A film is being made (pending / missed words, the film camera). */
    film?: boolean;
    /** The slot is the tall 9:16 one (a replay being made); a photo and a live film take the 4:5 one. */
    tall?: boolean;
    /** Any of the words, over the reader's own (a blank or missing one is the reader's). */
    words?: {[K in keyof ArkSnapPhotoWords]?: string | null};
    /** The caption opens the Ark on the animal: this, or (left out) a link to `href` / the Ark focused on the snap's animal. */
    onOpenArk?: (() => void) | null;
    href?: string | null;
    /** The app's `Link` (adds the locale); left out: a plain anchor. */
    link?: ComponentType<ArkSnapLinkProps>;
    /** "Try again" under the missed line (the owner's own chat); null: no button. */
    onRetry?: (() => Promise<void> | void) | null;
    /** One width for any kind: the call's small card. */
    compactWidth?: number | null;
    /** False on a call: the film plays silent in full screen too. */
    soundAllowed?: boolean;
    /** When the wait began, so a remount keeps the "Still developing…" clock. */
    startedAt?: number;
    /** The clock the age reads (a fixture page pins it). */
    now?: number;
    /** Called when the picture opens full screen (analytics). */
    onViewed?: (snap: ArkSnap) => void;
};

export default function ArkSnapPhoto({
    snap, state, animalName = null, locale = null, film = false, tall = false, words: override, onOpenArk = null, href = null, link, onRetry = null,
    compactWidth = null, soundAllowed = true, startedAt, now, onViewed
}: ArkSnapPhotoProps) {
    const match = useMatchWords();
    const words = useMemo(() => ({...arkSnapPhotoWords(match), ...stripUndefined(override)}), [match, override]);
    const [viewing, setViewing] = useState(false);
    // The picture would not load (or the film would not play): the missed line, until "Try again" reads it again.
    const [broken, setBroken] = useState<string | null>(null);

    const isBroken = snap !== null && broken === snap.id;
    const retryBroken = useCallback(() => setBroken(null), []);
    const retry = isBroken ? retryBroken : onRetry;
    const isFilm = film || Boolean(snap && snap.kind === "clip");

    if (state === "none") return null;

    if (state === "pending") {
        return (
            <ArkSnapPending
                label={film ? words.filming : words.taking}
                developing={words.developing}
                film={film}
                tall={tall}
                compactWidth={compactWidth}
                startedAt={startedAt}
            />
        );
    }

    if (state === "missed" || !snap || isBroken) {
        return (
            <ArkSnapMissed
                text={isFilm ? words.missedClip : words.missedPhoto}
                tryAgain={words.tryAgain}
                film={isFilm}
                onRetry={retry}
                maxWidth={arkSnapSlotWidth(false, compactWidth)}
            />
        );
    }

    const caption = arkSnapCaptionFor(snap, {caption: words.caption, place: words.place, portrait: words.portrait, moment: words.moment}, locale || "en", now);
    const label = arkSnapSpoken(snap, animalName, caption, words);
    const openArk = onOpenArk ?? null;
    const target = href ?? arkSnapHref(snap);
    const open = () => {
        onViewed?.(snap);
        setViewing(true);
    };
    const viewerWords = {close: words.close, share: words.share, soundOn: words.soundOn, tapForSound: words.tapForSound};
    const close = () => setViewing(false);
    const isClip = snap.kind === "clip" && Boolean(snap.videoUrl);

    return (
        <>
            {isClip ? (
                <ArkSnapClipFrame
                    snap={snap}
                    caption={caption}
                    label={label}
                    href={target}
                    link={link ?? PlainAnchor}
                    onOpenArk={openArk}
                    opensArk={words.opensArk}
                    onOpen={open}
                    onFail={() => setBroken(snap.id)}
                    compactWidth={compactWidth}
                />
            ) : (
                <ArkSnapFrame
                    snap={snap}
                    caption={caption}
                    label={label}
                    href={target}
                    link={link ?? PlainAnchor}
                    onOpenArk={openArk}
                    opensArk={words.opensArk}
                    onOpen={open}
                    onPictureFailed={() => setBroken(snap.id)}
                    compactWidth={compactWidth}
                />
            )}
            {viewing ? (
                isClip
                    ? <ArkSnapClipViewer snap={snap} caption={caption} label={label} words={viewerWords} soundAllowed={soundAllowed} onClose={close} />
                    : <ArkSnapViewer snap={snap} caption={caption} label={label} words={viewerWords} onClose={close} />
            ) : null}
        </>
    );
}

function stripUndefined(value: {[K in keyof ArkSnapPhotoWords]?: string | null} | undefined): Partial<ArkSnapPhotoWords> {
    if (!value) return {};
    return Object.fromEntries(Object.entries(value).filter(([, word]) => typeof word === "string" && word.trim().length > 0)) as Partial<ArkSnapPhotoWords>;
}
