/**
 * ANIM-CLIPS: which strike / feed / sleep clips each rig really has once the page has loaded it (`prepareRigPoses`: the
 * posed lie, sit, big-cat feed_lie, ratite sit...). Reads a list of rig files, writes one JSON line per species.
 *
 *   npx tsx --tsconfig scripts/tsconfig.scripts.json scripts/ark-act-census.mts <resolved.json> <out.jsonl>
 */
import {appendFileSync, existsSync, readFileSync, rmSync} from "node:fs";
import {loadRig} from "./ark-pose-lib.mts";
import {clipBase} from "@/ark-scene/rig-player";

const [list, out] = process.argv.slice(2);
const rigs = (JSON.parse(readFileSync(list, "utf8")) as {rigs: Record<string, {file: string}>}).rigs;
const only = process.env.ONLY?.split(",") ?? null;
if (existsSync(out)) rmSync(out);
for (const [slug, r] of Object.entries(rigs)) {
    if (only && !only.includes(slug)) continue;
    try {
        const loaded = await loadRig(r.file, slug);
        const clips = Object.fromEntries(Object.entries(loaded.clips).map(([n, c]) => [n, clipBase(c)]));
        appendFileSync(out, JSON.stringify({slug, plan: loaded.entry.plan ?? null, pose: loaded.entry.pose ?? null, clips}) + "\n");
    } catch (error) {
        appendFileSync(out, JSON.stringify({slug, error: String(error instanceof Error ? error.message : error)}) + "\n");
    }
}
