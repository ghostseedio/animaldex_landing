"use client";

import React, {useState} from "react";

/**
 * An animal's face on a card: its species' icon art in a soft circle, never AI art (chat avatars are species art). A plain
 * `<img>` (the art is a public file, already sized): a picture that will not load falls back to the empty circle, never a
 * broken-image mark. Decorative: the row it sits in carries the name for a screen reader.
 */
export default function ArkCardFace({url, size}: {url: string | null; size: number}) {
    const [failed, setFailed] = useState(false);
    return (
        <span className="relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-white/[0.06]" style={{width: size, height: size}} aria-hidden="true" data-testid="card-face">
            {url && !failed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={url} alt="" width={size} height={size} loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-contain p-[8%]" />
            ) : null}
        </span>
    );
}
