"use client";

import {useEffect, useRef, useState} from "react";
import {VIDEO_SECONDARY_ACTION} from "@/components/video-page/styles";

/** Share a link: the device's share sheet where there is one, else the link copied (and said so). */
export default function ShareVideoButton({url, title, label, copiedLabel, className = VIDEO_SECONDARY_ACTION}: {url: string; title: string; label: string; copiedLabel: string; className?: string}) {
    const [copied, setCopied] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => () => {
        if (timer.current) clearTimeout(timer.current);
    }, []);

    const share = async () => {
        if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
            try {
                await navigator.share({url, title});
                return;
            } catch (error) {
                // Closing the share sheet is a choice, not a failure; any other failure falls back to the copy.
                if (error instanceof DOMException && error.name === "AbortError") return;
            }
        }
        try {
            await navigator.clipboard.writeText(url);
        } catch {
            return;
        }
        setCopied(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 2200);
    };

    return (
        <>
            <button type="button" onClick={share} className={className}>
                {copied ? copiedLabel : label}
            </button>
            <span role="status" aria-live="polite" className="sr-only">{copied ? copiedLabel : ""}</span>
        </>
    );
}
