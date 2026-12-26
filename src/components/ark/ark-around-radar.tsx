"use client";

/**
 * The radar (iOS ArkAroundRadarView; owner 2026-12-19: "a diagram of nearby animals, e.g. prey, predators, potential mates"): the
 * reader's animal at the centre, the real animals around its home on the Ark plotted by their real distance and direction (north up),
 * each as its species art in a ring of what it is to it. Rings for distance (a square-root scale, so the near ones are not crowded), a
 * dashed ring for how far it can go for an order. A tap on a dot says who it is, what it is to it and how far, and, where the reader can
 * ask something of their animal about it, at most two buttons ("Mate", "Attack", "Run away", "Make friends"), which only hand the choice to
 * the chat (nothing is sent here). The picture is one SVG; each dot is a keyboard button. Colour is never the only signal: each ring has its legend word, the spoken label says it all,
 * and a friend, a rival and a feared one carry a badge. Fed an `ArkAround` only. The layout rules are `lib/ark-around-me.ts`.
 */

import {useId, useMemo, useState} from "react";
import {ARK_PLACEHOLDER_ICON} from "@/ark-scene/placeholder-icon";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {
    arkAroundAllFar, arkAroundArtSlug, arkAroundClock, arkAroundDirectionIndex, arkAroundDisplayName, arkAroundDotSize, arkAroundLegend, arkAroundMetres, arkAroundPlace,
    arkAroundAsks, arkAroundRadius, arkAroundSay, arkAroundScale, arkAroundSide, type ArkAround, type ArkAroundAct, type ArkAroundAction, type ArkAroundDot, type ArkAroundRelation, type ArkAroundTie
} from "@/lib/ark-around-me";
import type {MatchWords} from "@/lib/match-words";

const NEON = "#A7F432";

export const ARK_AROUND_TINT: Record<ArkAroundRelation, string> = {
    predator: "#FF6B5E",
    prey: "#FFB454",
    mate: "#FF8AD8",
    family: "#B9A6FF",
    kind: NEON,
    other: "rgba(255,255,255,0.45)"
};

/** Friends together: a friend's badge, its bond line and a trip with a friend (iOS ArkAroundStyle.friendPink). */
export const ARK_FRIEND_PINK = "#FF5C8A";
const TRIP_TINT = "#FFD27A";
/** A flood path in blue, a food path in green (iOS `tripTint`); a flight stays amber, a friend's pink. */
const TRIP_FLOOD = "#4FC3F7";
const TRIP_FOOD = "#A7F432";

/** The bond line's width (thicker the more the two helped each other this week, as iOS) and its opacity. */
export function arkBondLineStyle(helpedCount: number): {width: number; opacity: number} {
    const helps = Math.max(0, helpedCount);
    return {width: Math.min(3.2, 1.2 + 0.5 * helps), opacity: helps > 0 ? 0.75 : 0.45};
}

/** "Helped each other this week: 3": only when they did. */
export function arkAroundHelpedWord(helpedCount: number, words: Words): string | null {
    return helpedCount > 0 ? arkAroundSay(words.aroundHelpedThisWeek, {count: helpedCount}) : null;
}

const TIE_BADGE: Record<ArkAroundTie, {fill: string; glyph: string}> = {
    friend: {fill: ARK_FRIEND_PINK, glyph: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"},
    acquaintance: {fill: "#4ADE80", glyph: "M7 13l3 3 7-8"},
    rival: {fill: "#E0533F", glyph: "M13 3L5 14h6l-1 7 8-11h-6z"},
    feared: {fill: "#E0533F", glyph: "M12 4l9 16H3zM12 10v4M12 17v.5"}
};

type Words = MatchWords;

/** INJURIES: the mark on a hurt animal's dot (bottom left, as iOS): a small white cross on a red disc, with the legend's word beside the radar. */
const HURT_FILL = "#E0533F";
const HURT_GLYPH = "M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z";

function HurtMark({x, y, r = 6.5}: {x: number; y: number; r?: number}) {
    return (
        <g transform={`translate(${x} ${y})`} data-testid="ark-around-hurt" aria-hidden="true">
            <circle r={r} fill={HURT_FILL} stroke="#000" strokeOpacity={0.5} strokeWidth={0.5} />
            <path d={HURT_GLYPH} transform={`translate(${-r * 0.5} ${-r * 0.5}) scale(${(r * 1.0) / 24})`} fill="#fff" />
        </g>
    );
}

function relationWord(relation: ArkAroundRelation, words: Words): string {
    switch (relation) {
        case "predator": return words.aroundRelPredator;
        case "prey": return words.aroundRelPrey;
        case "mate": return words.aroundRelMate;
        case "family": return words.aroundRelFamily;
        case "kind": return words.aroundRelKind;
        default: return words.aroundRelOther;
    }
}

export function arkAroundLegendWord(relation: ArkAroundRelation, words: Words): string {
    switch (relation) {
        case "predator": return words.aroundLegPredator;
        case "prey": return words.aroundLegPrey;
        case "mate": return words.aroundLegMate;
        case "family": return words.aroundLegFamily;
        case "kind": return words.aroundLegKind;
        default: return words.aroundLegOther;
    }
}

export function arkAroundTieWord(tie: ArkAroundTie, words: Words): string {
    switch (tie) {
        case "friend": return words.aroundTieFriend;
        case "acquaintance": return words.aroundTieAcquaintance;
        case "rival": return words.aroundTieRival;
        default: return words.aroundTieFeared;
    }
}

/** "north-east" and so on, for the spoken label. */
export function arkAroundDirectionWord(deg: number, words: Words): string {
    return [words.aroundDirN, words.aroundDirNE, words.aroundDirE, words.aroundDirSE, words.aroundDirS, words.aroundDirSW, words.aroundDirW, words.aroundDirNW][arkAroundDirectionIndex(deg)];
}

function dotSrc(dot: Pick<ArkAroundDot, "kindName">): string {
    return dot.kindName ? arkNamedIconUrl(arkAroundArtSlug(dot.kindName)) : ARK_PLACEHOLDER_ICON;
}

/** The kind's art in a cream disc, with the Ark's generic figure when its file is missing. */
function Art({src, size}: {src: string; size: number}) {
    const [failed, setFailed] = useState<string | null>(null);
    const shown = failed === src ? ARK_PLACEHOLDER_ICON : src;
    const inner = size * 0.82;
    return (
        <>
            <circle r={size / 2} fill="#f6f1e7" />
            <image href={shown} x={-inner / 2} y={-inner / 2} width={inner} height={inner} preserveAspectRatio="xMidYMid meet" onError={() => { if (failed !== src) setFailed(src); }} />
        </>
    );
}

/** What a dot's tap says, in one line: "Its food · Friend · 19 m · Within reach". */
export function arkAroundDotLine(dot: ArkAroundDot, words: Words, locale: string): string {
    const parts = [relationWord(dot.relation, words)];
    if (dot.tie) parts.push(arkAroundTieWord(dot.tie, words));
    const helped = arkAroundHelpedWord(dot.helpedCount ?? 0, words);
    if (helped) parts.push(helped);
    parts.push(arkAroundMetres(dot.distanceM, locale));
    parts.push(dot.withinReach ? words.aroundWithinReach : words.aroundOutOfReach);
    return parts.join(" · ");
}

/** The spoken label of a dot: who, what it is to it, its tie, how many, how far, which way, and whether an order reaches. */
export function arkAroundDotSpoken(dot: ArkAroundDot, words: Words, locale: string, hurtWord: string | null = null): string {
    const parts = [arkAroundDisplayName(dot, {named: words.aroundNamed, animal: words.aroundAnimal}), relationWord(dot.relation, words)];
    if (dot.tie) parts.push(arkAroundTieWord(dot.tie, words));
    const helped = arkAroundHelpedWord(dot.helpedCount ?? 0, words);
    if (helped) parts.push(helped);
    if (dot.hurt && hurtWord) parts.push(hurtWord);
    if (dot.count > 1) parts.push(arkAroundSay(words.aroundMany, {count: dot.count}));
    parts.push(arkAroundMetres(dot.distanceM, locale));
    if (dot.distanceM > 0) parts.push(arkAroundDirectionWord(dot.bearingDeg, words));
    parts.push(dot.withinReach ? words.aroundWithinReach : words.aroundOutOfReach);
    return parts.join(", ");
}

function Canvas({around, centreName, centreArt, side, selected, onSelect, focus, words, locale, hurtWord}: {
    around: ArkAround;
    centreName: string;
    centreArt: string | null;
    side: number;
    selected: string | null;
    onSelect: (id: string | null) => void;
    focus: ArkAroundRelation | null;
    words: Words;
    locale: string;
    hurtWord: string | null;
}) {
    const clip = useId().replace(/:/g, "");
    const radius = arkAroundRadius(side);
    const size = arkAroundDotSize(side);
    const centre = side / 2;
    const points = useMemo(() => arkAroundPlace(around.dots, around.viewM, side), [around.dots, around.viewM, side]);
    const r = (metres: number) => arkAroundScale(metres, around.viewM, radius);
    const showReach = around.reachM > 0 && around.reachM < around.viewM;
    const reachRadius = r(around.reachM + around.discM);
    return (
        <svg viewBox={`0 0 ${side} ${side}`} width={side} height={side} className="mx-auto block h-auto max-w-full" role="group" aria-label={words.aroundTitle} data-testid="ark-around-radar-canvas">
            <defs>
                <radialGradient id={`${clip}-glow`}>
                    <stop offset="0" stopColor={NEON} stopOpacity="0.10" />
                    <stop offset="1" stopColor={NEON} stopOpacity="0" />
                </radialGradient>
            </defs>
            <circle cx={centre} cy={centre} r={side / 2} fill={`url(#${clip}-glow)`} aria-hidden="true" />
            {[0.5, 1].map((share) => {
                const metres = around.viewM * share;
                const ring = r(metres);
                return (
                    <g key={share} aria-hidden="true">
                        <circle cx={centre} cy={centre} r={ring} fill="none" stroke="#fff" strokeOpacity={share === 1 ? 0.16 : 0.09} strokeWidth={1} />
                        <text x={centre + ring * 0.72 + 6} y={centre - ring * 0.72 - 4} fontSize={9} fontWeight={600} fill="#fff" fillOpacity={0.4} style={{fontVariantNumeric: "tabular-nums"}}>{arkAroundMetres(metres, locale)}</text>
                    </g>
                );
            })}
            {showReach ? (
                <circle cx={centre} cy={centre} r={reachRadius} fill="none" stroke={NEON} strokeOpacity={0.55} strokeWidth={1.2} strokeDasharray="3 4">
                    <title>{`${words.aroundReach}: ${arkAroundMetres(around.reachM, locale)}`}</title>
                </circle>
            ) : null}
            <text x={centre} y={centre - radius - 8} textAnchor="middle" fontSize={10} fontWeight={800} fill="#fff" fillOpacity={0.6} aria-hidden="true">{words.aroundNorth}</text>
            {(around.trips ?? []).map((trip, i) => {
                // ARK-PERIL: its last trips, a dotted line from where it set off to where it arrived (both from its home now).
                const at = (spot: {distanceM: number; bearingDeg: number}) => {
                    const angle = (spot.bearingDeg * Math.PI) / 180;
                    const far = r(Math.min(spot.distanceM, around.viewM));
                    return {x: centre + Math.sin(angle) * far, y: centre - Math.cos(angle) * far};
                };
                const a = at(trip.from);
                const b = at(trip.to);
                // (Friends together: a trip closer to a friend, or with one, in the friend's pink.)
                const tint = trip.why ? ARK_FRIEND_PINK : trip.reason === "flood" ? TRIP_FLOOD : trip.reason === "food" ? TRIP_FOOD : TRIP_TINT;
                return (
                    <g key={`trip-${i}`} opacity={i === 0 ? 0.85 : 0.45} data-testid="ark-around-trip" data-reason={trip.reason} data-why={trip.why}>
                        <title>{words.aroundTrip ?? "Its trip"}</title>
                        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={tint} strokeWidth={1.6} strokeDasharray="2 4" strokeLinecap="round" />
                        <circle cx={a.x} cy={a.y} r={3.2} fill="none" stroke={tint} strokeWidth={1.4} />
                        <circle cx={b.x} cy={b.y} r={2.2} fill={tint} />
                    </g>
                );
            })}
            {around.dots.filter((dot) => dot.bond === true).map((dot) => {
                // Friends together: a bond line from it to each friend (thicker the more they helped each other this week), under the dots.
                const p = points[dot.id] ?? {x: 0, y: 0};
                const line = arkBondLineStyle(dot.helpedCount ?? 0);
                return (
                    <line
                        key={`bond-${dot.id}`}
                        x1={centre}
                        y1={centre}
                        x2={centre + p.x}
                        y2={centre + p.y}
                        stroke={ARK_FRIEND_PINK}
                        strokeOpacity={line.opacity}
                        strokeWidth={line.width}
                        strokeLinecap="round"
                        opacity={focus !== null && focus !== dot.relation ? 0.35 : 1}
                        aria-hidden="true"
                        data-testid="ark-around-bond"
                    />
                );
            })}
            <g transform={`translate(${centre} ${centre})`}>
                <circle r={size / 2 + 9} fill={NEON} fillOpacity={0.18} className="motion-safe:animate-pulse" aria-hidden="true" />
                <g role="img" aria-label={words.aroundYou}>
                    {centreArt ? <Art src={centreArt} size={size + 6} /> : (
                        <>
                            <circle r={(size + 6) / 2} fill="#f6f1e7" />
                            <circle r={5} fill="#4d4636" fillOpacity={0.55} />
                        </>
                    )}
                    <circle r={(size + 6) / 2} fill="none" stroke={NEON} strokeWidth={2} />
                    <title>{centreName ? `${words.aroundYou}: ${centreName}` : words.aroundYou}</title>
                </g>
            </g>
            {around.dots.map((dot) => {
                const p = points[dot.id] ?? {x: 0, y: 0};
                const tint = ARK_AROUND_TINT[dot.relation];
                const isSelected = selected === dot.id;
                const dimmed = focus !== null && focus !== dot.relation;
                const badge = dot.tie ? TIE_BADGE[dot.tie] : null;
                return (
                    <g
                        key={dot.id}
                        transform={`translate(${centre + p.x} ${centre + p.y})`}
                        opacity={dimmed ? 0.28 : dot.isFar ? 0.7 : 1}
                        role="button"
                        tabIndex={0}
                        aria-label={arkAroundDotSpoken(dot, words, locale, hurtWord)}
                        aria-pressed={isSelected}
                        data-testid="ark-around-dot"
                        data-relation={dot.relation}
                        data-hurt={dot.hurt ? "1" : undefined}
                        className="group cursor-pointer outline-none"
                        onClick={() => onSelect(isSelected ? null : dot.id)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                onSelect(isSelected ? null : dot.id);
                            }
                        }}
                    >
                        <g transform={isSelected ? "scale(1.15)" : undefined} className="motion-safe:transition-transform">
                            <circle r={size / 2 + 5} fill="transparent" />
                            <Art src={dotSrc(dot)} size={size} />
                            <circle r={size / 2} fill="none" stroke={tint} strokeWidth={isSelected ? 3 : 2} />
                            <circle r={size / 2 + 4} fill="none" stroke="#fff" strokeWidth={2} className="opacity-0 group-focus-visible:opacity-100" />
                            {badge ? (
                                <g transform={`translate(${size / 2 - 1} ${-size / 2 + 1})`}>
                                    <circle r={6.5} fill={badge.fill} />
                                    <path d={badge.glyph} transform="translate(-4.5 -4.5) scale(0.375)" fill="none" stroke="#fff" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
                                </g>
                            ) : null}
                            {dot.hurt ? <HurtMark x={-size / 2 + 1} y={size / 2 - 1} /> : null}
                            {dot.count > 1 ? (
                                <g transform={`translate(${size / 2 + 1} ${size / 2 - 1})`}>
                                    <rect x={-11} y={-6.5} width={22} height={13} rx={6.5} fill={tint} />
                                    <text textAnchor="middle" y={3.4} fontSize={9} fontWeight={800} fill="#000" style={{fontVariantNumeric: "tabular-nums"}}>{arkAroundSay(words.aroundMany, {count: dot.count})}</text>
                                </g>
                            ) : null}
                        </g>
                        {dot.isFar ? <FarDistance text={arkAroundMetres(dot.distanceM, locale)} y={size / 2 - 1} /> : null}
                    </g>
                );
            })}
        </svg>
    );
}

/**
 * SURVIVAL-ODDS (iOS ArkAroundDotView): a dot on the rim, past the picture, carries its real distance ("520 m") on a small dark pill over its
 * lower edge (kept inside the canvas), so a hunter far off is not read as near.
 */
function FarDistance({text, y}: {text: string; y: number}) {
    const width = Math.max(26, text.length * 5.4 + 8);
    return (
        <g transform={`translate(0 ${y})`} aria-hidden="true" data-testid="ark-around-far-distance" pointerEvents="none">
            <rect x={-width / 2} y={-6} width={width} height={12} rx={6} fill="#000" fillOpacity={0.62} />
            <text textAnchor="middle" y={3} fontSize={8} fontWeight={800} fill="#fff" style={{fontVariantNumeric: "tabular-nums"}}>{text}</text>
        </g>
    );
}

function Legend({dots, focus, onFocus, words, hurtWord}: {dots: ArkAroundDot[]; focus: ArkAroundRelation | null; onFocus: (relation: ArkAroundRelation | null) => void; words: Words; hurtWord: string | null}) {
    const present = arkAroundLegend(dots);
    const hurt = hurtWord ? dots.filter((dot) => dot.hurt).length : 0;
    return (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={words.aroundTitle}>
            {present.map(({relation, count}) => {
                const on = focus === relation;
                return (
                    <button
                        key={relation}
                        type="button"
                        aria-pressed={on}
                        onClick={() => onFocus(on ? null : relation)}
                        data-testid="ark-around-legend"
                        data-relation={relation}
                        className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300 motion-reduce:transition-none ${on ? "border-white/40 bg-white/15 text-white" : "border-white/12 bg-white/[0.06] text-white/80 hover:border-white/30"}`}
                    >
                        <span aria-hidden="true" className="h-[9px] w-[9px] rounded-full border-2" style={{borderColor: ARK_AROUND_TINT[relation]}} />
                        {arkAroundLegendWord(relation, words)} {count.toLocaleString()}
                    </button>
                );
            })}
            {hurt > 0 ? (
                // INJURIES: what the plaster on a dot means (the server's word), not a filter.
                <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-2.5 text-[12px] font-semibold text-white/80" data-testid="ark-around-legend-hurt">
                    <svg viewBox="-7 -7 14 14" width={13} height={13} aria-hidden="true" focusable="false"><HurtMark x={0} y={0} r={6.2} /></svg>
                    {hurtWord} {hurt.toLocaleString()}
                </span>
            ) : null}
        </div>
    );
}

/** The button's word (iOS `ArkAroundCopy.button`). */
function askWord(action: ArkAroundAction, words: Words): string {
    switch (action) {
        case "mate": return words.aroundMate;
        case "attack": return words.aroundAttack;
        case "flee": return words.aroundRunAway;
        default: return words.aroundMakeFriends;
    }
}

/** A tapped dot: who it is, and what the person may ask of their animal about it, two buttons at most, the recommended one filled. */
function Detail({dot, words, locale, canMention, onAction, onClose, hurtWord}: {dot: ArkAroundDot; words: Words; locale: string; canMention: boolean; onAction?: (dot: ArkAroundDot, ask: ArkAroundAct) => void; onClose: () => void; hurtWord: string | null}) {
    const tint = ARK_AROUND_TINT[dot.relation];
    const asks = canMention && onAction ? arkAroundAsks(dot) : [];
    const notes = [...asks.flatMap((ask) => ask.note ?? []), ...(dot.tie === "friend" || asks.some((ask) => ask.action === "befriend") ? [words.aroundFriendsHelp] : [])];
    return (
        <div className="border border-white/10 bg-white/[0.06] p-3" data-testid="ark-around-detail" role="group" aria-label={arkAroundDisplayName(dot, {named: words.aroundNamed, animal: words.aroundAnimal})}>
            <div className="flex items-center gap-2.5">
                <svg viewBox="-20 -20 40 40" width={38} height={38} className="shrink-0" aria-hidden="true" focusable="false">
                    <Art src={dotSrc(dot)} size={36} />
                    <circle r={18} fill="none" stroke={tint} strokeWidth={2} />
                    {dot.hurt ? <HurtMark x={-12} y={12} r={6} /> : null}
                </svg>
                <div className="min-w-0 flex-1">
                    <p className="flex min-w-0 items-center gap-1.5 text-[14px] font-semibold leading-5 text-white">
                        <span className="truncate">{arkAroundDisplayName(dot, {named: words.aroundNamed, animal: words.aroundAnimal})}</span>
                        {dot.count > 1 ? <span className="shrink-0 text-[11.5px] font-bold text-white/60">{arkAroundSay(words.aroundMany, {count: dot.count})}</span> : null}
                        {dot.isOwn ? <span className="shrink-0 text-[11.5px] font-bold" style={{color: NEON}}>{words.aroundYours}</span> : null}
                    </p>
                    <p className="text-[12.5px] leading-4 text-white/65">{dot.hurt && hurtWord ? `${arkAroundDotLine(dot, words, locale)} · ${hurtWord}` : arkAroundDotLine(dot, words, locale)}</p>
                </div>
                <button type="button" onClick={onClose} aria-label={words.aroundClose} title={words.aroundClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/60 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300">
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
            </div>
            {asks.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-2">
                    {asks.map((ask, index) => (
                        <button
                            key={ask.action}
                            type="button"
                            onClick={() => onAction?.(dot, ask)}
                            className={`inline-flex min-h-[40px] items-center rounded-chip px-3.5 py-2 text-[14px] font-semibold leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-300 ${index === 0 ? "bg-primary-400 text-canvas-950 hover:bg-primary-300 active:bg-primary-500" : "bg-white/[0.08] text-white hover:bg-white/[0.14]"}`}
                            data-testid={`ark-around-${ask.action}`}
                        >
                            {askWord(ask.action, words)}
                        </button>
                    ))}
                </div>
            ) : null}
            {notes.map((note) => <p key={note} className="mt-2 text-[12.5px] leading-4 text-white/65">{note}</p>)}
        </div>
    );
}

export function ArkAroundRadar({around, centreName = "", centreArt = null, asOf = null, compact = false, canMention = false, onAction, words, locale, hurtWord = null}: {
    around: ArkAround;
    /** The animal at the centre: its name (for the spoken label) and its art url (a neutral disc when none). */
    centreName?: string;
    centreArt?: string | null;
    /** The time the read is from ("As of 12:05"), shown small. */
    asOf?: number | null;
    /** Compact: the drawer and the order card. Full: the chat and the focus panel. */
    compact?: boolean;
    /** The reader may @mention: a dot's buttons are offered on a card they can mention. */
    canMention?: boolean;
    /** A tap on one of a dot's buttons ("Mate", "Attack", "Run away", "Make friends"). Undefined: no buttons. */
    onAction?: (dot: ArkAroundDot, ask: ArkAroundAct) => void;
    words: Words;
    locale: string;
    /** INJURIES: the server's word for a hurt animal (`injuries.radar_word`): the legend's entry and the spoken label. The plaster is drawn either way. */
    hurtWord?: string | null;
}) {
    const [selected, setSelected] = useState<string | null>(null);
    const [focus, setFocus] = useState<ArkAroundRelation | null>(null);
    const side = arkAroundSide(compact);
    if (around.dots.length === 0) {
        return <p className="text-[12.5px] leading-5 text-white/65" data-testid="ark-around-empty">{words.aroundEmpty}</p>;
    }
    const dot = around.dots.find((one) => one.id === selected) ?? null;
    return (
        <div className="flex flex-col gap-2.5" data-testid="ark-around-radar">
            <Canvas around={around} centreName={centreName} centreArt={centreArt} side={side} selected={selected} onSelect={setSelected} focus={focus} words={words} locale={locale} hurtWord={hurtWord} />
            {arkAroundAllFar(around.dots) ? <p className="text-[11.5px] leading-4 text-white/65">{words.aroundFarNote}</p> : null}
            <Legend dots={around.dots} focus={focus} onFocus={setFocus} words={words} hurtWord={hurtWord} />
            {dot ? <Detail dot={dot} words={words} locale={locale} canMention={canMention} onAction={onAction} onClose={() => setSelected(null)} hurtWord={hurtWord} /> : null}
            {asOf !== null ? <p className="text-end text-[11px] leading-4 text-white/45">{arkAroundSay(words.aroundAsOf, {time: arkAroundClock(asOf, locale)})}</p> : null}
        </div>
    );
}

export default ArkAroundRadar;
