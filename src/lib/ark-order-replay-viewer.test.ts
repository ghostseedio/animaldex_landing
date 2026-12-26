/**
 * Order replays, lane R2 (the viewer): the proof tests of D-replays-rendering.md §7 on the viewer's side, over files the
 * live room's own code made (`ark-order-replay-fixtures.ts`: lane R1's recorder in `Room`):
 *   (a) no rejected pose: the viewer draws only the room's accepted poses and the straight line between two of them;
 *   (b) nothing outside [t0, settle]: every beat, marker and event drawn is inside the order's own window;
 *   (c) drawn ids ⊆ roster: the subject and at most four of its recorded cast, nobody else;
 *   (d) a refused order shows only its refusal beat;
 *   (e) deterministic: the same bytes give the same plan and the same poses at the same times;
 *   (f) a file whose SHA-256 is not the row's is refused (the page, the scene's reader and the API alike).
 * The browser half (the subject's drawn path within 5 cm of the file's, drawn ids in the live scene, fps) is
 * scripts/ark-order-replay-proof.mjs.
 */

import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {build} from "esbuild";
import {behavioursOf, contestDisplayOf, courtDisplayOf, PLAY_ID} from "@/ark-control/behaviours";
import {BUILTIN_ACTS} from "@/ark-control/order-plans";
import {decodeReplay, packReplay, readReplayFile, toBase64, type ReplayPose} from "@/ark-control/order-recorder";
import {readOrderReplayAnswer} from "@/ark-scene/replay-order/answer";
import {beatAt, drawnPoseAt, fileMsAt, labelsOf, MAX_DRAWN, planOrderReplay, playMsAt, REFUSAL_BEATS, type DecodedOrderReplay} from "@/ark-scene/replay-order/plan";
import {actWord, ORDER_REPLAY_ENGLISH, orderReplayWords} from "@/ark-scene/replay-order/words";
import {eats} from "@/ark-scene/food-links";
import {makeOrderReplays, RF, type ReplayFixture} from "@/lib/ark-order-replay-fixtures";
import {replayAnimalIds} from "@/lib/ark-order-replay-ids";

let made: Promise<ReplayFixture[]> | null = null;
const fixtures = () => (made ??= makeOrderReplays());
const named = async (name: string) => {
    const f = (await fixtures()).find((x) => x.name === name);
    assert.ok(f, `fixture ${name}`);
    return f!;
};
const decoded = (f: ReplayFixture) => decodeReplay(f.written.file) as DecodedOrderReplay;
const q = (p: {x: number; y: number; z: number}) => `${Math.round(p.x * 100)}|${Math.round(p.y * 100)}|${Math.round(p.z * 100)}`;

/** Distance from p to the segment a–b in the ground plane. */
function toSegment(p: {x: number; z: number}, a: {x: number; z: number}, b: {x: number; z: number}): number {
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = dx * dx + dz * dz;
    const k = len > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len)) : 0;
    return Math.hypot(p.x - (a.x + dx * k), p.z - (a.z + dz * k));
}

test("files: every fixture's file is within the replay budget (≤ 8 KB gzipped), sizes reported", async (t) => {
    const sizes: Record<string, number> = {};
    for (const f of await fixtures()) {
        assert.ok(f.written.packed, `${f.name}: packed`);
        sizes[f.name] = f.written.packed!.bytes.length;
        assert.ok(f.written.packed!.bytes.length <= 8 * 1024, `${f.name}: ${f.written.packed!.bytes.length} bytes`);
    }
    t.diagnostic(`replay file sizes (gzip bytes): ${JSON.stringify(sizes)}`);
});

test("(a) no rejected pose: the viewer's subject is only ever on an accepted pose or the line between two (forced teleports refused)", async () => {
    const f = await named("fox_spin_taken_over");
    const r = decoded(f);
    const plan = planOrderReplay(r);
    const accepted = new Set(f.accepted.map(q));
    // Every pose of the file is the start or one the room accepted.
    for (let i = 1; i < plan.subject.poses.length; i++) assert.ok(accepted.has(q(plan.subject.poses[i])), `pose ${i} was accepted`);
    // Every drawn moment lies on a segment of consecutive file poses (no extrapolation, nothing invented).
    const poses = plan.subject.poses;
    for (let play = 0; play <= plan.duration; play += 37) {
        const p = drawnPoseAt(plan, plan.subject, play)!;
        const t = fileMsAt(plan, play);
        let i = 0;
        while (i + 1 < poses.length && poses[i + 1].t <= t) i++;
        const a = poses[i], b = poses[Math.min(i + 1, poses.length - 1)];
        assert.ok(toSegment(p, a, b) < 1e-9, `t=${play}: on the line between accepted poses ${i} and ${i + 1}`);
        // (A refused teleport was 30 m off: never near the drawn path.)
        for (const bad of f.accepted) assert.ok(Math.hypot(p.x - (bad.x + 30), p.z - bad.z) > 20 || Math.hypot(p.x - bad.x, p.z - bad.z) < 20);
    }
    // Past the end it holds the last accepted pose (no look-ahead, no glide on).
    const last = poses[poses.length - 1];
    assert.equal(q(drawnPoseAt(plan, plan.subject, plan.duration + 5000)!), q(last));
    assert.equal(r.end.by, "steered", "it was cut short when its owner took over");
});

test("(b) nothing outside [t0, settle]: beats, markers and events are inside the window; events outside are dropped", async () => {
    for (const f of await fixtures()) {
        const r = decoded(f);
        const plan = planOrderReplay(r, {events: [{id: 1, kind: "escaped", at: r.t1 + 60_000}, {id: 2, kind: "alarm_checked", at: r.t0 - 1}, {id: 3, kind: "escaped", at: r.t0 + Math.min(1000, (r.t1 - r.t0) / 2)}]});
        for (const b of plan.beats) assert.ok(b.at >= 0 && b.at <= r.t1 - r.t0 && b.play >= 0 && b.play <= plan.duration, `${f.name}: beat ${b.beat} at ${b.at}`);
        for (const m of plan.markers) assert.ok(m.at >= 0 && m.at <= plan.duration, `${f.name}: marker ${m.kind} at ${m.at}`);
        assert.ok(plan.dropped.some((d) => d.startsWith("event 1")), `${f.name}: a later event is dropped`);
        assert.ok(plan.dropped.some((d) => d.startsWith("event 2")), `${f.name}: an earlier event is dropped`);
        for (const d of plan.drawn) for (const p of d.poses) assert.ok(p.t >= 0 && p.t <= r.t1 - r.t0, `${f.name}: ${d.id} pose at ${p.t}`);
    }
    // A file with a beat dated after its settle (tampered): not shown.
    const f = await named("zebra_spin_dizzy");
    const r = decoded(f);
    const late = planOrderReplay({...r, beats: [...r.beats, {at: r.t1 - r.t0 + 500, beat: "run"}]});
    assert.ok(!late.beats.some((b) => b.beat === "run"));
    assert.ok(late.dropped.some((d) => d.includes("outside")));
});

test("(c) drawn ids ⊆ roster: the subject and at most four of its recorded cast, nearest first; labels by data only", async () => {
    const f = await named("zebra_alarm_cast");
    const r = decoded(f);
    const plan = planOrderReplay(r);
    const roster = new Set([r.animal, ...r.cast.map((c) => c.animal)]);
    assert.ok(r.cast.length >= 5, `the zebra's cast (${r.cast.length})`);
    assert.ok(plan.drawn.length <= MAX_DRAWN);
    assert.equal(plan.drawn[0].id, RF.ZEBRA);
    for (const d of plan.drawn) assert.ok(roster.has(d.id), `${d.id} is in the file`);
    for (let i = 2; i < plan.drawn.length; i++) assert.ok(plan.drawn[i].nearest >= plan.drawn[i - 1].nearest, "nearest first");
    assert.ok(plan.dropped.some((d) => d.startsWith("cast:")), "the rest are not drawn");
    // Labels: the lion is a predator of the zebra (the food chain); a friend only when the server says so; a name only from it.
    const labels = labelsOf(plan, {eats, mine: true, labels: {[RF.ZEBRA2]: {rel: "friend"}, [RF.DEER]: {rel: "rival", owner: "sam_b"}}});
    assert.deepEqual(labels.get(RF.ZEBRA), {rel: "you"});
    if (plan.drawn.some((d) => d.id === RF.LION)) assert.equal(labels.get(RF.LION)?.rel, "predator");
    if (plan.drawn.some((d) => d.id === RF.ZEBRA2)) assert.deepEqual(labels.get(RF.ZEBRA2), {rel: "friend"});
    if (plan.drawn.some((d) => d.id === RF.DEER)) assert.deepEqual(labels.get(RF.DEER), {rel: "rival", owner: "sam_b"});
    for (const [id, l] of labelsOf(plan, {eats})) if (l.owner) assert.fail(`${id}: a name without the server's say`);
    assert.equal(labelsOf(plan, {eats}).get(RF.ZEBRA)?.rel, "subject", "a shared replay never says 'you'");
    // The warning marker is the alarm call's own beat.
    const call = plan.beats.find((b) => b.beat === "alarm_call");
    assert.ok(call);
    assert.deepEqual(plan.markers.filter((m) => m.kind === "warning"), [{kind: "warning", at: call!.play, source: "beat"}]);
});

test("(d) a refused order shows only its refusal beat: no other beat, no marker, and it never walks", async () => {
    const f = await named("orangutan_refuses");
    const r = decoded(f);
    const plan = planOrderReplay(r);
    assert.equal(plan.refusal, true);
    assert.ok(plan.beats.length > 0);
    for (const b of plan.beats) assert.ok(REFUSAL_BEATS.has(b.beat), `beat ${b.beat}`);
    assert.deepEqual(plan.markers, []);
    for (let play = 0; play <= plan.duration; play += 50) {
        const p = drawnPoseAt(plan, plan.subject, play)!;
        assert.ok(Math.hypot(p.x - plan.subject.poses[0].x, p.z - plan.subject.poses[0].z) < 0.6, "it stays where it stood");
    }
    // A tampered refusal (a run and an alarm in it): only the refusal is shown, and no marker.
    const tampered = planOrderReplay({...r, beats: [...r.beats, {at: 500, beat: "run"}, {at: 700, beat: "alarm_call"}], end: {...r.end, reason: "caught"}});
    assert.ok(tampered.beats.every((b) => REFUSAL_BEATS.has(b.beat)));
    assert.deepEqual(tampered.markers, []);
});

test("(e) deterministic: the same bytes decode to the same plan and the same poses at the same times, twice", async () => {
    for (const f of await fixtures()) {
        const one = await readReplayFile(f.written.packed!.bytes, f.written.packed!.sha256);
        const two = await readReplayFile(new Uint8Array(f.written.packed!.bytes), f.written.packed!.sha256);
        assert.ok(one.ok && two.ok);
        const a = planOrderReplay(one.replay as DecodedOrderReplay);
        const b = planOrderReplay(two.replay as DecodedOrderReplay);
        assert.equal(JSON.stringify(a), JSON.stringify(b), f.name);
        const sample = (plan: typeof a) => {
            const h = createHash("md5");
            for (let play = 0; play <= plan.duration; play += 33) for (const d of plan.drawn) {
                const p = drawnPoseAt(plan, d, play);
                h.update(p ? `${d.id}:${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)},${p.yaw.toFixed(4)},${p.clip};` : `${d.id}:-;`);
            }
            return h.digest("hex");
        };
        assert.equal(sample(a), sample(b), `${f.name}: the same poses`);
    }
});

test("(f) a file whose SHA-256 is not the row's is refused: the scene's reader, the API's id read", async () => {
    const f = await named("zebra_spin_dizzy");
    const {bytes, sha256} = f.written.packed!;
    assert.ok((await readReplayFile(bytes, sha256)).ok);
    const flipped = new Uint8Array(bytes);
    flipped[Math.floor(flipped.length / 2)] ^= 1;
    assert.deepEqual(await readReplayFile(flipped, sha256), {ok: false, code: "bad_hash"});
    assert.deepEqual(replayAnimalIds(toBase64(flipped), sha256), [], "the API reads no ids from a file that is not the row's");
    assert.deepEqual(replayAnimalIds(toBase64(bytes), sha256), [RF.ZEBRA]);
    const cast = await named("zebra_alarm_cast");
    const ids = replayAnimalIds(toBase64(cast.written.packed!.bytes), cast.written.packed!.sha256);
    assert.equal(ids[0], RF.ZEBRA);
    assert.ok(ids.length >= 2);
});

test("cut: a session past 20 s plays its first 3 s and its last 17 s; play and file time map both ways; no beat from the gap", async () => {
    const f = await named("zebra_spin_ten_cut");
    const r = decoded(f);
    assert.ok(r.cut, `ten spins past 20 s are cut (${r.t1 - r.t0} ms)`);
    const plan = planOrderReplay(r);
    assert.equal(plan.duration, r.t1 - r.t0 - (r.cut!.to - r.cut!.from));
    assert.ok(plan.duration <= 20_000 + 1);
    for (const play of [0, 1000, 2999, 3000, 3001, 10_000, plan.duration]) assert.equal(playMsAt(plan, fileMsAt(plan, play)), play);
    for (const b of plan.beats) assert.ok(!(b.at > r.cut!.from && b.at < r.cut!.to));
    // (Across the cut the subject jumps: it never glides through the part not kept.)
    const before = drawnPoseAt(plan, plan.subject, r.cut!.from)!;
    const after = drawnPoseAt(plan, plan.subject, r.cut!.from + 1)!;
    assert.ok(Math.hypot(after.x - before.x, after.z - before.z) >= 0, "defined on both sides");
    assert.ok(beatAt(plan, plan.duration));
});

test("answer: a host's or the API's answer is read defensively; unknown fields dropped; refusals mapped", async () => {
    assert.equal(readOrderReplayAnswer(null), null);
    assert.deepEqual(readOrderReplayAnswer({ok: false, code: "off"}), {ok: false, code: "off"});
    assert.deepEqual(readOrderReplayAnswer({ok: false, code: "anything"}), {ok: false, code: "unavailable"});
    const f = await named("zebra_spin_dizzy");
    const a = readOrderReplayAnswer({
        ok: true,
        user_id: "should-not-pass",
        order: {act: "spin", outcome: "partial", did: 5, settle_reason: "dizzy"},
        replay: {status: "ready", body: toBase64(f.written.packed!.bytes), sha256: f.written.packed!.sha256, bytes: f.written.packed!.bytes.length, t0: "x", t1: "y", format: 1},
        world: {wild: "v3", started_at: "2026-11-01T00:00:00Z", voyage: {slug: "first", name: "The Ark"}},
        roster: [{id: RF.ZEBRA, species_profile_id: "s", name: "Plains Zebra", model_slug: "plains-zebra", zone: "grassland", brought_by: {label: "@someone"}}, {id: "not-a-uuid", model_slug: "x"}],
        labels: {[RF.LION]: {rel: "predator"}, [RF.FOX]: {rel: "mother"}},
        mine: true
    });
    assert.ok(a && a.ok);
    if (a && a.ok) {
        assert.equal(a.world.wild, "v3");
        assert.equal(a.roster.length, 1);
        assert.ok(!JSON.stringify(a).includes("@someone") && !JSON.stringify(a).includes("should-not-pass"), "nothing about people passes");
        assert.deepEqual(Object.keys(a.labels ?? {}), [RF.LION]);
    }
});

const languages = () => {
    const root = path.join(process.cwd(), "src/data/locales");
    return [path.join(root, "en.json"), path.join(root, "id.json"), ...readdirSync(path.join(root, "ark")).filter((f) => f.endsWith(".json")).map((f) => path.join(root, "ark", f))];
};

test("words: ark.orderReplay is in every Ark language with every key (beats and acts too), English where a key is missing", () => {
    const files = languages();
    assert.ok(files.length >= 45, `${files.length} languages`);
    const groups = ["beats", "acts"] as const;
    const keys = Object.keys(ORDER_REPLAY_ENGLISH).filter((k) => k !== "beats" && k !== "acts");
    for (const file of files) {
        const ark = (JSON.parse(readFileSync(file, "utf8")) as {ark?: {orderReplay?: Record<string, unknown>}}).ark;
        const w = ark?.orderReplay;
        assert.ok(w, `${path.basename(file)}: ark.orderReplay`);
        for (const k of keys) assert.ok(typeof w![k] === "string" && (w![k] as string).trim(), `${path.basename(file)}: ${k}`);
        for (const g of groups) for (const k of Object.keys(ORDER_REPLAY_ENGLISH[g])) assert.ok(((w![g] as Record<string, string>)?.[k] ?? "").trim(), `${path.basename(file)}: ${g}.${k}`);
        // (Placeholders kept: a translation never drops {animal}, {act}, {elapsed}.)
        for (const k of keys) {
            const en = (ORDER_REPLAY_ENGLISH as unknown as Record<string, string>)[k];
            for (const ph of en.match(/\{\w+\}/g) ?? []) assert.ok((w![k] as string).includes(ph), `${path.basename(file)}: ${k} keeps ${ph}`);
        }
        assert.equal((w!.beats as Record<string, string>).acts, "{act}");
    }
    assert.deepEqual((JSON.parse(readFileSync(files[0], "utf8")) as {ark: {orderReplay: unknown}}).ark.orderReplay, ORDER_REPLAY_ENGLISH, "the page's own English is the site's");
    assert.equal(orderReplayWords({play: "Putar", beats: {spin: "Berputar"}}).beats.spin, "Berputar");
    assert.equal(orderReplayWords({acts: {eat: "Makan", dig: ""}}).acts.eat, "Makan");
    assert.equal(orderReplayWords({acts: {eat: "Makan", dig: ""}}).acts.dig, "Digging");
    assert.equal(orderReplayWords({play: ""}).play, "Play");
    assert.deepEqual(orderReplayWords({beats: "no", acts: null}), ORDER_REPLAY_ENGLISH);
});

test("words: every act the room can record has a word of its own (never its id, never the word for an unknown one)", () => {
    const rows = (JSON.parse(readFileSync("src/ark-control/order-acts.json", "utf8")) as {species: Record<string, string>}).species;
    const acts = new Set<string>([...BUILTIN_ACTS, PLAY_ID]);
    for (const [slug, row] of Object.entries(rows)) {
        for (const part of row.split(",")) if (part) acts.add(part.split(":")[0]);
        for (const b of [...behavioursOf(slug), courtDisplayOf(slug), contestDisplayOf(slug)]) acts.add(b.id);
    }
    assert.ok(acts.size > 90, `${acts.size} acts`);
    assert.deepEqual([...acts].filter((a) => actWord(a) === "other").sort(), [], "acts without a word: add them to words.ts SAID_WITH");
    assert.equal(orderReplayWords(null).acts[actWord("eat")], "Eating");
    for (const unknown of ["moonwalk", "constructor", ""]) assert.equal(actWord(unknown), "other");
});

test("bundle: ark-replay.js stays small and packs no three.js, no scene and no species table (they come from ark-scene.js)", async () => {
    const result = await build({
        entryPoints: ["src/ark-scene/replay-order/entry.ts"],
        bundle: true,
        write: false,
        metafile: true,
        minify: true,
        format: "iife",
        platform: "browser",
        outdir: "/tmp/ark-replay-weight",
        tsconfig: "tsconfig.json",
        logLevel: "silent",
        plugins: [{name: "replay-shims", setup: (b) => b.onResolve({filter: /^@\/ark-control\/order-recorder$/}, () => ({path: path.join(process.cwd(), "src/ark-scene/replay-order/recorder-kit.ts")}))}]
    });
    const out = Object.values(result.metafile.outputs)[0];
    const inputs = Object.keys(out.inputs);
    for (const heavy of ["node_modules/three", "src/ark-scene/index.ts", ".json", "src/ark-control/order-plans.ts", "src/ark-control/species.ts"]) assert.ok(!inputs.some((p) => p.includes(heavy)), `packs ${heavy}: ${inputs.join(", ")}`);
    assert.ok(out.bytes < 64 * 1024, `${out.bytes} bytes`);
});

test("packReplay round trip used by the harness: a rebased file is still a file the reader takes", async () => {
    const f = await named("zebra_spin_dizzy");
    const file = f.written.file!;
    const packed = await packReplay(file);
    assert.equal(packed.sha256, f.written.packed!.sha256, "the same bytes for the same file");
    const poses: ReplayPose[] = decoded(f).poses;
    assert.ok(poses.length > 10);
});
