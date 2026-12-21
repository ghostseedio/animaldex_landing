"use client";

import dynamic from "next/dynamic";
import type {ArkTvPlayerWords} from "@/lib/ark-tv";

/**
 * The player, loaded when /ark/tv is opened and never with /ark or Talk (the Ark page's first-JS budget,
 * `ark-page-weight.test.ts`; hls.js is a further dynamic import inside it, only for an HLS stream a browser cannot play itself).
 * `ssr: false`: it needs the browser (the video element, local storage), and the page keeps a still frame of the same size until it arrives.
 */
const ArkTvPlayer = dynamic(() => import("@/components/ark-tv/ark-tv-player"), {
    ssr: false,
    loading: () => <div className="relative aspect-video max-h-[82vh] w-full overflow-hidden rounded-card bg-black" aria-busy="true"><div className="absolute inset-0 animate-pulse bg-white/[0.04]" /></div>
});

export default function ArkTvLoader({words}: {words: ArkTvPlayerWords}) {
    return <ArkTvPlayer words={words} />;
}
