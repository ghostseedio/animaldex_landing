/**
 * Missions v2 (3.4 lane C34-MISSIONS; CLIENT-SPEC in ~/AnimalDex-work/c34-missions): the board the server reads out in ONE call,
 * `missions_v2(p_tz)`. This file is the pure part: decoding the answer, the next card, the reward line, the reset lines, where
 * Go leads and the per-person cache the screen shows first. No mission word is written here: titles and details come
 * translated from the server.
 */

export const MISSION_KINDS = ["capture", "lesson", "training", "chat", "ark", "ark_tag", "card", "invite"] as const;
export type MissionKind = (typeof MISSION_KINDS)[number];
export type MissionPeriod = "daily" | "weekly" | "once";

export type MissionAction = {
    /** The server's kind when it is one this build knows; null for a newer one (Go then opens the card or Capture). */
    kind: MissionKind | null;
    /** The server's kind as sent, for the tracker. */
    rawKind: string;
    captureId: string | null;
};

export type MissionItem = {
    slug: string;
    title: string;
    detail: string;
    period: MissionPeriod;
    progress: number;
    target: number;
    done: boolean;
    rewardXp: number;
    rewardCredits: number;
    sort: number;
    /** Null when the mission is done. */
    action: MissionAction | null;
};

/** One mission paid by THIS call: the toast. */
export type MissionAward = {
    slug: string;
    title: string;
    xp: number;
    credits: number;
    captureId: string | null;
    animalName: string | null;
};

export type MissionsBoard = {
    tz: string | null;
    dayResetsAt: string | null;
    weekResetsAt: string | null;
    weekCredits: {earned: number; max: number};
    /** The ONE card on top (the first open mission); null when everything open is done. */
    next: MissionItem | null;
    today: MissionItem[];
    week: MissionItem[];
    milestones: MissionItem[];
    awarded: MissionAward[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function record(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function whole(value: unknown, fallback = 0): number {
    const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : fallback;
}

function text(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
}

function captureIdOf(value: unknown): string | null {
    const id = text(value).toLowerCase();
    return UUID.test(id) ? id : null;
}

function decodeAction(value: unknown): MissionAction | null {
    const row = record(value);
    if (!row) return null;
    const rawKind = text(row.kind);
    if (!rawKind) return null;
    const kind = (MISSION_KINDS as readonly string[]).includes(rawKind) ? rawKind as MissionKind : null;
    return {kind, rawKind, captureId: captureIdOf(row.capture_id ?? row.captureId)};
}

export function decodeMissionItem(value: unknown): MissionItem | null {
    const row = record(value);
    if (!row) return null;
    const slug = text(row.slug);
    const title = text(row.title);
    if (!slug || !title) return null;
    const period = row.period === "weekly" || row.period === "once" ? row.period : "daily";
    const target = Math.max(1, whole(row.target, 1));
    const done = row.done === true;
    return {
        slug,
        title,
        detail: text(row.detail),
        period,
        progress: done ? target : Math.min(whole(row.progress), target),
        target,
        done,
        rewardXp: whole(row.reward_xp ?? row.rewardXp),
        rewardCredits: whole(row.reward_credits ?? row.rewardCredits),
        sort: whole(row.sort),
        action: done ? null : decodeAction(row.action)
    };
}

function decodeItems(value: unknown): MissionItem[] {
    return (Array.isArray(value) ? value : []).map(decodeMissionItem).filter((item): item is MissionItem => item !== null);
}

function decodeAward(value: unknown): MissionAward | null {
    const row = record(value);
    if (!row) return null;
    const slug = text(row.slug);
    if (!slug) return null;
    return {
        slug,
        title: text(row.title),
        xp: whole(row.xp),
        credits: whole(row.credits),
        captureId: captureIdOf(row.capture_id ?? row.captureId),
        animalName: text(row.animal_name ?? row.animalName) || null
    };
}

function isoOrNull(value: unknown): string | null {
    const raw = text(value);
    return raw && Number.isFinite(Date.parse(raw)) ? raw : null;
}

/** The `missions_v2` answer. Null when it is not a board at all (the caller shows the quiet "couldn't load" line). */
export function decodeMissionsBoard(raw: unknown): MissionsBoard | null {
    const row = record(raw);
    if (!row) return null;
    if (!Array.isArray(row.today) && !Array.isArray(row.week) && !Array.isArray(row.milestones)) return null;
    const credits = record(row.week_credits ?? row.weekCredits);
    return {
        tz: text(row.tz) || null,
        dayResetsAt: isoOrNull(row.day_resets_at ?? row.dayResetsAt),
        weekResetsAt: isoOrNull(row.week_resets_at ?? row.weekResetsAt),
        weekCredits: {earned: whole(credits?.earned), max: whole(credits?.max)},
        next: decodeMissionItem(row.next),
        today: decodeItems(row.today),
        week: decodeItems(row.week),
        milestones: decodeItems(row.milestones),
        awarded: (Array.isArray(row.awarded) ? row.awarded : []).map(decodeAward).filter((award): award is MissionAward => award !== null)
    };
}

/** A missing function (PGRST202 / 42883 / a 404): the server does not have `missions_v2` yet. */
export function isMissingMissionsFunction(error: {code?: string | null; message?: string | null; status?: number | null} | null | undefined): boolean {
    if (!error) return false;
    if (error.code === "PGRST202" || error.code === "42883" || error.status === 404) return true;
    return /missions_v2/.test(error.message ?? "") && /does not exist|could not find/i.test(error.message ?? "");
}

// MARK: The screen's reads of the board

/** Done missions of a list. */
export function doneCount(items: MissionItem[]): number {
    return items.filter((item) => item.done).length;
}

/** Milestones in the order the folded list shows them: open ones as the server sorts them, done ones last. */
export function milestonesOrdered(items: MissionItem[]): MissionItem[] {
    return [...items.filter((item) => !item.done), ...items.filter((item) => item.done)];
}

/** The card on top: the server's `next`, and when it sends none while an open mission exists, the first open one (today, week, milestones). */
export function nextMission(board: MissionsBoard): MissionItem | null {
    if (board.next) return board.next;
    return [...board.today, ...board.week, ...board.milestones].find((item) => !item.done) ?? null;
}

/** The Credits each weekly mission adds (the server's own number from the week's rows; 2 when none says). */
export function weeklyCreditEach(board: Pick<MissionsBoard, "week">): number {
    return board.week.find((item) => item.rewardCredits > 0)?.rewardCredits ?? 2;
}

/** Whether a progress bar shows (a target of more than one) and how full it is, 0 to 1. */
export function missionBar(item: Pick<MissionItem, "progress" | "target" | "done">): {shown: boolean; fraction: number} {
    if (item.target <= 1) return {shown: false, fraction: item.done ? 1 : 0};
    return {shown: true, fraction: item.done ? 1 : Math.max(0, Math.min(1, item.progress / item.target))};
}

/**
 * The reward line (CLIENT-SPEC 3): "+10 XP" in lime, then, when Credits are paid too, " · +2 Credits". A zero is never shown;
 * a mission that pays nothing has no line.
 */
export function missionReward(item: Pick<MissionItem, "rewardXp" | "rewardCredits">): {xp: number | null; credits: number | null} {
    return {xp: item.rewardXp > 0 ? item.rewardXp : null, credits: item.rewardCredits > 0 ? item.rewardCredits : null};
}

/** The toast of a mission paid: a lime lead "+10 XP" and the white title, with " · +2 Credits" when Credits were paid. */
export function awardToast(award: MissionAward, words: {xp: (xp: number) => string; credits: (credits: number) => string; complete: string}): {lead: string | null; text: string} {
    const title = award.title || words.complete;
    const lead = award.xp > 0 ? words.xp(award.xp) : null;
    return {lead, text: award.credits > 0 ? `${title} · ${words.credits(award.credits)}` : title};
}

/** The screen reader's line for a row: "<title>, <reward>, <n of m>, Done". The button state is the element's role. */
export function missionAria(item: MissionItem, parts: {xp: string | null; credits: string | null; count: string | null; done: string}): string {
    return [item.title, [parts.xp, parts.credits].filter(Boolean).join(" · "), parts.count, item.done ? parts.done : null].filter((part): part is string => Boolean(part)).join(", ");
}

// MARK: Reset lines

/**
 * "5 h 12 min" for the day, "2 days" for the week (days when a day or more is left): the platform's own unit words in the
 * reader's language. A time already past reads as the shortest, "1 min".
 */
export function formatResetsIn(ms: number, locale: string): string {
    const left = Math.max(0, ms);
    const unit = (value: number, name: "day" | "hour" | "minute") => {
        try {
            return new Intl.NumberFormat(locale, {style: "unit", unit: name, unitDisplay: "short"}).format(value);
        } catch {
            return `${value} ${name === "minute" ? "min" : name === "hour" ? "h" : value === 1 ? "day" : "days"}`;
        }
    };
    const days = Math.floor(left / 86_400_000);
    if (days >= 1) return unit(days, "day");
    const totalMinutes = Math.max(1, Math.ceil(left / 60_000));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours === 0) return unit(minutes, "minute");
    return minutes === 0 ? unit(hours, "hour") : `${unit(hours, "hour")} ${unit(minutes, "minute")}`;
}

/** The time left to an ISO instant as the reset line's words, or null when the server sent none. */
export function resetsInText(iso: string | null, now: number, locale: string): string | null {
    if (!iso) return null;
    const at = Date.parse(iso);
    return Number.isFinite(at) ? formatResetsIn(at - now, locale) : null;
}

// MARK: Go

export type MissionGo =
    | {type: "href"; href: string}
    /** Invite a friend: the share-link flow, no page. */
    | {type: "invite"}
    /** The Ark with that card's animal: needs the animal's id, asked for the card. */
    | {type: "ark"; captureId: string};

const card = (captureId: string, query: string) => `/app/capture/${encodeURIComponent(captureId)}${query}`;

/**
 * Where Go leads (CLIENT-SPEC 4). `prefix` is the locale's ("/id" or ""). A target that cannot open (no card to go to) opens the
 * card list, Capture or the chat tab: never a dead button. A kind this build does not know opens the card, else Capture.
 */
export function missionGo(action: MissionAction | null, prefix = ""): MissionGo {
    const to = (path: string): MissionGo => ({type: "href", href: `${prefix}${path}`});
    const id = action?.captureId ?? null;
    switch (action?.kind) {
        case "capture": return to("/app/capture");
        case "lesson": return id ? to(card(id, "?tab=about&lesson=1")) : to("/app/collection");
        case "training": return id ? to(card(id, "?talk=warmup")) : to("/app/collection");
        case "chat": return id ? to(card(id, "?talk=1")) : to("/app/companions");
        case "ark": return id ? {type: "ark", captureId: id} : to("/ark");
        case "ark_tag": return id ? to(card(id, "?arktag=1")) : to("/app/collection");
        case "card": return id ? to(card(id, "?levels=1")) : to("/app/collection");
        case "invite": return {type: "invite"};
        default: return id ? to(card(id, "")) : to("/app/capture");
    }
}

/** The Ark's link for a card's animal (the capture page's "See it in the Ark"), or the Ark when its animal is not known. */
export function arkHrefFor(animalId: string | null | undefined, prefix = ""): string {
    const id = text(animalId).toLowerCase();
    return UUID.test(id) ? `${prefix}/ark?focus=${encodeURIComponent(id)}&follow=1&from=capture` : `${prefix}/ark`;
}

/** The person's own link to share: their profile with their code (`?ref=`, as the apps' share links carry it), else the site. */
export function referralShareUrl(siteUrl: string, username: string | null | undefined, code: string | null | undefined): string {
    const base = siteUrl.replace(/\/+$/, "");
    const handle = text(username);
    const ref = text(code);
    const path = handle ? `${base}/u/${encodeURIComponent(handle)}` : `${base}/`;
    return ref && /^[A-Za-z0-9_-]{4,40}$/.test(ref) ? `${path}?ref=${encodeURIComponent(ref)}` : path;
}

// MARK: The cache (per person, on this device)

const CACHE_KEY = "animaldex.missions.v2";
const CACHE_VERSION = 1;
export const MILESTONES_OPEN_KEY = "animaldex.missions.milestones-open";

/** The last answer for this person, or null. Shown at once while the next one is on its way. */
export function readMissionsCache(userId: string | null | undefined, storage: Pick<Storage, "getItem"> | null): MissionsBoard | null {
    if (!userId || !storage) return null;
    try {
        const raw = storage.getItem(`${CACHE_KEY}.${userId}`);
        if (!raw) return null;
        const body = JSON.parse(raw) as {v?: number; board?: unknown};
        if (body.v !== CACHE_VERSION) return null;
        const board = decodeMissionsBoard(body.board);
        // What it paid belongs to the call that paid it: never shown again from the cache.
        return board ? {...board, awarded: []} : null;
    } catch {
        return null;
    }
}

export function writeMissionsCache(userId: string | null | undefined, board: MissionsBoard, storage: Pick<Storage, "setItem"> | null): void {
    if (!userId || !storage) return;
    try {
        storage.setItem(`${CACHE_KEY}.${userId}`, JSON.stringify({v: CACHE_VERSION, board: toWire(board)}));
    } catch {
        // Private window or a full disk: the board shows from the network only.
    }
}

/** The board back in the server's shape, so the cache reads through the same decoder. */
function toWire(board: MissionsBoard) {
    const item = (value: MissionItem) => ({
        slug: value.slug,
        title: value.title,
        detail: value.detail,
        period: value.period,
        progress: value.progress,
        target: value.target,
        done: value.done,
        reward_xp: value.rewardXp,
        reward_credits: value.rewardCredits,
        sort: value.sort,
        action: value.action ? {kind: value.action.rawKind, capture_id: value.action.captureId} : null
    });
    return {
        tz: board.tz,
        day_resets_at: board.dayResetsAt,
        week_resets_at: board.weekResetsAt,
        week_credits: board.weekCredits,
        next: board.next ? item(board.next) : null,
        today: board.today.map(item),
        week: board.week.map(item),
        milestones: board.milestones.map(item),
        awarded: []
    };
}
