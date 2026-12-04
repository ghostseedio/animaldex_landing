/**
 * SURFACES 12-04 (pc-feel resume8 item 0: "check that the gallop clips' stride still matches (no foot slide)"): the
 * fastest a steered animal can run with its feet still keeping the ground, per kind, from the rig clips the scene plays.
 * The scene plays a clip by the distance covered, at most 3.5 times its own pace and `gaitHzMax` cycles a second
 * (`index.ts` runCovers): its run or gallop, the faster. This writes each kind's run and gallop clip ([body lengths a
 * second, seconds a cycle]) to `src/ark-control/run-covers.json`, so the page and the server hold a steered run to it.
 *
 * Usage: npx tsx scripts/ark-run-covers.mts [rig base, default the dev server's http://localhost:3133/api/dev/ark-models/ark-rig]
 * Re-run after a rig republish (the scene reads the manifests at runtime; this table is a snapshot of them).
 */
import {writeFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {rigClip, type RigManifest} from "../src/ark-scene/rig-clips.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const base = (process.argv[2] ?? "http://localhost:3133/api/dev/ark-models/ark-rig").replace(/\/$/, "");
/** The scene's order: the newest set that lists a species is the one it plays. */
const SETS = ["v6", "v5", "v3", "v1"];

const json = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r.json() as Promise<{flight?: boolean; species?: Record<string, string>}>;
};
const meshLength = new Map<string, number>();
/** A rig file's own entry (`extras.ark_rig.rig`), from the GLB's JSON chunk. */
async function rigEntry(url: string): Promise<Record<string, unknown> | null> {
    const r = await fetch(url);
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    if (b.readUInt32LE(0) !== 0x46546c67) return null;
    const length = b.readUInt32LE(12);
    const doc = JSON.parse(b.subarray(20, 20 + length).toString("utf8"));
    // (ANIMATIONS 12-04: the mesh's length along z, model units: what the scene divides a clip's ground_speed by
    // (index.ts runCovers, model.bodyLength), for clips with no `bls` of their own: the gallops, the baked rigs.)
    let zMin = Infinity;
    let zMax = -Infinity;
    for (const a of (doc.accessors ?? []) as Array<{type?: string; min?: number[]; max?: number[]}>) {
        if (a.type === "VEC3" && a.min && a.max) {
            zMin = Math.min(zMin, a.min[2]);
            zMax = Math.max(zMax, a.max[2]);
        }
    }
    meshLength.set(url, zMax > zMin ? zMax - zMin : 1);
    const find = (o: unknown): Record<string, unknown> | null => {
        if (!o || typeof o !== "object") return null;
        if (Array.isArray(o)) {
            for (const v of o) {
                const f = find(v);
                if (f) return f;
            }
            return null;
        }
        const rec = o as Record<string, unknown>;
        if (rec.ark_rig && typeof rec.ark_rig === "object") return ((rec.ark_rig as {rig?: Record<string, unknown>}).rig ?? rec.ark_rig) as Record<string, unknown>;
        for (const v of Object.values(rec)) {
            const f = find(v);
            if (f) return f;
        }
        return null;
    };
    return find(doc);
}

const taken = new Set<string>();
const out: Record<string, {run?: [number, number]; gallop?: [number, number]; set: string}> = {};
for (const set of SETS) {
    let manifest;
    try {
        manifest = await json(`${base}/${set}/manifest.json`);
    } catch {
        continue;
    }
    const species = Object.entries(manifest.species ?? {}).filter(([slug]) => !taken.has(slug));
    for (const [slug] of species) taken.add(slug);
    let done = 0;
    const queue = species.slice();
    await Promise.all(Array.from({length: 8}, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
            const [slug, hash] = next;
            const url = `${base}/${set}/${slug}/${hash}.rig.glb`;
            const entry = await rigEntry(url).catch(() => null);
            done++;
            if (!entry) continue;
            const m = {flight: manifest.flight, species: {[slug]: entry}} as unknown as RigManifest;
            const row: (typeof out)[string] = {set};
            for (const name of ["run", "gallop"] as const) {
                const clip = rigClip(m, slug, name) as (ReturnType<typeof rigClip> & {bls?: number; ground_speed?: number}) | null;
                const bls = clip ? (typeof clip.bls === "number" ? clip.bls : (clip.ground_speed ?? 0) / (meshLength.get(url) ?? 1)) : 0;
                if (clip && bls > 0) row[name] = [Math.round(bls * 1000) / 1000, Math.round(clip.seconds * 10000) / 10000];
            }
            if (row.run || row.gallop) out[slug] = row;
        }
    }));
    console.log(`${set}: ${species.length} species read (${done})`);
}
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)).map(([slug, row]) => [slug, [row.run ?? null, row.gallop ?? null]]));
writeFileSync(join(root, "src/ark-control/run-covers.json"), JSON.stringify({about: "Generated by scripts/ark-run-covers.mts from the rig sets the scene plays (v6, then v5, v3, v1; rig-clips.ts rigClip's rules): per kind its run and gallop clips, [body lengths a second, seconds a cycle]. The scene plays a clip by distance at most 3.5 times its pace and gaitHzMax cycles a second (index.ts runCovers): a steered run is held to the faster (species.ts runCover).", species: sorted}, null, 0).replace(/\],"/g, '],\n"') + "\n");
console.log(`${Object.keys(sorted).length} kinds with a run or gallop clip`);
