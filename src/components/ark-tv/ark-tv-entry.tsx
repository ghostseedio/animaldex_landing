"use client";

import Link from "@/app/[locale]/_components/link";
import {useArkTvConfig} from "@/components/ark-tv/use-ark-tv-config";
import {ARK_TV_PATH, type ArkTvWords} from "@/lib/ark-tv";

/** A small television: a rounded screen on two feet. */
export function ArkTvIcon({className = "h-5 w-5"}: {className?: string}) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="5" width="18" height="12.5" rx="2.5" />
            <path d="m10.2 8.9 4.2 2.35-4.2 2.35z" />
            <path d="M8 21h8M12 17.5V21" />
        </svg>
    );
}

/**
 * "Watch Ark TV" (ARK-TV-APP): a small link into /ark/tv, drawn only once the server says Ark TV is on for this reader
 * (`useArkTvConfig`, asked after the page is drawn and kept five minutes), so nothing shows while it is off, while the answer is
 * unknown or when it fails. Used on the Talk page; the Ark's More panel draws its own row from the same hook.
 */
export default function ArkTvEntry({words, className = ""}: {words: Pick<ArkTvWords, "watch" | "subtitle">; className?: string}) {
    const {state, config} = useArkTvConfig({idle: true});
    if (state !== "ready" || !config) return null;
    return (
        <Link
            href={ARK_TV_PATH}
            data-testid="ark-tv-entry"
            className={`flex items-center gap-3 rounded-card border border-white/10 bg-white/[0.03] px-3.5 py-3 transition-colors hover:bg-white/[0.06] active:bg-white/[0.09] ${className}`}
        >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-300/15 text-primary-300"><ArkTvIcon /></span>
            <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold leading-5 text-white">{words.watch}</span>
                <span className="block text-[13px] leading-[18px] text-ink-300">{words.subtitle}</span>
            </span>
            <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-ink-400" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m7.5 4.5 5.5 5.5-5.5 5.5" /></svg>
        </Link>
    );
}
