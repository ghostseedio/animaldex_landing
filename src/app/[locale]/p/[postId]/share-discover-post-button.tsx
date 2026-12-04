"use client";

import {useState} from "react";
import ShareSheet, {ShareTriggerGlyph} from "@/components/share/share-sheet";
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

    return (
        <>
            {compact ? (
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    aria-label={words.sharePost}
                    title={words.sharePost}
                    className="rounded-full p-1 text-white/60 transition hover:bg-white/5 hover:text-white"
                >
                    <ShareTriggerGlyph />
                </button>
            ) : (
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="inline-flex min-h-[3rem] items-center justify-center rounded-2xl border border-white/15 px-5 text-sm font-bold text-white transition hover:border-primary-300 hover:text-primary-100"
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
