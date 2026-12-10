"use client";

import React, {useCallback, useEffect, useRef, useState} from "react";
import type {ArkSceneHandle} from "@/ark-scene/types";
import type {trackArk} from "@/lib/ark-measure-client";

/**
 * "Share this moment" (GROWTH item 3): one tap films the next 15 s of the Ark as a vertical clip with the AnimalDex mark
 * (`ark-scene/moment-clip.ts`, made on the device), then the share sheet on a phone or a download on a desktop. Free for
 * everyone. A browser that cannot record shares the link to what is on screen instead. Counted (`ark_clip_saved`, how it
 * left: shared / downloaded), never what was filmed.
 *
 * The recorder module is loaded on the first tap only (nothing added to the Ark's first load).
 */

export type ArkMomentClipWords = {
    label: string;
    filming: string;
    making: string;
    title: string;
    text: string;
    failed: string;
    done: string;
};

export const ARK_MOMENT_CLIP_ENGLISH: ArkMomentClipWords = {
    label: "Clip",
    filming: "Filming {seconds}s…",
    making: "Making your clip…",
    title: "A moment on the AnimalDex Ark",
    text: "Real animals, captured by players, living together on the Ark. Watch live:",
    failed: "This browser can't film the Ark. Share the link instead.",
    done: "Clip saved"
};

type Props = {
    scene: () => ArkSceneHandle | null;
    /** What is being watched, for the clip's first seconds ("Grey Heron"), or null. */
    subject: string | null;
    words?: Partial<ArkMomentClipWords>;
    /** The Ark's glass (`ARK_GLASS`) and counter (`trackArk`), handed in: the page's lazy part imports nothing the page loads. */
    glass: string;
    track: typeof trackArk;
    /** /ark's More menu (12-05): each new number starts a clip, as a tap on the button would; and the button shows only while it films. */
    ask?: number;
};

let logoPromise: Promise<HTMLImageElement> | null = null;
function loadLogo(): Promise<HTMLImageElement> {
    logoPromise ??= new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => {
            logoPromise = null;
            reject(new Error("logo"));
        };
        image.src = "/images/brand/lockup-watermark.webp";
    });
    return logoPromise;
}

export default function ArkMomentClipButton({scene, subject, words: given, glass, track, ask}: Props) {
    // The Ark's tool buttons' look (beside "Watch the hunt").
    const className = `${glass} pointer-events-auto inline-flex h-9 items-center gap-2 rounded-full px-3 text-[12.5px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8fa63] md:h-8`;
    const words = {...ARK_MOMENT_CLIP_ENGLISH, ...given};
    const [state, setState] = useState<{kind: "idle"} | {kind: "filming"; left: number} | {kind: "making"} | {kind: "note"; text: string}>({kind: "idle"});
    const abort = useRef<AbortController | null>(null);
    useEffect(() => () => abort.current?.abort(), []);
    useEffect(() => {
        if (state.kind !== "note") return;
        const timer = window.setTimeout(() => setState({kind: "idle"}), 3200);
        return () => window.clearTimeout(timer);
    }, [state]);

    const film = useCallback(async () => {
        if (state.kind === "filming" || state.kind === "making") {
            abort.current?.abort();
            return;
        }
        const target = scene()?.canvas?.() ?? null;
        const url = `${window.location.origin}/ark`;
        const clipModule = await import("@/ark-scene/moment-clip");
        if (!target || !clipModule.canRecordMomentClip()) {
            // No recorder here: the link, as the Ark's share button gives it.
            try {
                if (typeof navigator.share === "function") await navigator.share({title: words.title, text: words.text, url});
                else await navigator.clipboard?.writeText(url);
            } catch {
                // (Dismissed.)
            }
            setState({kind: "note", text: words.failed});
            return;
        }
        const controller = new AbortController();
        abort.current = controller;
        try {
            const logo = await loadLogo();
            setState({kind: "filming", left: clipModule.MOMENT_CLIP_SECONDS});
            const clip = await clipModule.recordMomentClip({
                canvas: target,
                audio: scene()?.soundStream?.() ?? null,
                logo,
                caption: subject,
                name: `animaldex-ark-${subject ?? "moment"}`,
                signal: controller.signal,
                onProgress: (seconds) => setState({kind: "filming", left: Math.max(clipModule.MOMENT_CLIP_SECONDS - seconds, 0)})
            });
            setState({kind: "making"});
            const how = await clipModule.shareMomentClip(clip, {title: words.title, text: words.text, url});
            if (how !== "cancelled") track("ark_clip_saved", {detail: how});
            setState(how === "downloaded" ? {kind: "note", text: words.done} : {kind: "idle"});
        } catch {
            setState(controller.signal.aborted ? {kind: "idle"} : {kind: "note", text: words.failed});
        } finally {
            if (abort.current === controller) abort.current = null;
        }
    }, [scene, track, state.kind, subject, words.done, words.failed, words.text, words.title]);

    // Asked from the menu: once per new number (never the number it mounted with, never twice).
    const filmNow = useRef(film);
    filmNow.current = film;
    const asked = useRef(ask);
    useEffect(() => {
        if (ask === undefined || ask === asked.current) return;
        asked.current = ask;
        void filmNow.current();
    }, [ask]);

    const busy = state.kind === "filming" || state.kind === "making";
    return (
        <>
            {ask !== undefined && !busy ? null : <button
                type="button"
                data-testid="ark-moment-clip"
                aria-pressed={busy}
                onClick={() => void film()}
                className={`${className} ${busy ? "text-[#c8fa63]" : "text-white/85 hover:text-white"}`}
            >
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {busy ? <circle cx="12" cy="12" r="5" fill="currentColor" /> : <><rect x="3" y="6" width="13" height="12" rx="1.5" /><path d="m16 10 5-3v10l-5-3z" /></>}
                </svg>
                <span>{state.kind === "filming" ? words.filming.replace("{seconds}", String(state.left)) : state.kind === "making" ? words.making : words.label}</span>
            </button>}
            {state.kind === "note" ? (
                <p role="status" className="pointer-events-none fixed inset-x-4 top-4 z-[75] mx-auto max-w-md border border-white/10 bg-[#141414] px-4 py-3 text-center text-sm font-semibold text-white shadow-2xl">
                    {state.text}
                </p>
            ) : null}
        </>
    );
}
