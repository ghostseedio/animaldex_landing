"use client";

import React from "react";
import ArkSnapPhoto, {type ArkSnapPhotoWords} from "@/components/ask-animaldex/ark-snap-photo";
import type {ArkOrderPhoto} from "@/lib/ark-cards/types";

/** The chat's own words for its photos (`companions.ark.snap`: the caption, "Taking a photo…", "Filming…"); any may be missing. */
export type OrderPhotoChatWords = {caption?: string | null; taking?: string | null; filming?: string | null};

/** Only the words that are there: the photo's own (the reader's match words) fill the rest. */
export function orderPhotoWords(chat: OrderPhotoChatWords | null | undefined): Partial<ArkSnapPhotoWords> {
    const words: Partial<ArkSnapPhotoWords> = {};
    if (chat?.caption?.trim()) words.caption = chat.caption;
    if (chat?.taking?.trim()) words.taking = chat.taking;
    if (chat?.filming?.trim()) words.filming = chat.filming;
    return words;
}

/**
 * The animal where the order left it (lane ORDER-ETA, iOS `ArkOrderResultPhoto`; server switch `ark_order_photos`): a real Ark still,
 * taken right after an engine-layer order settled (scene orders have the replay instead). While it is being taken, the developing
 * slot (the snaps' own frame, sheen and words: "Taking a photo…", "Still developing…" after 25 s); then the photo fades in and a tap
 * opens it full screen (zoom, share). When none came, nothing is drawn: the animal's account is the content. The drawing is the
 * chat's own `ArkSnapPhoto`, so the captions follow SNAP-ROBUST's rules ("On the Ark · …", "Where I am · …" for a still of its place,
 * "A portrait of my kind"). Unlike the chat's photo, its caption is plain words (iOS draws no chevron here).
 */
export default function OrderResultPhoto({photo, animalName, locale, now, chatWords, onViewed}: {
    photo: ArkOrderPhoto;
    animalName: string;
    locale: string;
    /** A pinned clock (a fixture page); left out: now. */
    now?: number;
    /** The chat's own caption / taking / filming words; left out: the reader's match words. */
    chatWords?: OrderPhotoChatWords | null;
    onViewed?: () => void;
}) {
    if (photo.state === "none") return null;
    if (photo.state === "ready" && !photo.snap) return null;
    return (
        <div data-testid="order-photo" data-state={photo.state}>
            <ArkSnapPhoto
                snap={photo.snap}
                state={photo.state}
                animalName={animalName}
                locale={locale}
                now={now}
                words={orderPhotoWords(chatWords)}
                // An empty address is "no link": the caption is words, as on iOS (the chat's photo links to the Ark).
                href=""
                onViewed={onViewed ? () => onViewed() : undefined}
            />
        </div>
    );
}
