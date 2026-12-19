"use client";

/**
 * "My day" (iOS ArkDayTimelineView; owner 2026-12-19: "a visual of their plan today"): its island day on one 24-hour track, from the
 * engine's rules only: its usual awake and sleep hours, when a hunter is due to hunt, what it did since midnight, its orders with their
 * ETA, and a "now" marker. What lies ahead of now is drawn lighter and said as "usually": a pattern, never a promise. Nothing is
 * invented: an hour the engine does not know is not drawn, and a kind with no stored hours shows its events alone. The island's clock is
 * the Ark's own (its sun is UTC), so the track is marked with the sun and the moon, not the reader's clock; times in the list are the
 * reader's. Fed an `ArkDayPlan` only (the drawer, the chat's block, the focus panel). No colour-only signal: every mark has its shape and
 * the list under the track says each one.
 */

import {arkAroundClock, arkAroundSay, arkDayBands, arkDayHuntMark, arkDayMarkPercent, arkDayPercent, arkDayRows, type ArkDayEvent, type ArkDayPlan} from "@/lib/ark-around-me";
import {arkHumanAgo} from "@/lib/ark-human-time";
import type {MatchWords} from "@/lib/match-words";

const NEON = "#A7F432";

/** The glyph an event is drawn with (a simple shape, 24 x 24 stroke). */
const GLYPHS: Record<string, string> = {
    fork: "M7 3v6a2 2 0 0 0 2 2v10M11 3v6M5 3v5M17 3c-2 2-3 5-3 8h3v10",
    run: "M5 12h14M13 6l6 6-6 6",
    voice: "M4 10v4h3l7 4V6L7 10H4zM17 9a4 4 0 0 1 0 6",
    heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
    sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
    egg: "M12 3c3.5 0 6 5 6 9a6 6 0 0 1-12 0c0-4 2.5-9 6-9z",
    star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.2l-5.5 3 1-6.2L3 9.6l6.2-.9z",
    leaf: "M5 19c0-8 5-13 14-14 0 9-5 14-13 14M5 19c3-4 6-6 9-8",
    flag: "M5 21V4M5 4h11l-2 4 2 4H5",
    shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
    house: "M4 11l8-7 8 7M6 10v9h12v-9M10 19v-5h4v5",
    flame: "M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 1.7 1.2 2.6 2.5 3-.5-3 0-5.5 0-8z",
    dot: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"
};

function glyphOf(what: string): string {
    switch (what) {
        case "ate": case "found_cache": case "hungry": return GLYPHS.fork;
        case "got_away": case "missed_hunt": case "gave_up_hunt": case "changed_target": return GLYPHS.run;
        case "alarm": case "saved_by_friend": case "saved_friend": return GLYPHS.voice;
        case "made_friend": return GLYPHS.heart;
        case "courted": case "mated": case "found_mate": return GLYPHS.sparkle;
        case "laid": return GLYPHS.egg;
        case "signature": case "contest": return GLYPHS.star;
        case "recovered": case "released": case "grown_up": case "grew_old": return GLYPHS.leaf;
        default: return GLYPHS.dot;
    }
}

/** Friends together (iOS ArkDayCopy.symbol(_:how:)): a friend's guard, burrow or smoke warning has its own glyph; a lookout's call, or none, as before. */
export function arkDayGlyph(event: Pick<ArkDayEvent, "what" | "how">): string {
    switch (event.how) {
        case "guard": return GLYPHS.shield;
        case "cover": return GLYPHS.house;
        case "smoke": return GLYPHS.flame;
        default: return glyphOf(event.what);
    }
}

function Glyph({d, className = "h-3 w-3"}: {d: string; className?: string}) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d={d} />
        </svg>
    );
}

const MOON = "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z";
const SUN = "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4";
const SUNRISE = "M4 18h16M7 18a5 5 0 0 1 10 0M12 5v6M9.5 7.5L12 5l2.5 2.5";
const SUNSET = "M4 18h16M7 18a5 5 0 0 1 10 0M12 11V5M9.5 8.5L12 11l2.5-2.5";
const PAW_PAD = "M8.5 19c0-3 2-5.2 4.2-5.2s4.2 2.2 4.2 5.2c0 1.2-1 1.8-2.1 1.5-1-.3-1.5-.4-2.1-.4s-1.1.1-2.1.4c-1.1.3-2.1-.3-2.1-1.5z";

/** The word for an event kind (`what`), or "Something happened" for one this page does not know. */
export function arkDayEventWord(what: string, words: MatchWords): string {
    switch (what) {
        case "ate": return words.dayEvAte;
        case "hungry": return words.dayEvHungry;
        case "got_away": return words.dayEvGotAway;
        case "missed_hunt": return words.dayEvMissedHunt;
        case "alarm": return words.dayEvAlarm;
        case "saved_by_friend": return words.dayEvSavedByFriend;
        case "saved_friend": return words.dayEvSavedFriend;
        case "made_friend": return words.dayEvMadeFriend;
        case "courted": return words.dayEvCourted;
        case "mated": return words.dayEvMated;
        case "found_mate": return words.dayEvFoundMate;
        case "laid": return words.dayEvLaid;
        case "signature": return words.dayEvSignature;
        case "gave_up_hunt": return words.dayEvGaveUpHunt;
        case "changed_target": return words.dayEvChangedTarget;
        case "recovered": return words.dayEvRecovered;
        case "released": return words.dayEvReleased;
        case "grown_up": return words.dayEvGrownUp;
        case "grew_old": return words.dayEvGrewOld;
        case "found_cache": return words.dayEvFoundCache;
        case "contest": return words.dayEvContest;
        default: return words.dayEvOther;
    }
}

/** Friends together (iOS ArkDayCopy.event(_:how:)): a friend's help told by how it went; a lookout's call, or none, reads as before. */
export function arkDayEventText(event: Pick<ArkDayEvent, "what" | "how">, words: MatchWords): string {
    if (event.what === "saved_by_friend") {
        if (event.how === "guard") return words.dayEvFriendGuarded;
        if (event.how === "cover") return words.dayEvFriendSheltered;
        if (event.how === "smoke") return words.dayEvFriendSmoke;
    } else if (event.what === "saved_friend") {
        if (event.how === "guard") return words.dayEvGuardedFriend;
        if (event.how === "cover") return words.dayEvShelteredFriend;
        if (event.how === "smoke") return words.dayEvWarnedFriendSmoke;
    }
    return arkDayEventWord(event.what, words);
}

function Track({day, words}: {day: ArkDayPlan; words: MatchWords}) {
    const bands = arkDayBands(day);
    const hunt = arkDayHuntMark(day);
    const nowLabel = day.nowWord ? `${words.dayNow} · ${day.nowWord}` : words.dayNow;
    const celestial: Array<[number, string]> = [[0, MOON], [6, SUNRISE], [12, SUN], [18, SUNSET], [24, MOON]];
    return (
        <div className="relative h-[58px] w-full" role="img" aria-label={day.nowWord ? `${words.dayNow}: ${day.nowWord}` : words.dayNow} data-testid="ark-day-track">
            <span className="absolute top-[26px] h-3 w-full rounded-full bg-[#1B2340]" />
            {bands.map((band) => (
                <span
                    key={`${band.from}-${band.to}-${band.ahead ? "a" : "p"}`}
                    className="absolute top-[26px] h-3 min-w-[2px]"
                    data-ahead={band.ahead ? "true" : undefined}
                    style={{
                        left: `${arkDayPercent(band.from)}%`,
                        width: `${Math.max(0, arkDayPercent(band.to) - arkDayPercent(band.from))}%`,
                        background: band.ahead ? "rgba(255,210,122,0.32)" : "linear-gradient(180deg,#FFD27A,#FFB454)"
                    }}
                />
            ))}
            {celestial.map(([hour, d]) => (
                <span key={hour} aria-hidden="true" className="absolute top-[41px] -translate-x-1/2 text-white/45" style={{left: `${arkDayMarkPercent(hour, 3)}%`}}>
                    <Glyph d={d} className="h-[11px] w-[11px]" />
                </span>
            ))}
            {day.events.map((event) => (
                <span key={event.id} aria-hidden="true" className="absolute top-[8px] grid h-[17px] w-[17px] -translate-x-1/2 place-items-center rounded-full bg-white/15 text-white" style={{left: `${arkDayMarkPercent(event.hour)}%`}}>
                    <Glyph d={arkDayGlyph(event)} className="h-[10px] w-[10px]" />
                </span>
            ))}
            {day.orders.map((order) => (
                <span key={order.id} aria-hidden="true" className="absolute top-[8px] grid h-[17px] w-[17px] -translate-x-1/2 place-items-center rounded-full text-black" style={{left: `${arkDayMarkPercent(order.etaHour ?? order.hour)}%`, backgroundColor: NEON}}>
                    <Glyph d={GLYPHS.flag} className="h-[10px] w-[10px]" />
                </span>
            ))}
            {hunt !== null ? (
                <span aria-hidden="true" className="absolute top-[26px] grid h-3 w-3 -translate-x-1/2 place-items-center" style={{left: `${arkDayPercent(hunt)}%`, color: "rgba(255,107,94,0.85)"}}>
                    <svg viewBox="0 0 24 24" className="h-3 w-3" fill="currentColor" aria-hidden="true" focusable="false"><circle cx="6.5" cy="10" r="1.8" /><circle cx="11" cy="6.5" r="1.8" /><circle cx="16" cy="7.5" r="1.8" /><circle cx="19" cy="12" r="1.8" /><path d={PAW_PAD} /></svg>
                </span>
            ) : null}
            <span aria-hidden="true" className="absolute top-[19px] h-[26px] w-[2px] -translate-x-1/2" style={{left: `${arkDayPercent(day.nowHour)}%`, backgroundColor: NEON}} />
            <span aria-hidden="true" className="absolute top-0 -translate-x-1/2 whitespace-nowrap text-[10px] font-extrabold leading-[10px]" style={{left: `${Math.min(86, Math.max(14, arkDayPercent(day.nowHour)))}%`, color: NEON}}>{nowLabel}</span>
        </div>
    );
}

function Row({glyph, text, detail, at, locale, tint}: {glyph: string; text: string; detail?: string | null; at: number; locale: string; tint: string}) {
    return (
        <li className="flex min-w-0 items-center gap-2 text-[13px] leading-5">
            <span aria-hidden="true" className="grid w-[18px] shrink-0 place-items-center" style={{color: tint}}><Glyph d={glyph} className="h-[13px] w-[13px]" /></span>
            <span className="min-w-0 truncate font-semibold text-white">{text}</span>
            {detail ? <span className="shrink-0 truncate text-[12px]" style={{color: NEON}}>{detail}</span> : null}
            <span className="ms-auto shrink-0 whitespace-nowrap text-[12px] text-white/50">{arkHumanAgo(at, Date.now(), locale, "short")}</span>
        </li>
    );
}

export function ArkDayTrack({day, compact = false, words, locale}: {day: ArkDayPlan; compact?: boolean; words: MatchWords; locale: string}) {
    const stateParts: string[] = [];
    if (day.state === "dormant") stateParts.push(words.dayDormant);
    else if (day.state === "resting") stateParts.push(words.dayResting);
    if (day.huntDue) stateParts.push(words.dayHuntDue);
    else if (day.huntAt !== null) stateParts.push(arkAroundSay(words.dayHuntAt, {time: arkAroundClock(day.huntAt, locale)}));
    if (day.awake !== null && day.state === null) stateParts.push(words.dayUsually);
    const {orders, events} = arkDayRows(day, compact);
    return (
        <div data-testid="ark-day">
            <Track day={day} words={words} />
            {stateParts.length ? <p className="mt-2.5 text-[12px] leading-4 text-white/60">{stateParts.join(" · ")}</p> : null}
            {day.events.length === 0 && day.orders.length === 0 ? (
                <p className="mt-2.5 text-[12px] leading-4 text-white/60">{words.dayNothingYet}</p>
            ) : (
                <ul className="mt-2.5 flex flex-col gap-1.5">
                    {orders.map((order) => (
                        <Row key={order.id} glyph={GLYPHS.flag} text={arkAroundSay(words.dayOrder, {act: order.act.replace(/_/g, " ")})} detail={order.state === "open" && order.etaAt !== null ? arkAroundSay(words.dayEtaAt, {time: arkAroundClock(order.etaAt, locale)}) : null} at={order.at} locale={locale} tint={NEON} />
                    ))}
                    {events.map((event) => (
                        <Row key={event.id} glyph={arkDayGlyph(event)} text={arkDayEventText(event, words)} at={event.at} locale={locale} tint="rgba(255,255,255,0.6)" />
                    ))}
                </ul>
            )}
        </div>
    );
}

export default ArkDayTrack;
