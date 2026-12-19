"use client";

/**
 * AROUND-ME, the three pictures of one `ark-around-me` read together (iOS ArkAroundPanel; the web-match pass, 2026-12-19): its life bar
 * (its age and "About 3-6 real days left" in real days), the radar of who lives around it on the real atlas, and "My day". The Ark
 * drawer's "Right now" section shows all three (compact); the chat's `animaldex-around` block shows the one the animal chose; the Ark
 * focus panel shows each in its own place. It fetches itself (`/api/ark/around-me`, one read shared by every view on the page, kept
 * 30 s) and draws nothing until it has something true to say: a failure, a refusal (not theirs, not aboard, under 13) or an older server
 * is nothing at all, never an error. Its words are the reader's language (`companions.ark.match`, `useMatchWords`), English outside the app.
 *
 * Props (one of `captureId` / `subject` is required; the rest optional):
 *   captureId   the reader's OWN card whose animal is aboard (its orders and mentions; anything else draws nothing).
 *   subject     the same, or (FOCUS-GAPS, as iOS `ArkAroundSubject`) any animal aboard by its Ark id: `{kind: "animal", id}` draws its
 *               public facts only (no orders, no buttons); wins over `captureId`.
 *   focus       "around" (the radar), "day" (My day) or "life" (the life bar) alone, drawn full size (the chat's block);
 *               undefined: all three, compact (the drawer's Right now).
 *   className   added to the panel's root.
 *   compact     overrides the size: the drawer and the order card are compact, the chat and the focus panel full.
 *   centreName  the animal's name (the radar's spoken "You: Rusty").
 *   centreArt   its icon art url for the radar's centre (a neutral disc when absent).
 *   onMention   called by a radar dot's "Make friends" / "Run away" with the card to mention and what to do; the caller puts "@Name" in
 *               its message bar (nothing is sent here). Absent: the radar offers no buttons.
 */

import {useMemo, type ReactNode} from "react";
import {useMatchWords, useShellLocale} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {ArkAroundRadar} from "@/components/ark/ark-around-radar";
import {ArkDayTrack} from "@/components/ark/ark-day-track";
import {ArkInjuryChips} from "@/components/ark/ark-injuries";
import {ArkLifetimeBar} from "@/components/ark/ark-lifetime-bar";
import {useArkAround} from "@/components/ark/use-ark-around";
import type {ArkAroundAction, ArkAroundDot, ArkAroundMentionRequest, ArkAroundSubject} from "@/lib/ark-around-me";

export type {ArkAroundMentionRequest};

export type ArkAroundPanelProps = {
    captureId?: string;
    subject?: ArkAroundSubject;
    focus?: "around" | "day" | "life";
    className?: string;
    compact?: boolean;
    centreName?: string;
    centreArt?: string | null;
    onMention?: (request: ArkAroundMentionRequest) => void;
};

const HEADING = "text-[10.5px] font-extrabold uppercase leading-4 tracking-[0.14em] text-white/55";

function Section({title, children, testId}: {title: string; children: ReactNode; testId: string}) {
    return (
        <section aria-label={title} className="flex flex-col gap-2" data-testid={testId}>
            <h3 className={HEADING}>{title}</h3>
            {children}
        </section>
    );
}

export function ArkAroundPanel({captureId, subject, focus, className = "", compact, centreName = "", centreArt = null, onMention}: ArkAroundPanelProps) {
    const words = useMatchWords();
    const locale = useShellLocale();
    const {read, loading} = useArkAround(subject ?? captureId, locale);
    const small = compact ?? focus === undefined;
    const onAction = useMemo(() => (onMention
        ? (dot: ArkAroundDot, action: ArkAroundAction) => {
            if (dot.captureId) onMention({action, captureId: dot.captureId, speciesProfileId: dot.speciesProfileId, kindName: dot.kindName, name: dot.name, isOwn: dot.isOwn});
        }
        : undefined), [onMention]);
    if (!read) {
        if (!loading) return null;
        return <div role="status" aria-label={words.aroundLoading} className={`bg-white/[0.06] motion-safe:animate-pulse ${focus === undefined || focus === "around" ? (small ? "h-[220px]" : "h-[290px]") : "h-[90px]"} ${className}`} data-testid="ark-around-loading" />;
    }
    const show = {life: focus === undefined || focus === "life", around: focus === undefined || focus === "around", day: focus === undefined || focus === "day"};
    const reason = read.aroundReason;
    return (
        <div className={`flex w-full flex-col gap-4 ${className}`} data-testid="ark-around-panel" data-focus={focus ?? "all"}>
            {/* INJURIES: the drawer's Right now (all three, compact) leads with its open injuries, each chip and its line. */}
            {focus === undefined && read.injuries?.open.length ? <ArkInjuryChips injuries={read.injuries} /> : null}
            {show.life && read.life ? (
                <Section title={words.lifeTitle} testId="ark-around-life">
                    <ArkLifetimeBar life={read.life} words={words} locale={locale} />
                </Section>
            ) : null}
            {show.around ? (
                read.around ? (
                    <Section title={words.aroundTitle} testId="ark-around-section">
                        <ArkAroundRadar
                            around={read.around}
                            centreName={centreName}
                            centreArt={centreArt}
                            asOf={read.asOf}
                            compact={small}
                            canMention={read.mentionsAllowed && Boolean(onAction)}
                            onAction={onAction}
                            words={words}
                            locale={locale}
                            hurtWord={read.injuries?.radarWord ?? null}
                        />
                    </Section>
                ) : reason && (!small || focus === "around") ? (
                    <Section title={words.aroundTitle} testId="ark-around-section">
                        <p className="text-[12.5px] leading-5 text-white/65">{reason === "kept" ? words.aroundKept : words.aroundNoMap}</p>
                    </Section>
                ) : null
            ) : null}
            {show.day && read.day ? (
                <Section title={words.dayTitle} testId="ark-around-day">
                    <ArkDayTrack day={read.day} compact={small} words={words} locale={locale} />
                </Section>
            ) : null}
        </div>
    );
}

export default ArkAroundPanel;
