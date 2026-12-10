"use client";

import {useState} from "react";
import ShareSheet, {ShareTriggerGlyph} from "@/components/share/share-sheet";
import {PAGE_PROFILE_WORDS_EN, type PageProfileWords} from "@/lib/page-profile-words";

export default function ShareProfileButton({
    url,
    title,
    text,
    compact = false,
    label,
    words = PAGE_PROFILE_WORDS_EN
}: {
    url: string;
    title: string;
    text?: string;
    compact?: boolean;
    /** C34-PROFILE: a labelled capsule ("Share") for the profile's buttons row; the caller styles it. */
    label?: string;
    words?: PageProfileWords;
}) {
    const [open, setOpen] = useState(false);

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label={words.shareProfile}
                title={words.shareProfile}
                className={label ? "" : compact
                    ? "grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-white/[0.05] text-white transition hover:bg-white/[0.1]"
                    : "inline-flex min-h-[3rem] items-center justify-center gap-2  border border-white/15 px-5 text-sm font-bold text-white transition hover:border-primary-300 hover:text-primary-100"}
            >
                <ShareTriggerGlyph />
                {label ?? (compact ? null : words.shareProfile)}
            </button>

            <ShareSheet
                open={open}
                onClose={() => setOpen(false)}
                url={url}
                title={title}
                text={text}
                embedDescription={words.shareEmbedDescription}
                repostDescription={words.shareRepostDescription}
            />
        </>
    );
}
