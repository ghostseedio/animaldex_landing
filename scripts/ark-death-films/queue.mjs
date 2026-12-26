/** What the death films' job films, in which order. Pure. */

/** The events a living animal's card can point at (`survival_last_event`). */
export const LAST_KINDS = ["escaped", "wounded", "scuffle", "meal"];

/** Whose last event it is, by the same rule: a quarrel only when it was a fight, a meal only for the one that caught it. */
export function lastEventOf(e) {
    if (e.kind === "meal") return e.encounter ? [e.animal_id] : [];
    if (e.kind === "scuffle" && !e.fight) return [];
    return [e.animal_id, e.other_animal_id].filter(Boolean);
}

/** The kind of the event that ended an animal, by its status (a recovering one: by what it recovers from); null: any. */
export function deathEventKind(status, recoverCause) {
    const cause = status === "recovering" ? recoverCause : status;
    return {died_old: "death_old", died_unknown: "death_old", died_wounds: "death_old", eaten: "eaten", starved: "starved", swatted: "swatted"}[cause] ?? null;
}

/** Each animal's newest event (`who`: the animals an event is about). */
export function newestEach(events, who) {
    const last = new Map();
    for (const e of events) for (const id of who(e)) if (!last.has(id) || Number(e.id) > Number(last.get(id).id)) last.set(id, e);
    return [...new Set(last.values())];
}

/** Ordered battles first, then asked for, then the newest (cards and Discover's battles); each once. */
export function inOrder(asked, cards, battles = []) {
    const newest = (a, b) => Date.parse(b.at) - Date.parse(a.at) || Number(b.id) - Number(a.id);
    const seen = new Set();
    return [...[...battles].sort(newest), ...[...asked].sort(newest), ...[...cards].sort(newest)]
        .filter((e) => !seen.has(String(e.id)) && seen.add(String(e.id)));
}

/** Discover's battle moments still without a film, as events to film: [{id, at, momentIds}], one per event. */
export function battleMomentEvents(moments) {
    const by = new Map();
    for (const m of moments) {
        const id = Number(m.facts?.event_id);
        if (!Number.isSafeInteger(id) || id < 1) continue;
        const e = by.get(id) ?? {id, at: m.happened_at, momentIds: []};
        e.momentIds.push(m.id);
        by.set(id, e);
    }
    return [...by.values()];
}
