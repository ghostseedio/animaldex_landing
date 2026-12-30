"use client";

import {useState} from "react";
import ShareSheet, {ShareTriggerGlyph, shareByPhone} from "@/components/share/share-sheet";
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
    /** The word on the button ("Share") in the profile's buttons row. */
    label?: string;
    words?: PageProfileWords;
}) {
    const [open, setOpen] = useState(false);

    return (
        <>
            <button
                type="button"
                onClick={async () => {
                    if (!(await shareByPhone({url, title, text}))) setOpen(true);
                }}
                aria-label={words.shareProfile}
                title={words.shareProfile}
                className={label ? "btn btn-second btn-sm w-full gap-2" : compact ? "btn-icon" : "btn btn-second gap-2"}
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
