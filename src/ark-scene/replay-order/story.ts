/**
 * Order replays (lane ORDER-EXPERIENCE): the host's story for the player. Pure (no DOM), so it is tested on its own.
 */

/**
 * (lane ORDER-EXPERIENCE) The order's story, handed in by the host (`replay:story`, the order card's own words: the beats in the
 * animal's voice and the key moment, all from real rows). With it the captions speak in the animal's voice and the moment gets a
 * short slow-down and a closer frame; without it (an older host, the shared page) the player is exactly as before.
 */
export type ReplayStory = {lines: Array<{at: number; text: string}>; moment: {at: number; text: string} | null};
/** The slow-down around the moment: from this long before it to this long after, at this rate (1 = normal). */
export const STORY_SLOW = {lead: 700, tail: 1600, rate: 0.45, zoom: 0.8} as const;

/** A `replay:story` message read (closed, bounded; times are file ms from t0, mapped to play time); null when it says nothing. */
export function readReplayStory(m: {[key: string]: unknown}, toPlay: (fileMs: number) => number, duration: number): ReplayStory | null {
    const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : null);
    const ms = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 3_600_000 ? Math.min(duration, Math.max(0, toPlay(v))) : null);
    const lines: ReplayStory["lines"] = [];
    if (Array.isArray(m.lines)) {
        for (const l of m.lines.slice(0, 16)) {
            if (!l || typeof l !== "object") continue;
            const at = ms((l as Record<string, unknown>).t_ms), t = text((l as Record<string, unknown>).text);
            if (at !== null && t) lines.push({at, text: t});
        }
    }
    lines.sort((a, b) => a.at - b.at);
    let moment: ReplayStory["moment"] = null;
    if (m.moment && typeof m.moment === "object") {
        const at = ms((m.moment as Record<string, unknown>).t_ms), t = text((m.moment as Record<string, unknown>).text);
        if (at !== null && t) moment = {at, text: t};
    }
    return lines.length || moment ? {lines, moment} : null;
}

/** The story line at a play time (the last one begun), or null. */
export function storyLineAt(story: ReplayStory | null, play: number): string | null {
    if (!story) return null;
    let line: string | null = null;
    for (const l of story.lines) {
        if (l.at <= play + 1) line = l.text;
        else break;
    }
    return line;
}

/** Whether a play time is inside the moment's slow-down. */
export function inStoryMoment(story: ReplayStory | null, play: number): boolean {
    const m = story?.moment;
    return !!m && play >= m.at - STORY_SLOW.lead && play <= m.at + STORY_SLOW.tail;
}
