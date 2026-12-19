"use client";

/**
 * Talk nearby (owner 2026-12-19: "if we walk up to another user's animal, can we talk to it live? like speech bubbles show
 * above its head too"). While the reader steers or follows an animal in the 3D Ark, the nearest other animal within a
 * few metres gets a "Talk to a …" chip at the foot of the view; a tap opens its chat straight into the Ark's speech
 * bubbles (`openArkTalk(…, {collapsed: true})` through the page's one opener): its replies over ITS head, the reader's
 * words rising from the foot, the bar below to type or speak.
 *
 * Behind the animals' own chats (`loadArkTalkOn`: the `ark_talk_others` switch): with it off, no chip. Whether this
 * animal may be talked to (its owner's opt-out, an under-13 owner, its kind's chat instead) is the server's answer as
 * for any Talk: a refusal shows the chat's own card. Never while a chat is open. Nothing is sent until the tap.
 */

import {useEffect, useState} from "react";
import type {ArkAnimal, ArkSceneHandle} from "@/ark-scene/types";
import {loadArkTalkOn} from "@/components/ark/ark-talk-access";
import {useArkTalkTarget} from "@/components/ark/ark-talk-store";
import {getSpeciesImageRoute} from "@/lib/species-image-public";

/** Within this many metres (middle to middle) of the reader's animal. */
const NEAR_METRES = 14;

export default function ArkTalkNearby({scene, talk, onTalk}: {
    scene: () => ArkSceneHandle | null;
    /** "Talk". */
    talk: string;
    onTalk: (animal: ArkAnimal) => void;
}) {
    const chatOpen = Boolean(useArkTalkTarget());
    const [on, setOn] = useState(false);
    const [near, setNear] = useState<ArkAnimal | null>(null);

    useEffect(() => {
        let live = true;
        void loadArkTalkOn().then((value) => {
            if (live) setOn(value);
        });
        return () => {
            live = false;
        };
    }, []);

    useEffect(() => {
        if (!on || chatOpen) {
            setNear(null);
            return;
        }
        const look = () => {
            // (The one the reader steers, live or in the browser, or follows: the scene knows.)
            const handle = scene();
            const focusId = handle?.controlling?.() ?? handle?.speechFocus?.() ?? null;
            const animal = focusId ? handle?.nearestTo?.(focusId, NEAR_METRES)?.animal ?? null : null;
            // (Your own animals are your own chats, not someone met on the way.)
            setNear((current) => (animal && !animal.mine ? (current?.id === animal.id ? current : animal) : null));
        };
        look();
        const timer = window.setInterval(look, 700);
        return () => window.clearInterval(timer);
    }, [on, chatOpen, scene]);

    if (!near) return null;
    return (
        <button
            type="button"
            onClick={() => onTalk(near)}
            aria-label={`${talk}: ${near.name}`}
            className="rows-in pointer-events-auto absolute bottom-[calc(4.6rem+var(--ark-card-h,0px))] left-1/2 z-[3] flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-[rgba(10,14,20,0.82)] py-1.5 pl-1.5 pr-1.5 text-[14px] font-semibold text-white shadow-[0_12px_32px_rgba(0,0,0,0.4)] backdrop-blur-xl transition-transform hover:scale-[1.03] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8fa63]"
            data-testid="ark-talk-nearby"
        >
            {near.model_slug ? (
                // eslint-disable-next-line @next/next/no-img-element -- the artwork route redirects, which next/image refuses
                <img src={getSpeciesImageRoute(near.model_slug)} alt="" className="h-8 w-8 rounded-full bg-white/5 object-contain p-0.5" />
            ) : null}
            <span className="min-w-0 truncate">{near.name}</span>
            <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#c8fa63] px-3 py-1.5 text-[13px] font-bold text-[#0e140e]">
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true">
                    <path d="M4.5 4h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H10l-3.5 3v-3h-2a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
                </svg>
                {talk}
            </span>
        </button>
    );
}
