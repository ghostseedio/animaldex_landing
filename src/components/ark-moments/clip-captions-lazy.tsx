"use client";

/**
 * The clip captions (`clip-captions.tsx`) loaded on demand: a page that plays an Ark moment clip adds only this stub to its
 * first JavaScript; the overlay, the loader and the toggle's words come in a later chunk, and only in the browser. A server
 * component (the video pages) uses this one too.
 */

import dynamic from "next/dynamic";

const ClipCaptions = dynamic(() => import("@/components/ark-moments/clip-captions"), {ssr: false});

export default ClipCaptions;
export type {ClipCaptionsProps} from "@/components/ark-moments/clip-captions";
