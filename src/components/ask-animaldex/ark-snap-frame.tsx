/**
 * The frame of an animal's still from the Ark in a chat (ARK-SNAPS, 2026-12-14): the picture at 4:5 in the panel the
 * other drawings use (`animal-chat-blocks.tsx`), its caption ("On the Ark · 40 min. ago") under it, the whole of it one
 * link that opens the Ark on the animal. Pure over what it is given and light on imports (the app's `Link` and the
 * panel's style come in as props), so it is rendered in a unit test without a page around it.
 */

import React, {type ComponentType, type CSSProperties, type ReactNode} from "react";
import {ARK_SNAP_ASPECT, ARK_SNAP_CLIP_ASPECT, type ArkSnap} from "@/lib/ark-snap";

/** The still's width cap: the reply column's width up to this, at 4:5. */
export const ARK_SNAP_MAX_WIDTH = 360;
/** A clip's: 9:16 is tall, so it is narrower (270 px wide is 480 px tall). */
export const ARK_SNAP_CLIP_MAX_WIDTH = 270;

/** What the frame asks of a link: the app's `Link` in the chat, a plain anchor in a test. */
export type ArkSnapLinkProps = {href: string; "aria-label": string; className: string; style: CSSProperties; children: ReactNode};

export default function ArkSnapFrame({snap, caption, label, href, link: LinkTag, panelStyle}: {
    snap: ArkSnap;
    caption: string | null;
    /** What a screen reader says for the whole link (the animal, the caption, what it is doing). */
    label: string;
    href: string;
    link: ComponentType<ArkSnapLinkProps>;
    panelStyle: CSSProperties;
}) {
    return (
        <LinkTag
            href={href}
            aria-label={label}
            className="flex w-full flex-col gap-2"
            style={panelStyle}
            data-testid="chat-snap"
            data-snap={snap.id}
        >
            <span
                aria-hidden="true"
                className="relative block w-full overflow-hidden bg-black/20"
                style={{borderRadius: "var(--r-inline)", maxWidth: ARK_SNAP_MAX_WIDTH, aspectRatio: String(ARK_SNAP_ASPECT)}}
            >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={snap.imageUrl} alt="" width={snap.width} height={snap.height} decoding="async" className="block h-full w-full object-cover" />
            </span>
            {caption ? (
                <span aria-hidden="true" className="text-[11px] font-medium leading-4 text-ink-400">{caption}</span>
            ) : null}
        </LinkTag>
    );
}

/**
 * While a still is being taken (the request form of the fence): the same panel and the same 4:5 slot (9:16 for a clip), "Taking a photo…"
 * in the middle, one quiet pulse (still under reduced motion). It is a status, announced once; it goes (or becomes the
 * still) when the server answers, and goes without a word when the photo fails.
 */
export function ArkSnapPending({label, panelStyle, clip = false}: {label: string; panelStyle: CSSProperties; /** A clip being filmed: the slot is 9:16. */ clip?: boolean}) {
    return (
        <div className="flex w-full flex-col gap-2" style={panelStyle} role="status" aria-live="polite" aria-label={label} data-testid="chat-snap-pending">
            <div
                className="grid w-full place-items-center bg-black/20"
                style={{borderRadius: "var(--r-inline)", maxWidth: clip ? ARK_SNAP_CLIP_MAX_WIDTH : ARK_SNAP_MAX_WIDTH, aspectRatio: String(clip ? ARK_SNAP_CLIP_ASPECT : ARK_SNAP_ASPECT)}}
            >
                <span aria-hidden="true" className="px-4 text-center text-[13px] font-medium leading-5 text-ink-400 motion-safe:animate-pulse">{label}</span>
            </div>
        </div>
    );
}
