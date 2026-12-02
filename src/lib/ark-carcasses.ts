/**
 * CARCASSES (lane STRUGGLE; AnimalDex `struggle_records`, migration 20270111140000, docs/ark/struggle-records.md): the
 * engine's lying dead, `voyage_carcasses_v1(p_voyage)`: `{arkDay, carcasses: [{id, species, kind, model_slug, island,
 * zone, slot, slot_rank, died, until, kg, left, k, stage}]}`. Each lies at its animal's home (the engine's place for it,
 * `homeFor`), at its decay stage on the engine's clock (Payne 1965: fresh, bloated from 0.12, flattened from 0.35, bones
 * from 0.8). Public and the same for everyone (animal ids, Ark days; never a user). Null: the read is missing or off.
 */
import type {CarcassStage} from "@/ark-scene/carcass";

export type ArkCarcass = {/** Where it lies (engine 3631bcff: the dead animal's home spot and its disc, a kill's `encounter.prey`), when the read says. */ at?: {x: number; z: number; r: number}; id: string; species: string; modelSlug: string; island: "wild" | "town"; zone: string; slot: number; slotRank: number; died: number; until: number; kg: number; left: number; k: number; stage: CarcassStage};
export type ArkCarcasses = {arkDay: number | null; carcasses: ArkCarcass[]};

const ID = /^[0-9a-f-]{8,64}$/i;
const SLUG = /^[a-z0-9-]{1,80}$/;
const STAGES: readonly CarcassStage[] = ["fresh", "bloated", "flattened", "bones"];
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

/** The read's answer, checked (a malformed entry is dropped, never the whole answer). */
export function decodeArkCarcasses(raw: unknown): ArkCarcasses | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
    if (!row || !Array.isArray(row.carcasses)) return null;
    const out: ArkCarcass[] = [];
    for (const item of row.carcasses) {
        const c = item && typeof item === "object" && !Array.isArray(item) ? (item as Record<string, unknown>) : null;
        if (!c) continue;
        const id = c.id;
        const species = c.species;
        const slug = c.model_slug;
        const died = num(c.died);
        const until = num(c.until);
        const k = num(c.k);
        const slot = num(c.slot);
        const rank = num(c.slot_rank);
        const stage = STAGES.includes(c.stage as CarcassStage) ? (c.stage as CarcassStage) : null;
        if (typeof id !== "string" || !ID.test(id) || typeof species !== "string" || !ID.test(species) || typeof slug !== "string" || !SLUG.test(slug) || typeof c.zone !== "string" || died === null || until === null || until <= died || k === null || k < 0 || k > 1 || slot === null || rank === null || !stage) continue;
        // (Its spot: `carcass {x, z, r}`, or `x`, `z`, `r` on the entry itself.)
        const spot = c.carcass && typeof c.carcass === "object" && !Array.isArray(c.carcass) ? (c.carcass as Record<string, unknown>) : c;
        const sx = num(spot.x);
        const sz = num(spot.z);
        const sr = num(spot.r);
        const at = sx !== null && sz !== null && Math.abs(sx) < 1e5 && Math.abs(sz) < 1e5 ? {x: sx, z: sz, r: sr !== null && sr >= 0 ? Math.min(sr, 200) : 0} : null;
        out.push({...(at ? {at} : {}), id, species, modelSlug: slug, island: c.island === "town" ? "town" : "wild", zone: c.zone, slot, slotRank: rank, died, until, kg: Math.max(num(c.kg) ?? 0, 0), left: Math.max(num(c.left) ?? 0, 0), k, stage});
    }
    return {arkDay: num(row.arkDay), carcasses: out};
}

/** `/api/ark/carcasses`: `{available, carcasses}`; null while the read is missing (or the switch off: an empty list). */
export async function fetchArkCarcasses(url = "/api/ark/carcasses"): Promise<ArkCarcasses | null> {
    try {
        const response = await fetch(url, {cache: "no-store"});
        if (!response.ok) return null;
        const body = (await response.json()) as {available?: unknown; carcasses?: unknown};
        return body && body.available === true ? decodeArkCarcasses(body.carcasses) : null;
    } catch {
        return null;
    }
}
