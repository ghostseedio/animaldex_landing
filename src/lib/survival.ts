/**
 * Survival (~/AnimalDex-work/survival/SPEC.md): the one read every client draws, `survival_card_v1(p_capture_id)`,
 * decoded. Null while the `survival_flow` switch is off for the person: the page is then today's, exactly. Pure.
 */

export const SURVIVAL_PLACES = ["wild", "home", "farm", "zoo", "boarding", "gone"] as const;
export type SurvivalPlace = (typeof SURVIVAL_PLACES)[number];
export const SURVIVAL_STEPS = ["identified", "boarding", "aboard", "waiting_model", "cannot"] as const;
export type SurvivalStep = (typeof SURVIVAL_STEPS)[number];
export const SURVIVAL_REASONS = ["zoo", "home", "not_live", "cap", "trial_needed", "too_new"] as const;
export const SURVIVAL_LEVELS = ["safe", "at_risk", "in_danger"] as const;
export const SURVIVAL_HELPS = ["trial", "heart", "order", "move"] as const;
export const SURVIVAL_CAUSES = ["eaten", "hunger", "old_age", "fight", "wounds", "unknown", "other"] as const;
export const SURVIVAL_STATS = ["size", "speed", "dominance", "intelligence", "rarity"] as const;

export type SurvivalCard = {
    place: SurvivalPlace;
    /** Its Ark animal (null while boarding). */
    animalId: string | null;
    asleep: boolean;
    wakesAt: string | null;
    boarding: {step: SurvivalStep; typicalSeconds: number} | null;
    /** `perDay` 0: it earns nothing now, so no numbers are shown, only why. */
    earned: {today: number; total: number; perDay: number; reason: (typeof SURVIVAL_REASONS)[number] | null} | null;
    upkeep: {credits: number; periodDays: number; dueAt: string | null} | null;
    survival: {level: (typeof SURVIVAL_LEVELS)[number] | null; daysLived: number | null; daysLeft: number | null; hearts: number | null; heartsMax: number; /** One of `hearts` is a half now (`hearts_half`; absent: whole hearts). */ heartsHalf?: boolean} | null;
    danger: {name: string; near: boolean} | null;
    improve: Array<(typeof SURVIVAL_HELPS)[number]>;
    stats: Array<{key: (typeof SURVIVAL_STATS)[number]; value: number}>;
    level: number | null;
    plan: string | null;
    /** What "Release now" costs (0: free); null: it cannot go now, or the server does not say what it costs. */
    releaseCredits: number | null;
    releaseAt: string | null;
    /** Why a zoo animal cannot be released now (`soon`: it clears by itself), with or without a release date. */
    releaseBlocked: "soon" | "lives_with_people" | null;
    goWild: boolean;
    goHome: boolean;
    /** A living pet's "Home or Wild?" switch; null = no switch. `homeCredits` 0: home costs nothing today. */
    homeOrWild: {now: "home" | "wild"; homeCredits: number; blocked: boolean} | null;
    /** `autoAt`: when one saved heart is spent by itself (ISO), or null. */
    revive: {credits: number; freeHearts: number; autoAt: string | null} | null;
    /** `neededLevel`: set only when its level could have changed it. */
    death: {at: string | null; cause: (typeof SURVIVAL_CAUSES)[number]; by: string | null; daysLived: number | null; replayId: string | null; neededLevel: number | null} | null;
    /** The last thing that happened to a living animal; `saved`: by its level (the Trials) or by what it was told to do. */
    lastEvent: {kind: (typeof SURVIVAL_EVENTS)[number]; other: string; at: string | null; saved: "trials" | "trialsHelped" | "order" | "orderHelped" | null; replayId: string | null} | null;
};

export const SURVIVAL_EVENTS = ["escaped", "bitten", "caught", "missed", "bit", "won", "lost"] as const;
/** The standing acts an order can be; a save by any other is not said. */
const PLAN_ACTS = ["hide", "rest", "stay", "stay_apart", "seek_mate", "not_now_mate"] as const;

function decodeLastEvent(input: unknown): SurvivalCard["lastEvent"] {
    const row = obj(input);
    const kind = row ? one(SURVIVAL_EVENTS, row.kind) : null;
    const other = text(obj(row?.other)?.name, 80);
    if (!row || !kind || !other) return null;
    const plan = obj(row.plan_effect);
    // One suffix at most, and only on what went its way.
    const won = kind === "escaped" || kind === "caught" || kind === "won";
    const got = kind === "escaped";
    const saved = !won ? null : row.effect === "saved" ? (got ? "trials" : "trialsHelped")
        : plan?.effect === "saved" && one(PLAN_ACTS, plan.act) ? (got ? "order" : "orderHelped") : null;
    return {kind, other, at: text(row.at, 40), saved, replayId: text(row.replay_id, 80)};
}

type Raw = Record<string, unknown>;
const obj = (value: unknown): Raw | null => (value && typeof value === "object" && !Array.isArray(value) ? value as Raw : null);
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null);
const text = (value: unknown, max = 200) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);
const one = <T extends string>(list: readonly T[], value: unknown): T | null => (list.includes(value as T) ? value as T : null);

/** "plains-zebra" → "Plains Zebra": the killer's name when the server sends only its slug. */
export function survivalSlugName(slug: string): string {
    return slug.split("-").filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}

export function decodeSurvivalCard(input: unknown): SurvivalCard | null {
    const raw = obj(input);
    const place = raw ? one(SURVIVAL_PLACES, raw.place) : null;
    if (!raw || !place) return null;
    const boarding = obj(raw.boarding);
    const step = boarding ? one(SURVIVAL_STEPS, boarding.step) : null;
    const earned = obj(raw.earned);
    const upkeep = obj(raw.upkeep);
    const survival = obj(raw.survival);
    const danger = obj(raw.danger);
    const dangerName = danger ? text(danger.name, 80) : null;
    const stats = obj(raw.stats);
    const actions = obj(raw.actions) ?? {};
    const revive = obj(actions.revive);
    const death = obj(raw.death);
    const by = death ? text(death.by, 80) : null;
    return {
        place,
        animalId: text(raw.animal_id, 40),
        asleep: raw.asleep === true,
        wakesAt: text(raw.wakes_at, 40),
        boarding: step ? {step, typicalSeconds: num(boarding!.typical_seconds) ?? 120} : null,
        earned: earned ? {today: num(earned.today) ?? 0, total: num(earned.total) ?? 0, perDay: num(earned.per_day) ?? 0, reason: one(SURVIVAL_REASONS, earned.reason_none)} : null,
        upkeep: upkeep && num(upkeep.credits) ? {credits: num(upkeep.credits)!, periodDays: num(upkeep.period_days) ?? 30, dueAt: text(upkeep.due_at, 40)} : null,
        survival: survival ? {level: one(SURVIVAL_LEVELS, survival.level), daysLived: num(survival.days_lived), daysLeft: num(survival.days_left_about), hearts: num(survival.hearts), heartsMax: Math.min(num(survival.hearts_max) ?? 3, 10), ...(survival.hearts_half === true ? {heartsHalf: true} : {})} : null,
        danger: dangerName ? {name: dangerName, near: danger!.distance === "near"} : null,
        improve: (Array.isArray(raw.improve) ? raw.improve : []).flatMap((row) => one(SURVIVAL_HELPS, obj(row)?.key) ?? []).slice(0, 3),
        stats: stats ? SURVIVAL_STATS.flatMap((key) => {
            const value = num(stats[key]);
            return value === null ? [] : [{key, value}];
        }) : [],
        level: num(raw.level),
        plan: text(obj(raw.plan)?.text),
        releaseCredits: actions.release_now === true && Number.isInteger(actions.release_credits) ? num(actions.release_credits) : null,
        releaseAt: text(actions.release_at, 40),
        releaseBlocked: ((why) => (why === null ? null : why === "lives_with_people" ? why : "soon"))(text(actions.release_blocked, 40)),
        goWild: actions.go_wild === true,
        goHome: actions.go_home === true,
        homeOrWild: ((row) => row && (row.now === "home" || row.now === "wild")
            ? {now: row.now as "home" | "wild", homeCredits: typeof row.home_credits === "number" && row.home_credits > 0 ? row.home_credits : 0, blocked: row.blocked != null}
            : null)(obj(raw.home_or_wild)),
        revive: revive ? {credits: num(revive.credits) ?? 0, freeHearts: num(revive.free_hearts) ?? 0, autoAt: text(revive.auto_at, 40)} : null,
        death: death ? {
            at: text(death.at, 40),
            cause: one(SURVIVAL_CAUSES, death.cause) ?? "other",
            by: by ? survivalSlugName(by) : null,
            daysLived: num(death.days_lived),
            replayId: text(death.replay_id, 80),
            neededLevel: death.effect === "could_have_saved" ? num(death.needed_level) : null
        } : null,
        lastEvent: death || place === "gone" ? null : decodeLastEvent(raw.last_event)
    };
}

/** Still on its way aboard: the card shows the three boarding steps. */
export function survivalBoarding(card: SurvivalCard): boolean {
    return card.place === "boarding" || (card.boarding !== null && card.boarding.step !== "aboard" && card.place !== "gone");
}

/** The step bar's lit steps: Found (1), Boarding (2), On the Ark (3). */
export function survivalStepsDone(step: SurvivalStep): 1 | 2 | 3 {
    return step === "identified" ? 1 : step === "aboard" ? 3 : 2;
}

/** After this long boarding, the line stops promising minutes. */
export const SURVIVAL_SLOW_MS = 15 * 60_000;
/** How often a boarding card is read again, and for how long. */
export const SURVIVAL_POLL_MS = 10_000;

/** Days until a zoo animal goes wild, at least 1; null with no date. */
export function survivalDaysUntil(at: string | null, now: number): number | null {
    const then = at ? Date.parse(at) : NaN;
    return Number.isFinite(then) ? Math.max(Math.ceil((then - now) / 86_400_000), 1) : null;
}

/** Credits are kept to hundredths: "3.4", "0.2", "0". */
export function survivalCredits(value: number, locale: string): string {
    return new Intl.NumberFormat(locale, {maximumFractionDigits: 2}).format(value);
}
