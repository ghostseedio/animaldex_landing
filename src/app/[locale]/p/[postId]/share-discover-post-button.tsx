"use client";

import {useState} from "react";
import ShareSheet, {ShareTriggerGlyph, shareByPhone} from "@/components/share/share-sheet";
import {useAppHomeWords} from "@/lib/app-home-words-context";

export default function ShareDiscoverPostButton({
    url,
    title,
    text,
    compact = false
}: {
    url: string;
    title: string;
    text?: string;
    compact?: boolean;
}) {
    const [open, setOpen] = useState(false);
    // The page's `appHome` words (English where a page gives none).
    const words = useAppHomeWords();
    const share = async () => {
        if (!(await shareByPhone({url, title, text}))) setOpen(true);
    };

    return (
        <>
            {compact ? (
                <button
                    type="button"
                    onClick={share}
                    aria-label={words.sharePost}
                    title={words.sharePost}
                    className="rounded-full p-1 text-white/60 transition hover:bg-white/5 hover:text-white"
                >
                    <ShareTriggerGlyph />
                </button>
            ) : (
                <button
                    type="button"
                    onClick={share}
                    className="btn btn-second"
                >
                    {words.sharePost}
                </button>
            )}

            <ShareSheet
                open={open}
                onClose={() => setOpen(false)}
                url={url}
                title={title}
                text={text}
                embedDescription={words.shareEmbedPostDescription}
                repostDescription={words.shareRepostDescription}
                words={words}
            />
        </>
    );
}
