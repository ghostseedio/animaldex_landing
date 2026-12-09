/**
 * 3.4 Phase 2 web words (`companions.ark.earn|yours|moments|videoPage|nearby|levels` in the 45 bundles; English here, key by
 * key under any language's missing words; a test keeps these equal to en.json). Counts are ICU plurals: fill them with
 * fillPluralWords(template, values, locale) so each language gets its real plural form (P1).
 */

import {ARK_LEVELS_WORDS_EN, type ArkLevelsWords} from "@/lib/card-level-words";
import {ARK_MISSIONS_WORDS_EN, type ArkMissionsWords} from "@/lib/missions-words";

export type ArkEarnWords = {
    earnedToday: string;
    earnedWhy: string;
    whyAte: string;
    whyYoung: string;
    whyEscaped: string;
    whyJoin: string;
    earnsDaily: string;
    zoo: string;
    info: string;
    infoLabel: string;
};
export const ARK_EARN_WORDS_EN: ArkEarnWords = {
    earnedToday: "Earned {n, plural, one {# Power point} other {# Power points}} today",
    earnedWhy: "{line} · {why}",
    whyAte: "it ate",
    whyYoung: "it raised young",
    whyEscaped: "it escaped a predator",
    whyJoin: "{a} and {b}",
    earnsDaily: "It earns Power points each day it lives in the wild.",
    /** CLIENT-SPEC 6: kept animals earn the zoo's daily XP, wild ones up to the cap ({zoo}, {wild} are the server's weights). */
    zoo: "Zoo animals earn {zoo} XP a day. Wild ones earn up to {wild}.",
    info: "Wild animals earn Power points each day they live: more when they eat, raise young or escape a predator.",
    infoLabel: "How Power points work"
};

export type ArkYoursWords = {
    title: string;
    seeAll: string;
    pointsToday: string;
    emptyTitle: string;
    emptyButton: string;
};
export const ARK_YOURS_WORDS_EN: ArkYoursWords = {
    title: "Your animals in the Ark",
    seeAll: "See all",
    pointsToday: "+{n, plural, one {# point} other {# points}} today",
    emptyTitle: "Photograph any animal — it joins the Ark",
    emptyButton: "Take a photo"
};

export type ArkMomentsWords = {
    title: string;
    watchWithPro: string;
    share: string;
    copied: string;
    close: string;
    kindMoment: string;
    kindStory: string;
    kindLesson: string;
    kindUpload: string;
    count: string;
};
export const ARK_MOMENTS_WORDS_EN: ArkMomentsWords = {
    title: "Moments",
    watchWithPro: "Watch with Pro",
    share: "Share",
    copied: "Link copied",
    close: "Close",
    kindMoment: "In the Ark",
    kindStory: "Its story",
    kindLesson: "Lesson video",
    kindUpload: "Your video",
    count: "{n, plural, one {# clip} other {# clips}}"
};

export type ArkVideoPageWords = {
    seeInArk: string;
    getApp: string;
    momentTitle: string;
    cardTitle: string;
    powerLine: string;
    back: string;
    privateNote: string;
};
export const ARK_VIDEOPAGE_WORDS_EN: ArkVideoPageWords = {
    seeInArk: "See it in the Ark",
    getApp: "Get the app",
    momentTitle: "{species} in the Ark",
    cardTitle: "{name} on AnimalDex",
    powerLine: "{power}: {line}",
    back: "Back",
    privateNote: "Only you can see this video."
};

export type ArkNearbyWords = {
    thisWeek: string;
    twoWeeks: string;
    catchOne: string;
};
export const ARK_NEARBY_WORDS_EN: ArkNearbyWords = {
    thisWeek: "A {species} was spotted near you this week — catch one?",
    twoWeeks: "A {species} was spotted near you in the last two weeks — catch one?",
    catchOne: "Catch one"
};

export type ArkPhase2Words = {earn: ArkEarnWords; yours: ArkYoursWords; moments: ArkMomentsWords; videoPage: ArkVideoPageWords; nearby: ArkNearbyWords; levels: ArkLevelsWords; missions: ArkMissionsWords};

export const ARK_PHASE2_WORDS_EN: ArkPhase2Words = {
    earn: ARK_EARN_WORDS_EN,
    yours: ARK_YOURS_WORDS_EN,
    moments: ARK_MOMENTS_WORDS_EN,
    videoPage: ARK_VIDEOPAGE_WORDS_EN,
    nearby: ARK_NEARBY_WORDS_EN,
    levels: ARK_LEVELS_WORDS_EN,
    missions: ARK_MISSIONS_WORDS_EN
};

/** The seven groups out of the companion words' `ark` (English key by key where missing). */
export function phase2WordsOf(ark: Partial<Record<keyof ArkPhase2Words, unknown>> | null | undefined): ArkPhase2Words {
    const pick = <T extends Record<string, string>>(en: T, raw: unknown): T => {
        const out = {...en};
        if (raw && typeof raw === "object") {
            for (const key of Object.keys(en) as (keyof T)[]) {
                const value = (raw as Record<string, unknown>)[key as string];
                if (typeof value === "string" && value.trim()) out[key] = value as T[keyof T];
            }
        }
        return out;
    };
    return {
        earn: pick(ARK_EARN_WORDS_EN, ark?.earn),
        yours: pick(ARK_YOURS_WORDS_EN, ark?.yours),
        moments: pick(ARK_MOMENTS_WORDS_EN, ark?.moments),
        videoPage: pick(ARK_VIDEOPAGE_WORDS_EN, ark?.videoPage),
        nearby: pick(ARK_NEARBY_WORDS_EN, ark?.nearby),
        levels: pick(ARK_LEVELS_WORDS_EN, ark?.levels),
        missions: pick(ARK_MISSIONS_WORDS_EN, ark?.missions)
    };
}
