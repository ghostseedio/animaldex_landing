"use client";

/**
 * An Ark moment in the Discover feed (`lib/ark-moments.ts`; iOS `ArkMomentDiscoverPostView`, Android `ArkMomentPost`):
 * one feed page beside the feedback poll, FULL WIDTH AND HEIGHT like every other post (owner 12-10), the info laid over
 * the media. The media fills the page edge to edge: the moment's clip (with its real sound under the feed's one sound
 * setting, looping, cropped to fill, playing only while it holds the screen), else the species' icon art on its Ark zone's tint (contract "Zone tint"; phase 1: the
 * species' icon, never called a photo). A bottom black scrim carries the words: the title, the facts line, the species'
 * Power and its one line ("{Power}: {line}", when the server sends it), the named bringer when there is one, and "See it
 * in the Ark" (the Ark opened on the animal, following it) or "Open the Ark". At the top, under the feed's floating
 * bar, a small "ARK · 2h ago" label, the sound button of a clip and, once the clip has its public page, a share button.
 * There is no "Not now" on the post. Marked seen once, the first time at least half of it is on screen.
 *
 * CLIP-CAPTIONS-UI: a voiced clip has captions drawn over it (lazy, `clip-captions.tsx`), above the post's own words; their
 * "CC" button sits in the top row beside the sound button, and only for a clip that has caption files.
 *
 * R11: what the card says and its buttons stay inside the HUD-safe area (`--app-hud-top` / `--app-tabbar-h`,
 * app-shell-chrome.tsx).
 */

import {setFeedVideoSoundEnabled, useFeedVideoSoundEnabled} from "@/lib/feed-video-sound";
import {useEffect, useRef, useState, type CSSProperties} from "react";
import ClipCaptions from "@/components/ark-moments/clip-captions-lazy";
import Link from "@/app/[locale]/_components/link";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {getSpeciesArtworkUrl} from "@/lib/species-artwork";
import {useAppHomeWords} from "@/lib/app-home-words-context";
import {arkMomentAgo, arkMomentCaption, arkMomentHref, arkMomentPowerLine, type ArkMoment, type ArkMomentCaption, type ArkMomentWords} from "@/lib/ark-moments";

/** The sailboat the Ark's bands use. */
function ArkMark({className}: {className: string}) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 14h18l-2.2 4.2a2 2 0 0 1-1.8 1.1H7a2 2 0 0 1-1.8-1.1L3 14Z" />
            <path d="M7 14V9.5h10V14" />
            <path d="M12 9.5V5.5M10 5.5h4" />
        </svg>
    );
}

/** The contract's zone tints (the same on iOS, Android and the web): a radial gradient, centre at 50% 40%. */
const ZONE_TINTS: Record<string, readonly [string, string]> = {
    woodland: ["#2F5A3A", "#13261A"],
    rainforest: ["#2C6340", "#10281A"],
    grassland: ["#6B6A2E", "#2A2A12"],
    desert: ["#7A5A32", "#2E2112"],
    mountains: ["#4D5866", "#1C2229"],
    polar: ["#5D7480", "#1F2A30"],
    wetland: ["#2F6B61", "#142B27"],
    river_lake: ["#2E5F78", "#11252F"],
    seashore: ["#6E6447", "#2A261A"],
    coral_reef: ["#2F6F80", "#112A31"],
    open_ocean: ["#22507A", "#0D1F30"],
    farm_garden: ["#5A6A2F", "#232A12"]
};
const DEFAULT_TINT = ["#2F3A36", "#141816"] as const;

/** Extinction: flat and plain. The Ark's total has no species: the default tint. */
function zoneTint(moment: ArkMoment): CSSProperties {
    if (moment.kind === "extinction") return {background: "#101413"};
    const [centre, edge] = (moment.kind !== "ark_milestone" && moment.zone ? ZONE_TINTS[moment.zone] : undefined) ?? DEFAULT_TINT;
    return {background: `radial-gradient(circle at 50% 40%, ${centre} 0%, ${edge} 100%)`};
}

/** The species' Power and its one line, one capsule; nothing when the server sent no Power. */
function PowerChip({moment, words}: {moment: ArkMoment; words: ArkMomentWords}) {
    const line = arkMomentPowerLine(moment, words);
    if (!line) return null;
    return (
        <p
            className="flex min-h-[26px] max-w-full items-center gap-1.5 self-start rounded-full bg-primary-400/15 px-2.5 py-1 text-[12px] font-bold leading-4 text-primary-100 ring-1 ring-primary-400/25"
            aria-label={`${words.powerLabel}: ${line}`}
            data-testid="ark-moment-power"
        >
            <AppIcon name="spark" className="h-3.5 w-3.5 shrink-0" />
            <span className="line-clamp-2">{line}</span>
        </p>
    );
}

/** The small label at the top: "ARK · 2h ago", uppercase, white. */
function ArkLabel({words, ago}: {words: ArkMomentWords; ago: string | null}) {
    return (
        <span className="min-w-0 flex-1 truncate text-[12px] font-black uppercase tracking-[0.14em] text-white/85" data-testid="ark-moment-label">
            {words.label}
            {ago ? ` · ${ago}` : ""}
        </span>
    );
}

/** The title, facts, credit, Power and the Ark button, white over the scrim. */
function MomentWords({moment, words, caption}: {moment: ArkMoment; words: ArkMomentWords; caption: ArkMomentCaption}) {
    return (
        <>
            <h2 className="line-clamp-3 font-display text-[22px] font-black leading-7 text-white">{caption.title}</h2>
            <p className="text-[14px] font-semibold leading-5 text-white/[0.82]" data-testid="ark-moment-facts">{caption.facts}</p>
            <div className="mt-1 flex"><PowerChip moment={moment} words={words} /></div>
            {caption.credit ? <p className="text-[13px] font-bold leading-5 text-primary-200" data-testid="ark-moment-credit">{caption.credit}</p> : null}
            <Link
                href={arkMomentHref(moment)}
                className="pointer-events-auto mt-2.5 flex min-h-12 items-center justify-center gap-1.5 rounded-full bg-primary-400 px-6 text-[15px] font-black text-black transition-colors hover:bg-primary-300 active:bg-primary-500"
                data-testid="ark-moment-open"
            >
                {moment.focusAnimalId ? words.seeInArk : words.openArk}
                <span aria-hidden="true">▸</span>
            </Link>
        </>
    );
}

/** The device's share sheet where there is one, else the link copied. */
function ShareButton({url, title, label}: {url: string; title: string; label: string}) {
    const share = async () => {
        const absolute = url.startsWith("/") ? `${window.location.origin}${url}` : url;
        if (typeof navigator.share === "function") {
            try {
                await navigator.share({url: absolute, title});
                return;
            } catch (error) {
                // Closing the share sheet is a choice, not a failure.
                if (error instanceof DOMException && error.name === "AbortError") return;
            }
        }
        try {
            await navigator.clipboard.writeText(absolute);
        } catch {
            // Nothing to fall back to.
        }
    };
    return (
        <button
            type="button"
            onClick={() => void share()}
            aria-label={label}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.16] text-white ring-1 ring-white/[0.18] backdrop-blur-md"
            data-testid="ark-moment-share"
        >
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 15V3M8 7l4-4 4 4" />
                <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
            </svg>
        </button>
    );
}

export default function ArkMomentPost({
    moment,
    words,
    locale,
    onSeen
}: {
    moment: ArkMoment;
    words: ArkMomentWords;
    locale: string;
    onSeen: (moment: ArkMoment) => void;
}) {
    const homeWords = useAppHomeWords();
    const ref = useRef<HTMLElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const seenRef = useRef(false);
    // Owner 12-11: the clip has real sound; it follows the feed's one sound setting, as every other feed video.
    const soundOn = useFeedVideoSoundEnabled();
    const [failed, setFailed] = useState(false);
    /** The clip has come into view once: only then are its caption files read. */
    const [watched, setWatched] = useState(false);
    /** The top row's place for the captions' "CC" button. */
    const [captionSlot, setCaptionSlot] = useState<HTMLElement | null>(null);
    /** The icon: the exact `animals/<slug>.webp` first (as chat avatars), then the artwork resolver's relatives, then the Ark mark. */
    const [iconStage, setIconStage] = useState<"exact" | "resolved" | "none">("exact");
    const caption = arkMomentCaption(moment, words, locale);
    const ago = arkMomentAgo(moment.happenedAt, locale);
    const extinct = moment.kind === "extinction";
    const slug = moment.kind === "ark_milestone" ? null : moment.speciesSlug ?? moment.modelSlug;
    const video = moment.video;
    const hasClip = Boolean(video) && !failed;

    useEffect(() => {
        const node = ref.current;
        if (!node || seenRef.current || typeof IntersectionObserver === "undefined") return;
        const observer = new IntersectionObserver((entries) => {
            if (seenRef.current || !entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5)) return;
            seenRef.current = true;
            observer.disconnect();
            onSeen(moment);
        }, {threshold: [0.5]});
        observer.observe(node);
        return () => observer.disconnect();
    }, [moment, onSeen]);

    // The clip plays only while at least 60% of the post is on screen.
    useEffect(() => {
        const node = ref.current;
        const element = videoRef.current;
        if (!node || !element || typeof IntersectionObserver === "undefined") return undefined;
        const observer = new IntersectionObserver((entries) => {
            const entry = entries[entries.length - 1];
            // (Its caption files are read as soon as it starts to scroll into view, so the first words are not missed.)
            if (entry?.isIntersecting) setWatched(true);
            if (entry?.isIntersecting && entry.intersectionRatio >= 0.6) void element.play().catch(() => undefined);
            else element.pause();
        }, {threshold: [0, 0.6]});
        observer.observe(node);
        return () => {
            observer.disconnect();
            element.pause();
        };
    }, [video?.url, failed]);

    useEffect(() => {
        // Set as a property: React does not reliably reflect `muted`.
        if (videoRef.current) videoRef.current.muted = !soundOn;
    }, [soundOn, hasClip]);

    return (
        <article
            ref={ref}
            aria-label={caption.title}
            className="relative h-full min-h-0 overflow-hidden bg-black"
            data-testid="ark-moment-post"
            data-moment-kind={moment.kind}
            data-moment-clip={hasClip ? "" : undefined}
        >
            {hasClip && video ? (
                <video
                    ref={videoRef}
                    src={video.url}
                    poster={video.posterUrl ?? undefined}
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    aria-label={caption.title}
                    onError={() => setFailed(true)}
                    className="absolute inset-0 h-full w-full bg-black object-cover"
                    data-testid="ark-moment-video"
                />
            ) : (
                <div className="absolute inset-0 flex items-center justify-center pb-[12%]" style={zoneTint(moment)}>
                    {slug && iconStage !== "none" ? (
                        // The species' hand-made icon, not a photo.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            src={iconStage === "exact" ? getSpeciesArtworkUrl(slug) : `/api/species-artwork/${encodeURIComponent(slug)}?size=640`}
                            alt={moment.speciesName ?? ""}
                            className={`aspect-square w-[45%] max-w-[18rem] object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.45)] ${extinct ? "opacity-70" : ""}`}
                            onError={() => setIconStage((stage) => (stage === "exact" ? "resolved" : "none"))}
                            // The resolver answers its "no image" placeholder when nothing matches: the Ark mark instead.
                            onLoad={(event) => { if (event.currentTarget.currentSrc.includes("species-no-image")) setIconStage("none"); }}
                            data-testid="ark-moment-icon"
                        />
                    ) : (
                        <ArkMark className={`h-24 w-24 ${extinct ? "text-white/30" : "text-white/70"}`} />
                    )}
                </div>
            )}
            {/* Clear, clear, then 88% black: the words read over any media. */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,0),rgba(0,0,0,0)_50%,rgba(0,0,0,0.88))]" />
            {hasClip && video ? <ClipCaptions videoUrl={video.url} locale={locale} videoRef={videoRef} position="feed" active={watched} buttonSlot={captionSlot} /> : null}
            <div className="pointer-events-none absolute inset-0 flex flex-col pb-[calc(var(--app-tabbar-h,0px)+1rem)] pt-[calc(var(--app-hud-top,0px)+0.5rem)]">
                <div className="pointer-events-auto flex shrink-0 items-center gap-2 px-4 py-1 [filter:drop-shadow(0_1px_3px_rgba(0,0,0,0.6))]">
                    <ArkLabel words={words} ago={ago} />
                    <span ref={setCaptionSlot} className="contents" />
                    {hasClip ? (
                        <button
                            type="button"
                            onClick={() => {
                                const next = !soundOn;
                                setFeedVideoSoundEnabled(next);
                                // (Inside the tap: a browser lets sound start only from a user gesture.)
                                if (videoRef.current) videoRef.current.muted = !next;
                            }}
                            aria-label={soundOn ? homeWords.muteVideo : homeWords.unmuteVideo}
                            className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full bg-black/[0.46] px-2.5 text-white/90 ring-1 ring-white/[0.08]"
                            data-testid="ark-moment-sound"
                        >
                            <AppIcon name={soundOn ? "volume" : "volumeOff"} className="h-3 w-3" />
                            <span className="text-[11px] font-semibold">{soundOn ? homeWords.soundOn : homeWords.tapForSound}</span>
                        </button>
                    ) : null}
                    {moment.pageUrl ? <ShareButton url={moment.pageUrl} title={caption.title} label={homeWords.shareHeading} /> : null}
                </div>
                <div className="min-h-4 flex-1" />
                <div className="flex shrink-0 flex-col gap-1 px-4 [filter:drop-shadow(0_1px_4px_rgba(0,0,0,0.65))]">
                    <MomentWords moment={moment} words={words} caption={caption} />
                </div>
            </div>
        </article>
    );
}
