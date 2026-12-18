/**
 * Order replays, lane R2: the replay page's harness answers (development only; nothing deploys them).
 *
 *   npx tsx --tsconfig scripts/tsconfig.scripts.json scripts/ark-order-replay-fixtures.mts [--world v3] [--out <file>]
 *
 * Makes real replay files with the live room's own code (`src/lib/ark-order-replay-fixtures.ts`: lane R1's recorder in
 * `Room` on the control tests' made-up island), then moves each onto the real wild island: every track shifted so the
 * subject starts in its zone's clearing (`ZONE_SITES` of that world), re-packed (a new SHA-256: these are harness files,
 * not production rows). Writes `{token: answer}` (the `/api/ark/order-replay` answer, `OrderReplayAnswer`) for
 * scripts/ark-order-replay-proof.mjs.
 */

import {createHash} from "node:crypto";
import {mkdirSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name: string, fallback: string) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
};
const world = arg("world", "v3");
const out = path.resolve(arg("out", path.join(root, ".ark-golden", "order-replay", "answers.json")));
(globalThis as {__ARK_WORLD__?: string}).__ARK_WORLD__ = world;

const {ZONE_SITES} = await import("@/ark-scene/world");
const {decodeReplay, encodeTrack, packReplay, toBase64} = await import("@/ark-control/order-recorder");
const {makeOrderReplays, RF, RF_SLUGS} = await import("@/lib/ark-order-replay-fixtures");
type Accepted = import("@/ark-control/validate").Accepted;
type ReplayPose = import("@/ark-control/order-recorder").ReplayPose;

const ZONES: Record<string, string> = {"bornean-orangutan": "rainforest"};
const NAMES: Record<string, string> = {"plains-zebra": "Plains Zebra", "red-fox": "Red Fox", "bornean-orangutan": "Bornean Orangutan", "african-lion": "African Lion", "red-deer": "Red Deer", "european-hare": "European Hare"};
const tokenOf = (name: string) => {
    const h = createHash("md5").update(`order-replay-fixture:${name}`).digest("hex");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const answers: Record<string, unknown> = {};
for (const f of await makeOrderReplays()) {
    const file = f.written.file!;
    const r = decodeReplay(file)!;
    const zone = ZONES[r.slug] ?? "grassland";
    const site = (ZONE_SITES as Record<string, {x: number; z: number}>)[zone];
    const dx = site.x + 3 - r.poses[0].x;
    const dz = site.z + 2 - r.poses[0].z;
    const moved = (poses: ReplayPose[]) => encodeTrack(poses.map((p) => ({at: r.t0 + p.t, p: {...p, x: p.x + dx, z: p.z + dz, seq: 0, t: 0, received: 0} as unknown as Accepted})), r.t0);
    const rebased = {...file, track: moved(r.poses), cast: file.cast.map((c, i) => ({...c, track: r.castPoses[i] ? moved(r.castPoses[i]!) : null}))};
    const packed = await packReplay(rebased);
    const ids = [r.animal, ...r.cast.map((c) => c.animal)];
    const token = tokenOf(f.name);
    answers[token] = {
        name: f.name,
        answer: {
            ok: true,
            order: {act: r.plan.act, outcome: r.end.ran_to_end ? (r.end.did >= r.end.planned ? "done" : "partial") : "interrupted", did: r.end.did, settle_reason: r.end.by},
            replay: {status: "ready", body: toBase64(packed.bytes), sha256: packed.sha256, bytes: packed.bytes.length, t0: new Date(r.t0).toISOString(), t1: new Date(r.t1).toISOString(), format: 1},
            world: {wild: world, started_at: "2026-11-10T00:00:00.000Z", voyage: {slug: "first", name: "The Ark"}},
            roster: ids.map((id) => ({id, species_profile_id: id, name: NAMES[RF_SLUGS[id]] ?? RF_SLUGS[id], model_slug: RF_SLUGS[id], zone: ZONES[RF_SLUGS[id]] ?? "grassland"})),
            labels: f.name === "zebra_alarm_cast" ? {[RF.ZEBRA2]: {rel: "friend"}} : {},
            mine: true,
            dir: "ltr"
        }
    };
}
mkdirSync(path.dirname(out), {recursive: true});
writeFileSync(out, JSON.stringify(answers, null, 1));
console.log(`${Object.keys(answers).length} answers → ${out}`);
for (const [token, a] of Object.entries(answers)) console.log(token, (a as {name: string}).name);
process.exit(0);
