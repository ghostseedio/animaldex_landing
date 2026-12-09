import {arkReplayModels, planArkBoutReplay, planArkEventReplay, type ArkBout, type ArkEventReplay, type ArkReplayKind} from "@/ark-scene/replay/event-replay";
import {arkReplayText} from "@/ark-scene/replay/text";
import {arkMomentCues, arkMomentHook, MOMENT_TITLE_TAIL} from "@/lib/ark-clips/moment-copy";
import type {ArkMomentFacts, ArkMomentType} from "@/lib/ark-clips/moment-picker";
import {END_SECONDS, MIN_CLIP_SECONDS, slugify, type ArkClipInput, type ArkCue, type ArkMark, type ArkShotPlan} from "@/lib/ark-clips/shots";

/**
 * The plan of a replay clip (`npm run ark:clip -- --replay <event id>`, `/ark?record=1&replay=<event id>`): one
 * recorded event filmed at its own time. Pure, as `planArkShot` is.
 *
 * What the clip shows is the event's row and nothing else (`ark-scene/replay/event-replay.ts`: the record decides, and
 * nothing ahead of `now` is replayed). Every word on screen is the live log's own sentence for the event and its
 * time; no user is named (a replay names species only, as Ark Lite does).
 */

/** Seconds of the animals' own day before the event, by kind (a death is watched alive a little longer). */
const LEAD: Record<ArkReplayKind, number> = {mated: 2.5, birth: 2.5, death: 4.5, extinct: 4.5, meal: 8, escaped: 3, last_stand: 0.5, released: 0.5, courting: 2.5, contest: 2.5, bout: 2, bite: 3};

const at = (mark: ArkMark, offset: number) => ({mark, offset});

export type ArkReplayShotInput = Pick<ArkClipInput, "snapshot" | "fixture" | "now"> & {
    /** The event log as the server answers it (the page's `info().events`): it must hold the event. */
    rawEvents: unknown;
    /** A mating's mount: the camera pulls away (default), or films it. */
    mount?: "cutaway" | "show";
    /** Pin the light to this hour instead of the island's own at the event's time. */
    hour?: number | null;
    /** The night's lift as a scale on the shot's own (1, the default; 0: the night as the Ark shows it). */
    nightGain?: number | null;
    /** GROWTH: an Ark moment (`moment-picker.ts`): the story's words (`moment-copy.ts`) and a `moment-` slug. */
    moment?: ArkMomentType | null;
    /** GROWTH moments v2: the record's facts for the hook (`arkMomentFacts`). */
    momentFacts?: ArkMomentFacts | null;
};

/** GROWTH moments v2: the lens's depth of field for a moment (photo mode's aperture scale, 0-1). */
export const ARK_MOMENT_APERTURE = 0.55;

/** The replay clip's plan. Throws `ArkReplayUnavailable` (unknown event, not released yet, a kind that is not replayed). */
export function planArkReplayShot(eventId: string | number, input: ArkReplayShotInput): ArkShotPlan {
    return planOfReplay(planArkEventReplay(eventId, input.rawEvents, input.snapshot, {now: input.now.getTime()}), input);
}

/** GROWTH v4: a wild pair's play bout or contest (`ArkSceneHandle.pairBouts`) filmed at its time: the same plan. */
export function planArkBoutShot(bout: ArkBout, input: Omit<ArkReplayShotInput, "rawEvents">): ArkShotPlan {
    return planOfReplay(planArkBoutReplay(bout, input.snapshot, {now: input.now.getTime()}), input);
}

function planOfReplay(replay: ArkEventReplay, input: Omit<ArkReplayShotInput, "rawEvents">): ArkShotPlan {
    const text = arkReplayText(replay, null, "en-GB", {sample: input.fixture || replay.provisional});
    const hook = text.headline.toUpperCase();
    const cues: ArkCue[] = [
        {kind: "hook", text: hook, from: at("start", 0), to: at("start", 3.4)},
        {kind: "caption", label: "From the Ark’s record", text: text.when, from: at("start", 3.8), to: at("start", 9.4)}
    ];
    let from = 9.8;
    text.lines.slice(0, 2).forEach((line, i) => {
        // (SEE-IT: a meal's "no longer aboard" once its prey is still, the act's last seconds, not over the chase.)
        if (replay.kind === "meal" && i === 0) cues.push({kind: "caption", text: line, from: at("actEnd", -5.4), to: at("actEnd", 2)});
        else cues.push({kind: "caption", text: line, from: at("start", from), to: at("start", from + 5)});
        from += 5.4;
    });
    cues.push({kind: "end", text: "THE ARK", from: at("end", 0), to: at("end", END_SECONDS)});
    const moment = input.moment ?? null;
    const facts = input.momentFacts ?? null;
    const momentWords = moment ? arkMomentHook(moment, replay, facts) : null;
    const momentHook = momentWords?.hook ?? null;
    // (A payoff's punch line on screen; the posts' title keeps the long, searchable hook.)
    const momentTitle = momentWords?.title ?? momentHook;
    if (moment) cues.splice(0, cues.length, ...arkMomentCues(moment, replay, text, facts));
    const first = replay.cast[0]?.record ?? null;
    const sample = input.fixture || replay.provisional;
    const slug = `${sample ? "sample-" : ""}${moment ? `moment-${moment}` : "replay"}-${replay.kind.replace(/_/g, "-")}-${slugify(replay.species.name || first?.name || "ark")}-${replay.eventId}`.slice(0, 120);
    return {
        kind: replay.kind,
        slug,
        title: momentTitle ? `${momentTitle}${MOMENT_TITLE_TAIL}` : `${text.headline} on the AnimalDex Ark (${replay.at.slice(0, 10)})`,
        hookText: momentHook ? momentHook.toUpperCase() : hook,
        direction: {
            kind: replay.kind,
            hours: {from: input.hour ?? 10.5, to: input.hour ?? 10.5},
            lead: LEAD[replay.kind],
            linger: 2.4,
            end: END_SECONDS,
            minSeconds: MIN_CLIP_SECONDS,
            subject: first?.id ?? null,
            act: null,
            preload: arkReplayModels(replay),
            replay,
            replayHour: input.hour ?? null,
            ...(input.mount ? {mount: input.mount} : {}),
            ...(typeof input.nightGain === "number" && input.nightGain !== 1 ? {nightGain: input.nightGain} : {}),
            // (A moment: low and close from the front quarter, the subject sharp against a soft ground.)
            ...(moment ? {look: "cinematic" as const, focus: ARK_MOMENT_APERTURE} : {})
        },
        cues,
        facts: [],
        subject: first ? {id: first.id, name: first.name, speciesProfileId: first.species_profile_id, modelSlug: first.model_slug} : null,
        dataSource: input.fixture ? "fixture" : "live",
        ...(moment ? {moment} : {}),
        counts: input.snapshot.counts,
        asOf: input.snapshot.as_of
    };
}
