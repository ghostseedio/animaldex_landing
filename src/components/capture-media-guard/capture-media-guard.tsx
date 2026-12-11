"use client";

import {useEffect} from "react";
import {isCaptureMediaElement} from "@/lib/capture-media-guard";

/**
 * Keeps the browser's "Save image as…", long-press save sheet and
 * drag-to-desktop off capture photos and videos (owner 12-11). One document
 * listener, so every page and feed card is covered without each one opting in;
 * the CSS in globals.css does the same for iOS's long-press callout and
 * text/image selection. It is a deterrent: the credit that survives a save is
 * the one drawn on the photo itself (see capture-photo-branding.tsx).
 */
export default function CaptureMediaGuard() {
    useEffect(() => {
        const block = (event: Event) => {
            const target = event.target;
            if (target instanceof Element && isCaptureMediaElement(target)) {
                event.preventDefault();
            }
        };
        document.addEventListener("contextmenu", block, true);
        document.addEventListener("dragstart", block, true);
        return () => {
            document.removeEventListener("contextmenu", block, true);
            document.removeEventListener("dragstart", block, true);
        };
    }, []);

    return null;
}
