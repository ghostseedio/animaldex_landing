/**
 * WOUNDED STRIKE, the scene's side (owner, 2026-12-02: "some animals like komodo dragon typically attack and wait for
 * animal to collapse"; the engine's `wounded_strike`, AnimalDex `_shared/ark-ecology/wounded-strike.ts`, lane ARK-FOOD,
 * default off). The engine writes a `wounded` event (animal: the prey, other: the hunter) whose payload carries
 * `style` ('strike_release' or 'bite_and_wait') and `strike` {pair, medianDays, trailM {mean, max} | null,
 * speedFactor, refs}, then later a `meal` with `when: 'wound'` where it fell (or `healed`). This draws the `wounded`
 * record:
 *
 *   strike   the hunter lunges and bites (a viper's strike; a Komodo's bite);
 *   release  it lets go at once: the prey bolts;
 *   trail    the prey goes on slowed (its kind's pace × `speedFactor`), a viper's mouse only as far as the record's
 *            trail (Estep et al. 1981: 1.86 m on average), a Komodo's buffalo walking off; the hunter waits, tongue out,
 *            then follows at a distance, never closing on it;
 *   then     handed back: the prey's limp is the seen layer's (`setWounded`), its collapse and the meal are the later
 *            `meal` record's (`when: 'wound'`: it lies where it fell as its biter comes, `index.ts` buildMealStage).
 *
 * Never a collapse before its record: the act ends with the prey on its feet. Pure in the record and the time: the
 * same for every viewer. No position is made up: the two start where the record's encounter puts them; a record with
 * none is not acted.
 */

import type {ActPose} from "@/ark-scene/acts";

export type WoundedStrike = {
    key: string;
    prey: string;
    predator: string;
    /** The record's step (epoch s, held as the meals' are). */
    t0: number;
    style: "strike_release" | "bite_and_wait";
    pair: "viper_mammal" | "komodo_large" | string;
    /** The record's trail (m), a viper's mouse's; null: walked off (a Komodo's buffalo). */
    trailM: {mean: number; max: number} | null;
    /** Its speed as a share of its kind's while wounded (the record's `speedFactor`). */
    speedFactor: number;
    encounter?: {predator: {x: number; z: number}; prey: {x: number; z: number}} | null;
};

const ID = /^[0-9a-f-]{8,64}$/i;
const finite = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The `wounded` rows of an events read (raw), checked: a row with no strike (E5's plain bite) is drawn as before (none). */
export function woundedStrikesFrom(raw: unknown, from: number, startOf: (atSeconds: number, step: number | null) => number): WoundedStrike[] {
    type Row = {id?: unknown; kind?: unknown; at?: unknown; animal?: {id?: unknown} | null; other?: {id?: unknown} | null; payload?: Record<string, unknown> | null; encounter?: unknown; style?: unknown; strike?: unknown};
    const rows: Row[] = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as {events?: unknown}).events) ? (raw as {events: Row[]}).events : [];
    const out: WoundedStrike[] = [];
    for (const row of rows) {
        if (!row || typeof row !== "object" || row.kind !== "wounded") continue;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const prey = row.animal?.id;
        const predator = row.other?.id;
        if (typeof prey !== "string" || typeof predator !== "string" || !ID.test(prey) || !ID.test(predator) || !Number.isFinite(at) || at < from) continue;
        const payload = row.payload && typeof row.payload === "object" ? row.payload : {};
        const strike = (row.strike ?? payload.strike) as Record<string, unknown> | null | undefined;
        const style = row.style ?? payload.style;
        if (!strike || typeof strike !== "object" || (style !== "strike_release" && style !== "bite_and_wait")) continue;
        const trail = strike.trailM as Record<string, unknown> | null | undefined;
        const mean = finite(trail?.mean);
        const max = finite(trail?.max);
        const speed = finite(strike.speedFactor);
        const enc = (row.encounter ?? payload.encounter) as {t?: unknown; predator?: {x?: unknown; z?: unknown}; prey?: {x?: unknown; z?: unknown}} | null | undefined;
        const px = finite(enc?.predator?.x);
        const pz = finite(enc?.predator?.z);
        const qx = finite(enc?.prey?.x);
        const qz = finite(enc?.prey?.z);
        out.push({
            key: `wounded:${String(row.id ?? `${prey}@${row.at}`)}`,
            prey,
            predator,
            t0: startOf(at / 1000, finite(enc?.t)),
            style,
            pair: typeof strike.pair === "string" ? strike.pair : "",
            trailM: mean !== null && max !== null && mean >= 0 && max >= mean ? {mean, max} : null,
            speedFactor: speed !== null && speed > 0 && speed <= 1 ? speed : 0.5,
            ...(px !== null && pz !== null && qx !== null && qz !== null ? {encounter: {predator: {x: px, z: pz}, prey: {x: qx, z: qz}}} : {})
        });
    }
    return out;
}

export type StrikeBody = {x: number; z: number; base: number; yaw: number; length: number; height: number};

export type StrikeRun = {
    /** s after t0: the bite, the release, the end of the prey's run (it stands, unsteady), the act's end. */
    bite: number;
    release: number;
    stops: number;
    seconds: number;
    /** Where the prey stops (the record's trail, or walked off), and the hunter's distance behind it. */
    stop: {x: number; z: number};
    behind: number;
};

export type StrikePose = {x: number; z: number; yaw: number; state: string; speed: number; pitch: number; lying?: number; roll?: number};

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
const ease = (t: number) => {
    const c = clamp(t, 0, 1);
    return c * c * (3 - 2 * c);
};
const heading = (dx: number, dz: number) => Math.atan2(dx, dz);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** How long the act holds the two after the trail (s): the viper's searching, the Komodo's first following. */
export const STRIKE_FOLLOW_SECONDS = {strike_release: 14, bite_and_wait: 30};

/**
 * The run (pure): `pace` is the prey's own flee pace (m/s). The prey runs `trailM.mean` (a
 * viper's mouse: the record's) or walks 25 m (a Komodo's buffalo), slowed by `speedFactor`.
 */
export function strikeRun(w: WoundedStrike, hunter: StrikeBody, prey: StrikeBody, pace: number): StrikeRun {
    const bite = 1.0;
    const release = w.style === "strike_release" ? bite + 0.25 : bite + 1.4;
    const away = heading(prey.x - hunter.x + 1e-9, prey.z - hunter.z);
    const d = w.trailM ? clamp(w.trailM.mean, 0.2, w.trailM.max || w.trailM.mean) : 25;
    const stop = {x: prey.x + Math.sin(away) * d, z: prey.z + Math.cos(away) * d};
    const speed = Math.max(pace * w.speedFactor, 0.15);
    const stops = release + d / speed;
    const behind = w.style === "strike_release" ? Math.max(prey.length * 3, 0.5) : Math.max(hunter.length * 3, 8);
    return {bite, release, stops, seconds: stops + STRIKE_FOLLOW_SECONDS[w.style], stop, behind};
}

/** The prey at `t` (s after t0): flinch at the bite, the slowed run, then on its feet, unsteady (never down: that is the record's). */
export function strikePreyAt(w: WoundedStrike, r: StrikeRun, hunter: StrikeBody, prey: StrikeBody, t: number): StrikePose {
    const away = heading(prey.x - hunter.x + 1e-9, prey.z - hunter.z);
    if (t < r.release) {
        const flinch = t > r.bite ? Math.sin(((t - r.bite) / Math.max(r.release - r.bite, 0.1)) * Math.PI) * 0.15 : 0;
        return {x: prey.x, z: prey.z, yaw: prey.yaw + flinch, state: t > r.bite ? "freeze" : "scan", speed: 0, pitch: 0};
    }
    const k = (t - r.release) / Math.max(r.stops - r.release, 0.1);
    if (k < 1) {
        const e = ease(k);
        const speed = Math.hypot(r.stop.x - prey.x, r.stop.z - prey.z) / Math.max(r.stops - r.release, 0.1);
        return {x: prey.x + (r.stop.x - prey.x) * e, z: prey.z + (r.stop.z - prey.z) * e, yaw: away, state: w.style === "strike_release" ? "run" : "walk", speed, pitch: 0};
    }
    // Standing, swaying a little (the venom, the wound): its head lowering now and then.
    const u = t - r.stops;
    return {x: r.stop.x, z: r.stop.z, yaw: away + 0.12 * Math.sin(u * 0.9), state: "scan", speed: 0, pitch: 0.08 + 0.06 * Math.max(Math.sin(u * 0.7), 0), roll: 0.06 * Math.sin(u * 1.3)};
}

/** The hunter at `t`: the lunge and bite, the release, then waiting (tongue out) and following at a distance. */
export function strikeHunterAt(w: WoundedStrike, r: StrikeRun, hunter: StrikeBody, prey: StrikeBody, t: number, walk: number): StrikePose {
    const toPrey = heading(prey.x - hunter.x + 1e-9, prey.z - hunter.z);
    if (t < r.release) {
        // The lunge: forward to the bite (its head to the prey) and back.
        const reach = Math.max(Math.hypot(prey.x - hunter.x, prey.z - hunter.z) - (hunter.length + prey.length) * 0.35, 0);
        const lunge = t < r.bite ? ease((t - (r.bite - 0.35)) / 0.35) : 1 - ease((t - r.bite) / Math.max(r.release - r.bite, 0.1)) * (w.style === "strike_release" ? 1 : 0.4);
        return {x: hunter.x + Math.sin(toPrey) * reach * lunge, z: hunter.z + Math.cos(toPrey) * reach * lunge, yaw: wrap(hunter.yaw + wrap(toPrey - hunter.yaw) * ease(t / 0.6)), state: t > r.bite - 0.35 && t < r.release ? "strike" : "stalk", speed: 0, pitch: 0.05};
    }
    // Waiting where it struck (a viper: several seconds of searching, its tongue out), then on the trail at a distance.
    const wait = w.style === "strike_release" ? 4 : 2;
    const back = r.release + wait;
    if (t < back) return {x: hunter.x, z: hunter.z, yaw: toPrey, state: "scan", speed: 0, pitch: 0};
    const prey2 = strikePreyAt(w, r, hunter, prey, t);
    const dx = prey2.x - hunter.x;
    const dz = prey2.z - hunter.z;
    const d = Math.hypot(dx, dz);
    const gone = Math.min(Math.max(d - r.behind, 0), Math.max(walk, 0.1) * (t - back));
    const k = d > 1e-6 ? gone / d : 0;
    return {x: hunter.x + dx * k, z: hunter.z + dz * k, yaw: heading(dx + 1e-9, dz), state: gone < Math.max(d - r.behind, 0) - 0.01 ? "walk" : "scan", speed: gone < Math.max(d - r.behind, 0) - 0.01 ? walk : 0, pitch: 0};
}

export type StrikeHost<E> = {
    find: (id: string) => E | null;
    /** Where its day has it at `epoch` (the record has no place for the strike: the read sends none). */
    at: (entry: E, epoch: number) => StrikeBody | null;
    ground: (x: number, z: number) => number;
    /** Its own flee pace and its walk (m/s). */
    pace: (entry: E) => number;
    walk: (entry: E) => number;
    setAct: (entry: E, pose: ActPose | null) => void;
    busy: (entry: E) => boolean;
};

type LiveStrike<E> = {w: WoundedStrike; run: StrikeRun | null; hunter: StrikeBody | null; prey: StrikeBody | null; walk: number; acting: Set<E>; over: boolean};

/**
 * The strikes acted in the live world: each `wounded` record from its step for its run's seconds, then let go (the
 * limp after it is the seen layer's `setWounded`; the collapse and the meal, the later records').
 */
export class LiveStrikes<E> {
    private strikes: LiveStrike<E>[] = [];
    constructor(private host: StrikeHost<E>) {}
    get size(): number {
        return this.strikes.length;
    }
    add(list: WoundedStrike[]): void {
        for (const w of list) if (!this.strikes.some((s) => s.w.key === w.key)) this.strikes.push({w, run: null, hunter: null, prey: null, walk: 0, acting: new Set(), over: false});
    }
    pins(): string[] {
        return this.strikes.filter((s) => s.acting.size).flatMap((s) => [s.w.predator, s.w.prey]);
    }
    debug(): Array<{key: string; t0: number; style: string; run: StrikeRun | null}> {
        return this.strikes.map((s) => ({key: s.w.key, t0: s.w.t0, style: s.w.style, run: s.run}));
    }
    step(epoch: number): void {
        const h = this.host;
        for (const s of this.strikes) {
            const t = epoch - s.w.t0;
            if (t < 0 || s.over) continue;
            const hunter = h.find(s.w.predator);
            const prey = h.find(s.w.prey);
            if (!s.run) {
                if (!hunter || !prey) {
                    s.over = true;
                    continue;
                }
                const a = h.at(hunter, s.w.t0);
                const b = h.at(prey, s.w.t0);
                if (!a || !b) {
                    s.over = true;
                    continue;
                }
                // (Where the two met is the record's (`encounter`): with none, nothing is acted (no place made up), the
                // limp after it the seen layer's as before. The read change: the lane report.)
                const e = s.w.encounter;
                if (!e) {
                    s.over = true;
                    continue;
                }
                s.hunter = {...a, x: e.predator.x, z: e.predator.z, base: h.ground(e.predator.x, e.predator.z)};
                s.prey = {...b, x: e.prey.x, z: e.prey.z, base: h.ground(e.prey.x, e.prey.z)};
                s.walk = h.walk(hunter);
                s.run = strikeRun(s.w, s.hunter, s.prey, h.pace(prey));
            }
            const run = s.run;
            const acting = new Set<E>();
            if (t <= run.seconds) {
                const put = (entry: E | null, p: StrikePose, role: "hunter" | "quarry", other: string) => {
                    if (!entry || h.busy(entry)) return;
                    h.setAct(entry, {x: p.x, z: p.z, base: h.ground(p.x, p.z), yaw: p.yaw, pitch: p.pitch, roll: p.roll ?? 0, scale: 1, dim: 0, hidden: false, state: p.state, speed: p.speed, role, with: other});
                    acting.add(entry);
                };
                put(hunter, strikeHunterAt(s.w, run, s.hunter!, s.prey!, t, s.walk), "hunter", s.w.prey);
                put(prey, strikePreyAt(s.w, run, s.hunter!, s.prey!, t), "quarry", s.w.predator);
            } else s.over = true;
            s.acting.forEach((e) => {
                if (!acting.has(e)) h.setAct(e, null);
            });
            s.acting = acting;
        }
        this.strikes = this.strikes.filter((s) => !s.over || s.acting.size);
    }
    clear(): void {
        for (const s of this.strikes) s.acting.forEach((e) => this.host.setAct(e, null));
        this.strikes = [];
    }
}
