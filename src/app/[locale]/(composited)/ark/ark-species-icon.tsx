"use client";

/* eslint-disable @next/next/no-img-element */
import {useEffect, useState} from "react";
import {ARK_ICON_AGAIN_MS, ARK_ICON_TRIES, ARK_PLACEHOLDER_ICON} from "@/ark-scene/placeholder-icon";

/**
 * A species' icon art in the Ark's list and selection card. A missing or
 * failed file (some species have no icon yet) falls back to the Ark's generic
 * figure (the placeholder species' icon), never a broken image. One that was only turned away or lost on a weak network is
 * asked for again a little later (`arkIconFallback` does the same outside React).
 */
export default function ArkSpeciesIcon({src, size, className}: {src: string; size: number; className?: string}) {
    const [failed, setFailed] = useState({src: "", times: 0, waits: false});
    const times = failed.src === src ? failed.times : 0;
    const waits = failed.src === src && failed.waits;
    const shown = waits ? ARK_PLACEHOLDER_ICON : src;
    useEffect(() => {
        if (!waits || times > ARK_ICON_TRIES || src.startsWith("data:")) return;
        const timer = setTimeout(() => setFailed({src, times, waits: false}), ARK_ICON_AGAIN_MS);
        return () => clearTimeout(timer);
    }, [src, times, waits]);
    return (
        <img
            src={shown}
            alt=""
            width={size}
            height={size}
            loading="lazy"
            className={className}
            onError={() => {
                if (!waits) setFailed({src, times: times + 1, waits: true});
            }}
        />
    );
}
