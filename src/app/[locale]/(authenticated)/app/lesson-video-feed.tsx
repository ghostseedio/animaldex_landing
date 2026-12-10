"use client";

import {type LessonVideo} from "@/lib/lesson-videos";
import {fillAppHome, type AppHomeWords} from "@/lib/app-home-words";
import {useAppHomeWords} from "@/lib/app-home-words-context";
import {useEffect, useRef, useState} from "react";

function PageLoading({label}: {label: string}) {
    return (
        <div aria-label={label} className="flex h-full w-full items-center justify-center gap-2">
            <span className="h-2 w-2 animate-pulse bg-white/30" />
            <span className="h-2 w-2 animate-pulse bg-white/30 [animation-delay:120ms]" />
            <span className="h-2 w-2 animate-pulse bg-white/30 [animation-delay:240ms]" />
        </div>
    );
}

/**
 * The video on screen. iOS `StoryVideoPreviewPlayer` starts it at once and
 * loops it; here it starts muted (browsers block sound without a tap, and the
 * feed never plays sound on its own). Once the viewer turns the sound on, the
 * next videos keep it, which is their choice, not an autoplay with sound.
 */
function LessonVideoPlayer({
    video,
    soundOn,
    onSoundChange,
    words
}: {
    video: LessonVideo;
    soundOn: boolean;
    onSoundChange: (on: boolean) => void;
    words: AppHomeWords;
}) {
    const ref = useRef<HTMLVideoElement | null>(null);
    const [failed, setFailed] = useState(false);
    const soundOnRef = useRef(soundOn);
    soundOnRef.current = soundOn;

    useEffect(() => {
        const element = ref.current;
        if (!element) return undefined;
        // Set as a property: React does not reliably reflect `muted`.
        element.muted = !soundOnRef.current;
        element.play().catch(() => {
            // The browser refused sound without a fresh gesture: play muted.
            if (!element.muted) {
                element.muted = true;
                onSoundChange(false);
                void element.play().catch(() => undefined);
            }
        });
        return () => element.pause();
    }, [video.url, onSoundChange]);

    if (failed) {
        return (
            <div className="flex h-full w-full items-center justify-center px-6 text-center text-sm text-white/55">
                {words.lessonVideoFailed}
            </div>
        );
    }

    return (
        <video
            ref={ref}
            src={video.url}
            aria-label={video.speciesName ? fillAppHome(words.lessonVideoOf, {name: video.speciesName}) : words.lessonVideoDefault}
            controls
            playsInline
            loop
            preload="auto"
            onVolumeChange={(event) => onSoundChange(!event.currentTarget.muted && event.currentTarget.volume > 0)}
            onError={() => setFailed(true)}
            className="h-full w-full bg-black object-contain"
        />
    );
}

/**
 * 3.4 round 3, R10: one lesson video as a card in the Discover feed (the feed's own play button is gone). The same
 * player as the videos feed below: it starts muted and loops, and keeps the viewer's sound choice from card to card.
 * Mounted only while the card holds most of the screen, so only it loads and plays; the video sits inside the
 * HUD-safe area (`--app-hud-top` / `--app-tabbar-h`, app-shell-chrome.tsx), so its controls never hide under a bar.
 */
export function DiscoverLessonVideoCard({
    video,
    soundOn,
    onSoundChange,
    words: wordsProp
}: {
    video: LessonVideo;
    soundOn: boolean;
    onSoundChange: (on: boolean) => void;
    words?: AppHomeWords;
}) {
    const homeWords = useAppHomeWords();
    const words = wordsProp ?? homeWords;
    const ref = useRef<HTMLDivElement | null>(null);
    const [onScreen, setOnScreen] = useState(false);

    useEffect(() => {
        const node = ref.current;
        if (!node || typeof IntersectionObserver === "undefined") return undefined;
        const observer = new IntersectionObserver((entries) => {
            const entry = entries[entries.length - 1];
            if (entry) setOnScreen(entry.isIntersecting && entry.intersectionRatio >= 0.6);
        }, {threshold: [0, 0.6, 0.85]});
        observer.observe(node);
        return () => observer.disconnect();
    }, []);

    return (
        <div
            ref={ref}
            data-testid="discover-video-card"
            data-video-id={video.id}
            className="relative h-full min-h-0 overflow-hidden bg-black pb-[var(--app-tabbar-h,0px)] pt-[var(--app-hud-top,0px)]"
        >
            {onScreen
                ? <LessonVideoPlayer video={video} soundOn={soundOn} onSoundChange={onSoundChange} words={words} />
                : <PageLoading label={words.lessonVideo} />}
        </div>
    );
}
