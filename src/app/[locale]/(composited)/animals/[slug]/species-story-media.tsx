"use client";

import {type ReactNode, useEffect, useRef, useState} from "react";

/**
 * Tracks whether a clip has its first frame. `loadeddata` can fire before
 * hydration on a server-rendered `<video src>`, so the mount check reads
 * `readyState` too (HAVE_CURRENT_DATA = 2).
 */
function useClipReady(ref: {current: HTMLVideoElement | null}): [boolean, () => void] {
    const [ready, setReady] = useState(false);
    useEffect(() => {
        if (!ready && ref.current && ref.current.readyState >= 2) setReady(true);
    }, [ready, ref]);
    return [ready, () => setReady(true)];
}

type StoryFrameProps = {
    /** The animal's own drawing: seen until the clip has a frame to paint. */
    placeholder?: ReactNode;
    /** The placeholder then leaves the DOM (it would otherwise keep a hidden heading and link). */
    clipReady: boolean;
    children: ReactNode;
};

/**
 * The 9:16 frame a clip sits in. The clip's `src` is attached after hydration, so on its own the hero paints nothing for
 * seconds. (The stills are no poster for it: they are backgrounds of the story's video, a bicycle wheel for a sea lion.)
 */
function StoryFrame({placeholder, clipReady, children}: StoryFrameProps) {
    return (
        <div className="relative aspect-[9/16] w-full overflow-hidden bg-white/[0.06]">
            {placeholder && !clipReady ? <div className="absolute inset-0 overflow-hidden [&>*]:h-full [&>*]:w-full">{placeholder}</div> : null}
            {children}
        </div>
    );
}

// The parts below take addresses only. A media row also has its script and the capture it was made from, and neither
// belongs in what the page sends to the browser.
type StoryVideoProps = {
    src: string;
    label: string;
    /** Above the fold: attach the source straight away instead of on scroll. */
    eager?: boolean;
    className?: string;
    /** Shown until the clip has a frame, and instead of it when it fails to load. */
    fallback?: ReactNode;
};

/**
 * Muted 9:16 loop. Hooks are 25–45 MB, so below-the-fold clips only get a
 * `src` once near the viewport, and any clip that fails (file gone or made
 * private) removes itself.
 */
export function StoryVideo({src, label, eager = false, className = "", fallback = null}: StoryVideoProps) {
    const ref = useRef<HTMLVideoElement>(null);
    // Starts false even when eager: React's SSR drops `muted`, and an unmuted
    // server-rendered autoplay video is blocked, so the src is attached after mount.
    const [visible, setVisible] = useState(false);
    const [failed, setFailed] = useState(false);
    const [clipReady, markClipReady] = useClipReady(ref);

    useEffect(() => {
        if (visible || !ref.current) return;
        if (eager) {
            setVisible(true);
            return;
        }
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
                setVisible(true);
                observer.disconnect();
            }
        }, {rootMargin: "200px"});
        observer.observe(ref.current);
        return () => observer.disconnect();
    }, [eager, visible]);

    if (failed) return <>{fallback}</>;

    return (
        <StoryFrame placeholder={fallback} clipReady={clipReady}>
            <video
                ref={ref}
                src={visible ? src : undefined}
                aria-label={label}
                muted
                autoPlay
                playsInline
                loop
                preload="metadata"
                onLoadedData={markClipReady}
                onPlaying={markClipReady}
                onError={() => setFailed(true)}
                className={`absolute inset-0 h-full w-full object-cover ${className}`}
            />
        </StoryFrame>
    );
}

type StoryPlayerProps = {
    src: string;
    label: string;
    fallback?: ReactNode;
};

/** The narrated story video: it has audio, so it never autoplays; the viewer presses play. */
export function StoryPlayer({src, label, fallback = null}: StoryPlayerProps) {
    const ref = useRef<HTMLVideoElement>(null);
    const [failed, setFailed] = useState(false);
    const [clipReady, markClipReady] = useClipReady(ref);
    if (failed) return <>{fallback}</>;
    return (
        <StoryFrame placeholder={fallback} clipReady={clipReady}>
            <video
                ref={ref}
                src={src}
                aria-label={label}
                controls
                playsInline
                preload="metadata"
                onLoadedData={markClipReady}
                onPlaying={markClipReady}
                onError={() => setFailed(true)}
                className="absolute inset-0 h-full w-full object-cover"
            />
        </StoryFrame>
    );
}

/** What this animal's Trial looks like: a person doing it, five silent seconds. Nothing is left when the clip is gone. */
export default function SpeciesTrialScene({src, label}: {src: string; label: string}) {
    return (
        <figure className="w-40 sm:w-48 [&:not(:has(video))]:hidden">
            <div className="overflow-hidden rounded-control"><StoryVideo src={src} label={label} /></div>
            <figcaption className="label-sm mt-2">{label}</figcaption>
        </figure>
    );
}
