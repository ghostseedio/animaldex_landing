import {getAnimalsWorkPoints, getPerspectiveFlow} from "@/data/animal-perspective";
import {getHowItWorksContent} from "@/data/how-it-works";
import {flowWithWeek, howWithWeek, pointsWithWeek} from "@/lib/ark-week/how";
import type {ArkWeekWords} from "@/lib/ark-week/words";

/** What several pages and their text copies tell in the same words: with the week where its words are given, as today without them. */

export function howTold(locale: string, week: ArkWeekWords | null) {
    const content = getHowItWorksContent(locale);
    return week ? howWithWeek(content, week) : content;
}

export function pointsTold(locale: string, week: ArkWeekWords | null) {
    const points = getAnimalsWorkPoints(locale);
    return week ? pointsWithWeek(points, week) : points;
}

export function flowTold(locale: string, week: ArkWeekWords | null) {
    const flow = getPerspectiveFlow(locale);
    return week ? flowWithWeek(flow, week) : flow;
}
