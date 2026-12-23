/** The Ark's record of one event, from the public reads only (no owner, no name of a person): its rows, and the read cut to its cast. */
const TWO_MIN = 120_000;

export async function rpc(env, name, body) {
    const key = env.SUPABASE_ANON_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? env.SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY;
    const r = await fetch(`${(env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL).replace(/\/$/, "")}/rest/v1/rpc/${name}`, {method: "POST", headers: {apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json"}, body: JSON.stringify(body)});
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return r.json();
}

/** The public rows round a time (a minute before to a minute after). */
export async function rowsAround(env, at) {
    const t = Date.parse(at);
    const out = [];
    let since = new Date(t - 60_000).toISOString();
    for (let page = 0; page < 6; page++) {
        const a = await rpc(env, "voyage_events_since_v1", {p_since: since, p_limit: 200});
        out.push(...(a?.events ?? []));
        const last = a?.events?.at(-1)?.at;
        if (!a?.more || !a.next_since || a.next_since === since || Date.parse(last) > t + 60_000) break;
        since = a.next_since;
    }
    return out.filter((row) => Date.parse(row.at) <= t + 60_000);
}

const own = (row, key) => row?.[key] ?? row?.payload?.[key];

/**
 * What the film plays for an event: `kind` one of eaten, fight, escaped, starved, swatted, old, unknown, and the row the
 * scene's layer acts (the hunter's meal for an eaten row; a fight is the kind's own contest between the same two).
 */
export function filmPlay(rows, id) {
    const row = rows.find((r) => String(r.id) === String(id));
    if (!row) return null;
    const near = (r) => Math.abs(Date.parse(r.at) - Date.parse(row.at)) <= TWO_MIN;
    const contest = (winner, loser) => ({...row, id: Number(row.id), kind: "contest", animal: winner, other: loser, contest: {rivals: [loser.id], system: "contest"}});
    if (row.kind === "meal" && row.animal && row.other) return {kind: "eaten", row, victim: row.other.id, by: row.animal.id, rows: [row]};
    if (row.kind === "eaten" && row.animal) {
        const meal = rows.find((r) => r.kind === "meal" && r.other?.id === row.animal.id && near(r));
        if (own(row, "fight") && row.other) return {kind: "fight", row: contest(row.other, row.animal), victim: row.animal.id, by: row.other.id, rows: [contest(row.other, row.animal), row]};
        return meal?.animal ? {kind: "eaten", row: meal, victim: row.animal.id, by: meal.animal.id, rows: [meal]} : null;
    }
    if (row.kind === "injured" && row.animal && row.other) return {kind: "hurt", row: contest(row.other, row.animal), victim: row.animal.id, by: row.other.id, rows: [contest(row.other, row.animal), row]};
    // (A lost fight behind a card's last event: the engine's own winner.)
    if (row.kind === "scuffle" && own(row, "fight") && row.animal && row.other) {
        const lost = String(own(row, "fight").winner) === String(row.animal.id) ? row.other : row.animal;
        const won = lost === row.animal ? row.other : row.animal;
        return {kind: "hurt", row: contest(won, lost), victim: lost.id, by: won.id, rows: [contest(won, lost), row]};
    }
    // (Bitten, and away with it: the escape's own act.)
    if (row.kind === "wounded" && row.animal && row.other) return {kind: "escaped", row: {...row, kind: "escaped"}, victim: row.animal.id, by: row.other.id, rows: [{...row, kind: "escaped"}]};
    if (row.kind === "escaped" && row.animal && row.other) return {kind: "escaped", row, victim: row.animal.id, by: row.other.id, rows: [row]};
    // (Swatted: the replay knows a bite's two; the blow that ends it is then the row's own, `__replay.swatted`.)
    if (row.kind === "swatted" && row.animal && row.other) return {kind: "swatted", row: {...row, kind: "blood_meal"}, victim: row.animal.id, by: row.other.id, rows: [{...row, kind: "blood_meal"}], swats: [row]};
    if ((row.kind === "death_old" || row.kind === "starved") && row.animal && own(row, "closeCall") !== true) return {kind: row.kind === "starved" ? "starved" : own(row, "unknown") === true ? "unknown" : "old", row, victim: row.animal.id, by: null, rows: [row]};
    return null;
}

/** The saved read cut to the cast: nobody else aboard, no person's label left in it. */
export function castVoyage(voyage, play) {
    const snapshot = voyage.snapshot ?? voyage;
    const ids = new Set([play.victim, play.by].filter(Boolean));
    const animals = (snapshot.animals ?? []).filter((a) => ids.has(a.id)).map((a) => ({...a, mine: false, brought_by: {label: "", named: false}}));
    // (`as_of`: the read may be some minutes older than the row; the row itself came from the public log.)
    return {snapshot: {...snapshot, as_of: new Date().toISOString(), animals}};
}
