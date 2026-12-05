import type {PlanScene, TimelineEntry, VideoPlan} from "@/lib/content-video/plan";
import type {ShareCopy} from "@/lib/social/share-copy";
import {ARK_MOMENT_REAL_LINE, MOMENT_TITLE_TAIL} from "@/lib/ark-clips/moment-copy";
import {soundCreditsLine} from "@/lib/ark-clips/soundtrack";
import {ARK_END_URL, placeCues, type ArkMarks, type ArkShotPlan} from "@/lib/ark-clips/shots";

/**
 * The row an Ark clip becomes in `admin_content_videos` (its plan, timeline
 * and share copy), all from the shot plan's stored-data cues. Pure. The
 * burned-in words are drawn by overlays.tsx.
 */

/** "Diet: Grasses…", "Did you know? The…". */
function labelled(cue: {label?: string; text: string}): string {
    if (!cue.label) return cue.text;
    return /[?!:]$/.test(cue.label) ? `${cue.label} ${cue.text}` : `${cue.label}: ${cue.text}`;
}

/** The clip's chapters, as the watch page and the hook lab read a page video's timeline. */
export function arkClipTimeline(plan: ArkShotPlan, marks: ArkMarks): TimelineEntry[] {
    return placeCues(plan.cues, marks).map((cue) => ({
        start: Math.round(cue.start * 100) / 100,
        duration: Math.round((cue.stop - cue.start) * 100) / 100,
        narration: cue.kind === "end" ? "" : labelled(cue),
        overlay: cue.kind === "hook" ? cue.text : cue.kind === "end" ? `${cue.text} · ${ARK_END_URL}` : cue.label ?? "",
        kind: cue.kind === "hook" ? "hook" : cue.kind === "end" ? "end" : "scene"
    }));
}

const HASHTAGS = "#AnimalDex #TheArk #Animals #Wildlife";

/** Share copy from the clip's own words (no model: the owner drafts with Claude from /admin if wanted). */
export function arkClipShareCopy(plan: ArkShotPlan): ShareCopy {
    if (plan.moment) return arkMomentShareCopy(plan);
    const lines = plan.cues.filter((cue) => cue.kind === "caption").map(labelled);
    const hook = plan.hookText.charAt(0) + plan.hookText.slice(1).toLowerCase();
    const body = lines.slice(0, 3).join("\n");
    const url = `https://${ARK_END_URL}`;
    return {
        youtube: {title: plan.title.slice(0, 100), description: `${hook}.\n${body}\n\nSee the Ark live: ${url}\nSubscribe @animaldexapp for more.\n\n${HASHTAGS} #Shorts`},
        tiktok: {caption: `${hook} 🌍\n${lines[0] ?? ""}\nWhich animal should come aboard next?\nFollow @animaldex.app\n${HASHTAGS}`},
        instagram: {caption: `${hook} 🌍\n\n${body}\n\nFollow @animaldexapp for more.\n\n${HASHTAGS}`},
        facebook: {caption: `${hook}\n\n${body}\n\nSee the Ark live: ${url}\n#AnimalDex #TheArk`},
        x: {text: `${hook}. ${lines[0] ?? ""} #AnimalDex`.slice(0, 240)}
    };
}

/** Per moment type: the tags people search (lower-case, no spaces). */
const MOMENT_TAGS: Record<NonNullable<ArkShotPlan["moment"]>, string> = {
    hunt: "#WildlifeHunt #Predator",
    escape: "#Predator #Survival",
    forage: "#AnimalBehavior",
    birth: "#BabyAnimals #NewLife",
    hatch: "#BabyAnimals #Hatching",
    courtship: "#AnimalBehavior #Nature",
    extinction: "#Extinction #Conservation",
    death: "#CircleOfLife",
    contest: "#AnimalFight #Wildlife",
    display: "#AnimalBehavior #Courtship",
    play: "#AnimalsPlaying #CuteAnimals",
    power: "#AnimalPowers #AnimalBehavior"
};

/** "Grey Heron" → "#GreyHeron". */
function speciesTag(name: string | undefined): string {
    const tag = (name ?? "").replace(/[^A-Za-z0-9]+/g, " ").split(/\s+/).filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join("");
    return tag ? `#${tag}` : "";
}

/**
 * An Ark moment's copy (GROWTH item 2): the story in a line, what really happened (the record's sentence), that these
 * are real animals captured by players, the link, the sound credits (the recordings' licences ask for them), tags.
 */
export function arkMomentShareCopy(plan: ArkShotPlan): ShareCopy {
    // (The hook as written, its names' capitals kept: the title's (`replay-shots.ts`); the screen's is upper case.
    // Lower-casing that gave "This sumatran tiger shows its power: dense stealth".)
    const own = plan.title.endsWith(MOMENT_TITLE_TAIL) ? plan.title.slice(0, -MOMENT_TITLE_TAIL.length) : "";
    const hook = own || plan.hookText.charAt(0) + plan.hookText.slice(1).toLowerCase();
    // (A sentence ends with its stop: the X line ran "…a Scarlet Macaw Real animals…".)
    const sentence = (text: string) => (text && !/[.!?…]$/.test(text) ? `${text}.` : text);
    const record = sentence(plan.cues.find((cue) => cue.label === "From the Ark’s record")?.text ?? "");
    const url = `https://${ARK_END_URL}`;
    const credits = soundCreditsLine(plan.soundCredits ?? []);
    const species = plan.direction.replay ? Array.from(new Set(plan.direction.replay.cast.map((member) => member.record.name))).slice(0, 2) : [];
    const tags = [MOMENT_TAGS[plan.moment!], ...species.map(speciesTag), "#AnimalDex #Wildlife #Animals"].filter(Boolean).join(" ");
    const story = [record, `${ARK_MOMENT_REAL_LINE}: every animal on the Ark was photographed in real life by someone using AnimalDex.`].filter(Boolean).join("\n");
    return {
        youtube: {title: `${hook} 🐾 ${species[0] ?? "the Ark"} #Shorts`.slice(0, 100), description: `${story}\n\nWatch the Ark live: ${url}\n\n${credits ? `${credits}\n\n` : ""}${tags} #Shorts`},
        tiktok: {caption: `${hook} 🐾\n${record ? `${record}\n` : ""}Real animals, captured by our players. Watch live: animaldex.app/ark\n${tags}${credits ? `\n${credits}` : ""}`.slice(0, 2100)},
        instagram: {caption: `${hook} 🐾\n\n${story}\n\nWatch the Ark live: link in bio (animaldex.app/ark)\n\n${credits ? `${credits}\n\n` : ""}${tags}`.slice(0, 2100)},
        facebook: {caption: `${hook}\n\n${story}\n\nWatch the Ark live: ${url}${credits ? `\n\n${credits}` : ""}`},
        x: {text: `${[sentence(hook), record].filter(Boolean).join(" ").slice(0, 180)} Real animals, captured by our players: ${url}`}
    };
}

/**
 * The `plan` column of the clip's row: the same VideoPlan shape page videos
 * keep, with format "ark" (the hook lab and format board read it). Scenes
 * are the captions (no voice, no AI clips: `visual: "card"`).
 */
export function arkClipVideoPlan(plan: ArkShotPlan, marks: ArkMarks): VideoPlan & {ark: {shot: ArkShotPlan["kind"]; dataSource: ArkShotPlan["dataSource"]; asOf: string | null; counts: ArkShotPlan["counts"]; subject: ArkShotPlan["subject"]; facts: ArkShotPlan["facts"]}} {
    const scenes: PlanScene[] = placeCues(plan.cues, marks).filter((cue) => cue.kind === "caption").map((cue) => ({
        narration: labelled(cue),
        overlay: cue.label ?? "",
        visual: "card",
        image: 0,
        focusX: 0.5,
        motionPrompt: ""
    }));
    return {
        format: "ark",
        title: plan.title,
        hookText: plan.hookText,
        scenes,
        ctaNarration: "",
        ctaText: ARK_END_URL,
        musicMood: plan.kind === "meal_chase" ? "intense" : plan.kind === "day_to_night" ? "mystery" : "wonder",
        share: arkClipShareCopy(plan),
        ark: {shot: plan.kind, dataSource: plan.dataSource, asOf: plan.asOf, counts: plan.counts, subject: plan.subject, facts: plan.facts}
    };
}
