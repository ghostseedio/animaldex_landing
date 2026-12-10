"use client";

import {useRef, useState} from "react";
import type {GuidePromoVideo as GuideVideo} from "@/lib/virtual-wildlife-guides";

/**
 * A guide page's first thing (C34-PROFILE, CONTRACT §5): the author's video, playing muted on its own; a tap turns the
 * sound on (and off again). Browsers only autoplay muted video, so "Tap for sound" says how to hear it.
 */
export default function GuideHeroVideo({video, label}: {video: GuideVideo; label: string}) {
    const ref = useRef<HTMLVideoElement>(null);
    const [muted, setMuted] = useState(true);
    return (
        <div className="relative w-full bg-black" data-testid="guide-hero-video">
            <video
                ref={ref}
                src={video.url}
                poster={video.posterUrl}
                autoPlay
                muted={muted}
                loop
                playsInline
                preload="metadata"
                className="mx-auto block max-h-[70vh] w-full"
                style={{aspectRatio: video.width && video.height ? `${video.width} / ${video.height}` : "9 / 16"}}
                onClick={() => {
                    const next = !muted;
                    setMuted(next);
                    if (ref.current) {
                        ref.current.muted = next;
                        void ref.current.play().catch(() => undefined);
                    }
                }}
            />
            {muted ? (
                <span className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-[13px] font-semibold text-white">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M11 5 6 9H3v6h3l5 4V5Z" />
                        <path d="m22 9-6 6M16 9l6 6" />
                    </svg>
                    {label}
                </span>
            ) : null}
        </div>
    );
}
