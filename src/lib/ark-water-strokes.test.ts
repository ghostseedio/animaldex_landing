/**
 * ANIMATIONS (coordinator 70 for the owner, 2026-12-05: "ensure no other animals are frozen when swimming in the water"):
 * the posed strokes by body plan (`locomotion/paddle-pose.ts`) on the real rigs' skeletons, and the census of every kind
 * aboard that can be in the water (`locomotion/fixtures-water-census.json`): which clip it plays in its band, diving,
 * across water with no band and steered, moving and still. The census mirrors `index.ts` rigFor's water branches.
 */

import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {Matrix4, Vector3} from "three";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {PaddlePose, paddleShaped, strokeFamilyOf, STROKE, TUCKED_DEG, type StrokeFamily} from "@/ark-scene/locomotion/paddle-pose";
import {paddleClip} from "@/ark-scene/locomotion/paddle-clip";
import {swimDepth, waterMotion} from "@/ark-scene/sea-depth";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {locoStyle} from "@/ark-scene/locomotion/styles";
import {abilitiesOf} from "@/ark-control/species";

const FIXTURES = path.join(process.cwd(), "src/ark-scene/locomotion/fixtures");
const raws = readdirSync(FIXTURES)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(FIXTURES, f), "utf8")) as RawSkeleton);
const rigOf = (slug: string) => buildLocoRig(raws.find((r) => r.slug === slug)!);
const at = (m: Matrix4) => new Vector3(m.elements[12], m.elements[13], m.elements[14]);
const posed = (pose: PaddlePose, phase: number) => pose.pose(phase, pose.rig.bones.map(() => new Matrix4()));

test("every body plan that walks or flies has a stroke; fish and snakes swim on their own (the body wave)", () => {
    const want: Record<string, StrokeFamily | null> = {quadruped: "dog", primate: "dog", turtle: "dog", walking_bird: "bird", flying_bird: "bird", flightless_bird: "bird", lizard: "tucked", insect: "row", arachnid: "row", crustacean: "row", fish: null, legless: null};
    for (const [plan, family] of Object.entries(want)) assert.equal(strokeFamilyOf(plan), family, plan);
});

test("on the real skeletons: a chimpanzee and a tortoise paddle, a mallard, a chicken, an ostrich and a penguin paddle their feet, the Komodo dragon sculls, the ant, the spider and the crab row", () => {
    const cases: Array<[string, StrokeFamily]> = [["chimpanzee", "dog"], ["aldabra-giant-tortoise", "dog"], ["mallard", "bird"], ["domestic-chicken", "bird"], ["ostrich", "bird"], ["emperor-penguin", "bird"], ["komodo-dragon", "tucked"], ["black-ant", "row"], ["carolina-wolf-spider", "row"], ["coconut-crab", "row"]];
    for (const [slug, family] of cases) {
        const rig = rigOf(slug);
        assert.equal(strokeFamilyOf(rig.plan), family, slug);
        assert.ok(paddleShaped(rig, family), `${slug} takes the ${family} stroke`);
        const pose = new PaddlePose(rig, family);
        const a = posed(pose, 0), b = posed(pose, 0.3), c = posed(pose, 1);
        // Something moves through the cycle (by at least 5% of its height or length), and the loop closes.
        const most = Math.max(...rig.bones.map((_, i) => at(a[i]).distanceTo(at(b[i]))));
        assert.ok(most > Math.max(rig.height, rig.length) * 0.05, `${slug}: moves ${most.toFixed(3)}`);
        for (let i = 0; i < rig.bones.length; i++) assert.ok(at(a[i]).distanceTo(at(c[i])) < 1e-6, `${slug}: the loop closes at bone ${i}`);
    }
});

test("a bird's feet stroke alternately (the mallard at the surface): each foot is where the other was half a cycle before", () => {
    const rig = rigOf("mallard");
    const pose = new PaddlePose(rig, "bird");
    const [l, r] = [rig.legs.find((leg) => leg.side === 1)!, rig.legs.find((leg) => leg.side === -1)!];
    const zOf = (phase: number, leg: typeof l) => at(posed(pose, phase)[leg.foot]).z;
    for (const u of [0, 0.2, 0.4]) assert.ok(Math.abs(zOf(u, l) - zOf(u + 0.5, r)) < rig.length * 0.02, `at ${u}`);
    assert.ok(Math.abs(zOf(0.2, l) - zOf(0.2, r)) > rig.length * 0.02, "not together");
});

test("a lizard's limbs are held back along its body all through the stroke while its tail sculls", () => {
    const rig = rigOf("komodo-dragon");
    const pose = new PaddlePose(rig, "tucked");
    const a = posed(pose, 0), b = posed(pose, 0.5);
    const tip = rig.tail[rig.tail.length - 1];
    assert.ok(at(a[tip]).distanceTo(at(b[tip])) > rig.length * 0.03, "the tail tip sweeps");
    for (const leg of rig.legs) {
        // (Held: the same at every phase, and swept back from where it stood.)
        assert.ok(at(a[leg.foot]).distanceTo(at(b[leg.foot])) < rig.length * 0.03, `${leg.key} held`);
        const fwd = rig.legs.filter((x) => x.end === "fore")[0].hip[2] > rig.legs.filter((x) => x.end === "hind")[0].hip[2] ? 1 : -1;
        const rest = at(rig.bones[leg.foot].restWorld);
        assert.ok((at(a[leg.foot]).z - rest.z) * fwd < 0 || TUCKED_DEG.fore < 0, `${leg.key} back`);
    }
});

test("an arthropod rows in two alternating sets; a skater rows its middle legs together and holds the others", () => {
    const ant = rigOf("black-ant");
    const pose = new PaddlePose(ant, "row");
    const a = posed(pose, 0.1), b = posed(pose, 0.6);
    // (L1 and R2 in one set, R1 and L2 in the other: half a cycle apart.)
    const leg = (key: string) => ant.legs.find((x) => x.key === key)!;
    const tip = (w: Matrix4[], key: string) => at(w[leg(key).foot]);
    assert.ok(tip(a, "L1").distanceTo(tip(b, "L1")) > 1e-4);
    const spider = rigOf("carolina-wolf-spider");
    const skate = new PaddlePose(spider, "row", true);
    const s0 = posed(skate, 0), s1 = posed(skate, 0.3);
    for (const l of spider.legs) {
        const moved = at(s0[l.foot]).distanceTo(at(s1[l.foot]));
        if (l.end === "mid") assert.ok(moved > spider.length * 0.02, `${l.key} rows`);
        else assert.ok(moved < 1e-6, `${l.key} held`);
    }
});

// The census: `index.ts` rigFor's water branches, over every kind aboard that can be in the water.
type Case = string;
function census(slug: string, plan: string, pose: string, zone: string, own: Set<string>): Record<string, Case> {
    const family = strokeFamilyOf(plan);
    const posedStroke = family && !own.has("paddle") && !own.has("swim") && pose !== "sit";
    const has = (n: string) => own.has(n) || (n === "paddle" && Boolean(posedStroke));
    const style = locoStyle(slug, plan);
    const wave = Boolean(style.swim) || Boolean(style.legless);
    const profile = behaviourProfile(slug, plan);
    const band = swimDepth(slug, zone);
    const motion = band ? waterMotion(band) : null;
    const out: Record<string, Case> = {};
    const or = (c: string | null, still = false) => c ?? (wave ? "wave" : still && motion === "float" ? "idle-float" : "FROZEN");
    if (band) {
        if (motion === "walk") out.band = or(has("walk") ? "walk" : has("slither") ? "slither" : has("run") ? "run" : null);
        else if (motion === "swim") {
            const s = has("swim") ? "swim" : has("slither") ? "slither" : null;
            out.band = or(s ?? (has("paddle") ? "paddle" : null));
            out.bandStill = or(s ?? (has("paddle") ? "paddle" : null), true);
        } else if (motion === "float") {
            out.band = or(has("paddle") ? "paddle" : null);
            out.bandStill = or(has("paddle") ? "paddle" : null, true);
        }
        if (motion === "swim" || (profile.moves as string[]).includes("dive") || profile.move === "swim") out.under = or(has("swim") ? "swim" : has("paddle") ? "paddle" : has("slither") ? "slither" : null);
    } else if (profile.move !== "fly" && profile.move !== "sessile") {
        const mv = paddleClip(null, has, true), st = paddleClip(null, has, false);
        out.across = mv?.name === "walk" ? "WALK-UNDER" : or(mv?.name ?? null);
        out.acrossStill = or(st?.name ?? null, true);
    }
    const ab = abilitiesOf(slug);
    if (ab.canSwim || ab.paddle > 0) {
        out.steered = or(has("swim") ? "swim" : has("paddle") ? "paddle" : has("slither") ? "slither" : null);
        out.steeredStill = or(has("paddle") ? "paddle" : has("swim") ? "swim" : has("slither") ? "slither" : null, true);
    }
    return out;
}

test("the census: every kind aboard that can be in the water strokes there, in its band, diving, across water with no band and steered, moving and still (0 frozen)", () => {
    const kinds = (JSON.parse(readFileSync(path.join(process.cwd(), "src/ark-scene/locomotion/fixtures-water-census.json"), "utf8")) as {kinds: Record<string, [string, string, string, string]>}).kinds;
    const frozen: string[] = [];
    let rows = 0;
    for (const [slug, [plan, pose, zone, clips]] of Object.entries(kinds)) {
        const cases = census(slug, plan, pose, zone, new Set(clips.split(" ").filter(Boolean)));
        rows++;
        for (const [k, v] of Object.entries(cases)) if (v === "FROZEN" || v === "WALK-UNDER" || v === "idle-float") frozen.push(`${slug} (${plan}) ${k}: ${v}`);
    }
    assert.ok(rows > 300, `${rows} kinds`);
    assert.deepEqual(frozen, []);
});

test("each stroke's pace: a body length's share a cycle and a tread held still, the lizard's slowest", () => {
    assert.ok(STROKE.tucked.tread < STROKE.dog.tread);
    for (const f of Object.values(STROKE)) assert.ok(f.stride > 0.2 && f.stride < 1 && f.tread > 0 && f.tread <= 1);
});

test("the dog paddle's tail trails out behind (the tiger's, the macaque's), never forward over its back", () => {
    for (const raw of raws) {
        const rig = buildLocoRig(raw);
        if (strokeFamilyOf(rig.plan) !== "dog" || !paddleShaped(rig)) continue;
        const tail = rig.tail.filter((b) => b >= 0);
        if (tail.length < 2) continue;
        const pose = new PaddlePose(rig, "dog");
        const fwd = rig.legs.filter((x) => x.end === "fore")[0].hip[2] > rig.legs.filter((x) => x.end === "hind")[0].hip[2] ? 1 : -1;
        for (const phase of [0, 0.3, 0.7]) {
            const w = posed(pose, phase);
            const root = at(w[tail[0]]), tip = at(w[tail[tail.length - 1]]);
            assert.ok((tip.z - root.z) * fwd < 0, `${raw.slug} at ${phase}: the tail behind`);
        }
    }
});

test("an emu wades until the water reaches its body, then swims low with its neck up; a duck's line stays its own", async () => {
    const {wadeBase} = await import("@/ark-scene/grounding/contact");
    const emu = buildLocoRig(JSON.parse(readFileSync(path.join(process.cwd(), "src/ark-scene/locomotion/fixtures-swim/emu.json"), "utf8")) as RawSkeleton);
    const legs = emu.legHeight / emu.height;
    const H = 1.7;
    // (Water 0.6 m deep: under its legs' 0.69 m, it wades on the bed; the rule before floated it at 0.48 m.)
    assert.equal(wadeBase(0, 0.6, H, null, "flightless_bird", false, legs).floating, false);
    assert.equal(wadeBase(0, 0.6, H, null, "flightless_bird").floating, true);
    // (Deep: its body in the water, its back near the surface: more than its legs under, never a duck's 0.35.)
    const deep = wadeBase(-3, 0, H, null, "flightless_bird", false, legs);
    assert.ok(deep.floating && -deep.base > legs * H && -deep.base < 0.7 * H, `sunk ${(-deep.base).toFixed(2)} m of ${H}`);
    assert.ok(-wadeBase(-3, 0, H, null, "bird").base < -deep.base);
    // (A mammal is unchanged: its line is its kind's, whatever its legs.)
    assert.deepEqual(wadeBase(-3, 0, H, null, "quadruped", false, 0.5), wadeBase(-3, 0, H, null, "quadruped"));
});
