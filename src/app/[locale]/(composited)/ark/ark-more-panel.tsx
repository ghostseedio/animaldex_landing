"use client";

import React from "react";
import Link from "@/app/[locale]/_components/link";
import type {ArkMoreMenu, ArkWorldToolsProps} from "@/app/[locale]/(composited)/ark/ark-world-tools";
import type {ArkWords} from "@/lib/ark-words";
import {toggleArkTalkBubbles, useArkTalkBubbles} from "@/components/ark/ark-talk-bubbles";
import {ArkTvIcon} from "@/components/ark-tv/ark-tv-entry";
import {useArkTvConfig} from "@/components/ark-tv/use-ark-tv-config";
import {ARK_TV_PATH, arkTvWordsOf} from "@/lib/ark-tv";

/**
 * The toolbar's "More" panel's rows (the owner's UI clean-up, 12-05; `ark-world-tools.tsx` MoreMenu): View, Watch and
 * About the Ark. Its own chunk, loaded with the panel's first opening (the page's first JS budget,
 * `ark-page-weight.test.ts`): the toolbar's icons are handed in, so it imports nothing of the toolbar's.
 */

function EyeIcon({on}: {on: boolean}) {
    return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {on ? <path d="M7 7h10v10H7z" /> : <><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z" /><circle cx="12" cy="12" r="2.6" /></>}
        </svg>
    );
}

function ClipIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 6h13v12H3z" />
            <path d="m16 10 5-3v10l-5-3z" />
        </svg>
    );
}

function InfoIcon() {
    return (
        <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true">
            <circle cx="10" cy="10" r="7.5" />
            <path d="M10 9v4.5M10 6.4v.1" />
        </svg>
    );
}

const ROW = `flex min-h-11 md:min-h-10 w-full items-center gap-3 px-3.5 text-start text-[13px] font-semibold text-white/85 transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#c8fa63]`;

/** A row of the menu: an action (the menu closes) or a switch (its state on the end, a square track). */
function MenuRow({icon, label, hint, on, onPick, testId}: {icon: React.ReactNode; label: string; hint?: string; on?: boolean; onPick: () => void; testId?: string}) {
    const isSwitch = on !== undefined;
    return (
        <button type="button" role={isSwitch ? "switch" : undefined} aria-checked={isSwitch ? on : undefined} title={hint ? `${label}: ${hint}` : undefined} data-testid={testId} onClick={onPick} className={`${ROW} ${on ? "text-[#e4ffb0]" : ""}`}>
            <span className="flex w-5 shrink-0 justify-center">{icon}</span>
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {isSwitch ? (
                <span aria-hidden="true" className={`flex h-4 w-7 shrink-0 items-center border p-0.5 transition-colors ${on ? "justify-end border-[#c8fa63] bg-[#c8fa63]/25" : "justify-start border-white/30"}`}>
                    <span className={`h-2.5 w-2.5 ${on ? "bg-[#c8fa63]" : "bg-white/50"}`} />
                </span>
            ) : null}
        </button>
    );
}

function Group({title, children}: {title: string; children: React.ReactNode}) {
    return (
        <div role="group" aria-label={title} className="border-t border-white/[0.08] pb-1 first:border-t-0">
            <p aria-hidden="true" className="px-3.5 pb-1 pt-2.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/70">{title}</p>
            {children}
        </div>
    );
}

/** SPEECH-BUBBLES: a speech bubble with its tail. */
function BubbleIcon() {
    return (
        <svg viewBox="0 0 20 20" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinejoin="round" aria-hidden="true">
            <path d="M4.5 4h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H10l-3.5 3v-3h-2a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
            <path d="M6.5 8.5h7M6.5 11h4.5" strokeLinecap="round" />
        </svg>
    );
}

type Props = {
    more: ArkMoreMenu;
    lite: ArkWorldToolsProps["lite"];
    lines: ArkWorldToolsProps["lines"];
    photo: ArkWorldToolsProps["photo"];
    words: ArkWords;
    /** An action: the menu closes, then it runs. */
    pick: (action: () => void) => () => void;
    close: () => void;
    icons: {lite: React.ReactNode; lines: React.ReactNode; camera: React.ReactNode};
};

/** ARK-TV-APP: "Watch Ark TV", a row under Watch, drawn only once the server says Ark TV is on for this reader (asked when the panel opens). */
function ArkTvRow({words, close}: {words: ArkWords; close: () => void}) {
    const {state, config} = useArkTvConfig();
    if (state !== "ready" || !config) return null;
    const label = arkTvWordsOf(words.tv).watch;
    return (
        <Link href={ARK_TV_PATH} data-testid="ark-more-tv" onClick={close} className={ROW}>
            <span className="flex w-5 shrink-0 justify-center"><ArkTvIcon className="h-[18px] w-[18px]" /></span>
            <span className="min-w-0 flex-1 truncate">{label}</span>
        </Link>
    );
}

export default function ArkMorePanel({more, lite, lines, photo, words, pick, close, icons}: Props) {
    const t = more.words;
    // SPEECH-BUBBLES: the setting, from the chat's store (the page's own chunk sets it: `ark-speech-host.tsx`).
    const bubbles = useArkTalkBubbles();
    return (
        <>
            <Group title={t.view}>
                {lite ? <MenuRow icon={icons.lite} label={words.lite.label} hint={lite.auto ? `${words.lite.hint} (${words.lite.auto})` : words.lite.hint} on={lite.on} onPick={pick(lite.onToggle)} testId="ark-more-lite" /> : null}
                {lines ? <MenuRow icon={icons.lines} label={lines.label} hint={lines.hint} on={lines.on} onPick={pick(lines.onToggle)} testId="ark-lines-toggle" /> : null}
                {bubbles ? <MenuRow icon={<BubbleIcon />} label={bubbles.words.label} hint={bubbles.words.hint} on={bubbles.on} onPick={pick(toggleArkTalkBubbles)} testId="ark-bubbles-toggle" /> : null}
                {photo ? <MenuRow icon={icons.camera} label={photo.label ?? "Photo"} hint={photo.hint ?? "Hold the moment, frame it and share a photo (P)."} onPick={pick(photo.onOpen)} testId="ark-photo-open" /> : null}
            </Group>
            <Group title={t.watch}>
                {more.watch ? <MenuRow icon={<EyeIcon on={more.watch.on} />} label={more.watch.label} onPick={pick(more.watch.onToggle)} testId="ark-more-watch" /> : null}
                {more.clip ? <MenuRow icon={<ClipIcon />} label={more.clip.label} onPick={pick(more.clip.onStart)} testId="ark-more-clip" /> : null}
                <ArkTvRow words={words} close={close} />
                {more.footer}
            </Group>
            <div className="border-t border-white/[0.08] py-1">
                <Link
                    href={more.about.href}
                    data-testid="ark-more-about"
                    onClick={(event) => {
                        close();
                        if (more.about.onOpen()) event.preventDefault();
                    }}
                    className={ROW}
                >
                    <span className="flex w-5 shrink-0 justify-center"><InfoIcon /></span>
                    <span className="min-w-0 flex-1 truncate">{t.about}</span>
                </Link>
            </div>
        </>
    );
}
