/**
 * The server's two answers for visitors (`season_public_v1`, `season_public_results_v1`) as the pages' own shapes. Kinds, places and numbers
 * only: whatever else an answer might carry is not taken over. Anything that is not such an answer is null.
 */
import {kindOf} from "@/lib/ark-week/kind";
import {dotsOf} from "@/lib/ark-week/land";
import {ARK_HEART_CAUSES, ARK_WEEK_STATES, type ArkHeartCause, type ArkKindResult, type ArkWeek, type ArkWeekKind, type ArkWeekResults} from "@/lib/ark-week/week";
import {ARK_GROUPS} from "@/lib/ark-rankings";

type Raw = Record<string, unknown>;

const record = (value: unknown): Raw | null => (typeof value === "object" && value !== null && !Array.isArray(value) ? value as Raw : null);
const list = (value: unknown): Raw[] => (Array.isArray(value) ? value.map(record).filter((item): item is Raw => item !== null) : []);
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const time = (value: unknown): number => (typeof value === "string" ? Date.parse(value) || 0 : 0);
const kind = (value: unknown): ArkWeekKind | null => {
    const raw = record(value);
    return raw && typeof raw.kind === "string" && raw.kind ? kindOf(raw.kind, typeof raw.slug === "string" ? raw.slug : null) : null;
};

const MOMENTS = ["away", "upset", "saved", "friends", "young", "title"] as const;
const TITLES = ["cat", "bird", "water"] as const;

export function arkWeekOf(value: unknown): ArkWeek | null {
    const raw = record(value), state = ARK_WEEK_STATES.find((one) => one === raw?.state);
    if (!raw || !state || typeof raw.season !== "number" || !time(raw.starts_at)) return null;
    const winner = kind(raw.winner), won = record(raw.winner);
    return {
        now: time(raw.now), state, season: raw.season, startsAt: time(raw.starts_at), finalAt: time(raw.final_at), endsAt: time(raw.ends_at),
        // (None planned yet: the next one is a week after this one began.)
        nextAt: time(raw.next_at) || time(raw.starts_at) + 7 * 86_400_000, entered: count(raw.entered), left: count(raw.left ?? raw.entered), kinds: count(raw.kinds), dry: Math.min(Math.max(count(raw.dry), 0), 1),
        dots: typeof raw.at === "string" && raw.at ? dotsOf(raw.at, count(raw.from), count(raw.step)) : null,
        moments: list(raw.moments).flatMap((item) => {
            const what = MOMENTS.find((one) => one === item.what), a = kind(item.a);
            return what && a ? [{at: time(item.at), what, a, b: kind(item.b), title: TITLES.find((one) => one === item.title) ?? null}] : [];
        }),
        titles: list(raw.titles).flatMap((item) => {
            const title = TITLES.find((one) => one === item.title);
            return title ? [{title, left: count(item.left), holder: kind(item.holder)}] : [];
        }),
        ten: list(raw.ten).flatMap((item) => {
            const one = kind(item);
            return one ? [{...one, place: typeof item.place === "number" ? item.place : null}] : [];
        }),
        winner: winner && won ? {...winner, away: count(won.away), caught: count(won.caught), friends: count(won.friends)} : null,
        hall: list(raw.hall).flatMap((item) => {
            const one = kind(item);
            return one ? [{...one, season: count(item.season), endsAt: time(item.ends_at), entered: count(item.entered)}] : [];
        })
    };
}

export function arkResultsOf(value: unknown): ArkWeekResults | null {
    const raw = record(value);
    if (!raw || !count(raw.weeks)) return null;
    const lost = record(raw.hearts) ?? {};
    const hearts = Object.fromEntries(ARK_HEART_CAUSES.map((cause) => [cause, count(lost[cause === "clash" ? "fight" : cause])])) as Record<ArkHeartCause, number>;
    return {
        weeks: count(raw.weeks), endsAt: time(raw.ends_at), entered: count(raw.entered), hearts,
        kinds: list(raw.kinds).flatMap((item): ArkKindResult[] => {
            const one = kind(item);
            return one ? [{...one, group: ARK_GROUPS.find((group) => group === item.group) ?? "other", animals: count(item.animals), days: count(item.days), ten: count(item.ten), crowns: count(item.crowns)}] : [];
        })
    };
}
