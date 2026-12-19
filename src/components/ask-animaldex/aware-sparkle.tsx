"use client";

/**
 * ARK-AWARE's small celebration (a passed Warmup, an accepted step): a few sparks that ping twice over whatever holds it, then are still.
 * Nothing under reduced motion. `AwareCelebration` is the chat's own: the same sparks over the middle of the screen for two seconds.
 */

import {useEffect, useState} from "react";

const DOTS = [[8, 20], [22, 70], [40, 10], [58, 78], [74, 16], [88, 64], [94, 30]] as const;

export default function AwareSparkle() {
    return (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden" data-testid="ark-aware-sparkle">
            {DOTS.map(([left, top], index) => (
                <span key={index} className="absolute h-2 w-2 animate-ping rounded-full bg-primary-300/80" style={{left: `${left}%`, top: `${top}%`, animationDuration: "1.1s", animationIterationCount: 2, animationDelay: `${index * 70}ms`}} />
            ))}
        </span>
    );
}

/** The sparks over the chat for two seconds; a new `moment` (a counter) starts them again. */
export function AwareCelebration({moment}: {moment: number}) {
    const [shown, setShown] = useState(false);
    useEffect(() => {
        if (moment <= 0) return undefined;
        setShown(true);
        const timer = window.setTimeout(() => setShown(false), 2200);
        return () => window.clearTimeout(timer);
    }, [moment]);
    if (!shown) return null;
    return (
        <div className="pointer-events-none fixed inset-x-0 top-1/3 z-[70] mx-auto h-28 w-64" data-testid="ark-aware-celebration">
            <div className="relative h-full w-full">
                <AwareSparkle key={moment} />
            </div>
        </div>
    );
}
