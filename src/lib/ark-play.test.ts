// PLAY (lane ARK-FOOD, owner 2026-12-04; recipe-templates-play.ts, behaviour-recipes.ts playOf / wireRecipes' play pass).
import assert from "node:assert/strict";
import test from "node:test";
import profiles from "../../data/ark/play-profiles.json";
import play from "@/ark-scene/play.json";
import {BLOCKS} from "@/ark-scene/behaviour-blocks";
import {TEMPLATES} from "@/ark-scene/recipe-templates";
import {forgetRecipes, pairLinksOf, playOf, PLAY_SAFE_M, setPlayWeather, speciesRecipes, wireRecipes, type RecipePose} from "@/ark-scene/behaviour-recipes";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {poseOnTrip, scheduleWorld, tripAt, type ScheduleAnimal} from "@/ark-scene/behaviour-schedule";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {arkRecipeActivity} from "@/lib/ark-animal-status";
import {behavioursOf, buttonsOf, PLAY_ID, playOfKind, withPlayFor} from "@/ark-control/behaviours";
import {LiveCourts, playPlan, courtPoseAt, type CourtBody} from "@/ark-scene/live-courts";

const world = scheduleWorld(sceneSampler());
const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
const animal = (id: string, slug: string, home: {x: number; z: number}, length: number, extra: Partial<ScheduleAnimal> = {}) => ({
    animal: {id, zone: "grassland", home: {x: home.x, y: Math.max(world.sampler.heightAt(home.x, home.z), 0), z: home.z}, length, sea: false, ...extra} as ScheduleAnimal,
    profile: behaviourProfile(slug),
    slug
});
const ROWS = play as Record<string, string>;

test("only kinds whose family the research says plays; every play recipe is a template of blocks the engine has", () => {
    const rows = (profiles as {profiles: Array<{slug: string; family: string; prior: string}>}).profiles;
    assert.ok(rows.length > 400 && rows.length === Object.keys(ROWS).length);
    // No insects, reptiles, fish or amphibians (stored text alone never makes a kind play: 28 false positives on 12-04).
    for (const r of rows) assert.ok(r.prior.startsWith(`${r.family}: `), r.slug);
    for (const slug of ["elephant-beetle", "red-eared-slider", "hercules-beetle", "bengal-monitor", "tuatara", "aardvark"]) assert.equal(playOf(slug), null, slug);
    for (const [slug, row] of Object.entries(ROWS)) {
        const p = playOf(slug)!;
        assert.match(row, /^[ya]\|/, slug);
        for (const id of [p.pair, ...p.stays].filter((x): x is string => Boolean(x))) {
            const t = TEMPLATES[id];
            assert.ok(t && t.doing === "play", `${slug}: ${id}`);
            for (const step of [...t.steps, ...(t.tail ?? [])]) assert.ok(BLOCKS[step.b], `${id}: ${step.b}`);
            assert.equal(arkRecipeActivity(id), "playing", id);
        }
    }
    // Wolves bow; cats pounce; kangaroos box; young antelope frisk; otters slide (not the sea otter: no banks at sea).
    assert.equal(playOf("gray-wolf")?.pair, "play_bout~bow");
    assert.equal(playOf("african-lion")?.pair, "play_bout~pounce");
    assert.equal(playOf("african-lion")?.young, true);
    assert.ok(playOf("north-american-river-otter")!.stays.includes("play_slide"));
    assert.ok(speciesRecipes("north-american-river-otter").recipes.some((r) => r.id === "play_slide"));
    assert.ok(!playOf("sea-otter")!.stays.includes("play_slide"));
    assert.ok(speciesRecipes("springbok").recipes.some((r) => r.id === "play_frisk"));
});

test("young lions near each other play; adults of a young-only kind do not; a wolf pack's adults do", () => {
    forgetRecipes();
    const cubs = [animal("lion-cub-1", "african-lion", {x: 30, z: -10}, 1, {young: true}), animal("lion-cub-2", "african-lion", {x: 36, z: -6}, 1, {young: true})];
    const adults = [animal("lion-ad-1", "african-lion", {x: 60, z: -10}, 2.4), animal("lion-ad-2", "african-lion", {x: 64, z: -8}, 2.4)];
    const wolves = [animal("wolf-1", "gray-wolf", {x: -40, z: 20}, 1.4), animal("wolf-2", "gray-wolf", {x: -34, z: 24}, 1.4), animal("wolf-far", "gray-wolf", {x: 90, z: 90}, 1.4)];
    wireRecipes([...cubs, ...adults, ...wolves]);
    assert.ok(pairLinksOf(cubs[0].animal).some((l) => l.template === "play_bout~pounce" && l.other === "lion-cub-2"));
    for (const a of adults) assert.ok(!pairLinksOf(a.animal).some((l) => l.template.startsWith("play")));
    assert.ok(pairLinksOf(wolves[0].animal).some((l) => l.template === "play_bout~bow" && l.other === "wolf-2"));
    // Too far (25 m) to play with.
    assert.ok(!pairLinksOf(wolves[2].animal).some((l) => l.template.startsWith("play")));
});

/** The world seconds over a few days at which both wolves are in a play bout, and the pair's distance then. */
function bouts(a: ReturnType<typeof animal>, b: ReturnType<typeof animal>, start: number, days: number): Array<{t: number; d: number; aBlock: string; bBlock: string}> {
    const out: Array<{t: number; d: number; aBlock: string; bBlock: string}> = [];
    for (let t = start; t < start + days * 86400; t += 3) {
        const pa = poseOnTrip(world, tripAt(world, a.profile, a.animal, t, hoursAt, null), t) as RecipePose;
        const pb = poseOnTrip(world, tripAt(world, b.profile, b.animal, t, hoursAt, null), t) as RecipePose;
        if (pa.act?.recipe === "play_bout~bow" && pb.act?.recipe === "play_bout~bow") out.push({t, d: Math.hypot(pa.x - pb.x, pa.z - pb.z), aBlock: pa.act.block, bBlock: pb.act.block});
    }
    return out;
}

test("two wolves' play bouts: both run one timeline (the same for every viewer); bow, tussle face to face, never a strike", () => {
    forgetRecipes();
    setPlayWeather(null);
    const a = animal("wolf-1", "gray-wolf", {x: -40, z: 20}, 1.4);
    const b = animal("wolf-2", "gray-wolf", {x: -34, z: 24}, 1.4);
    wireRecipes([a, b]);
    const start = Math.floor(Date.UTC(2026, 6, 14) / 1000);
    const seen = bouts(a, b, start, 2);
    assert.ok(seen.length > 5, `bout samples ${seen.length}`);
    const blocks = new Set(seen.flatMap((s) => [s.aBlock, s.bBlock]));
    assert.ok(blocks.has("play_fight"), Array.from(blocks).join(","));
    for (const forbidden of ["strike", "fight", "clash", "bite"]) assert.ok(!blocks.has(forbidden), forbidden);
    for (const s of seen.filter((x) => x.aBlock === "play_fight" && x.bBlock === "play_fight")) assert.ok(s.d < 3, `apart ${s.d.toFixed(2)} m while tussling`);
    // The same again, rebuilt from scratch (another viewer).
    forgetRecipes();
    wireRecipes([a, b]);
    assert.deepEqual(bouts(a, b, start, 2), seen);
});

test("safe moments only: no bout while either is hungry, in weather that sends animals to cover, or with a predator awake near", () => {
    const start = Math.floor(Date.UTC(2026, 6, 14) / 1000);
    const a = animal("wolf-1", "gray-wolf", {x: -40, z: 20}, 1.4);
    const b = animal("wolf-2", "gray-wolf", {x: -34, z: 24}, 1.4);
    forgetRecipes();
    setPlayWeather(null);
    wireRecipes([a, b]);
    const calm = bouts(a, b, start, 2).length;
    assert.ok(calm > 5);
    // Hungry.
    forgetRecipes();
    const hungry = {...a, animal: {...a.animal, condition: "hungry" as const}};
    wireRecipes([hungry, b]);
    assert.equal(bouts(hungry, b, start, 2).length, 0);
    // Weather to shelter from.
    forgetRecipes();
    setPlayWeather(() => true);
    wireRecipes([a, b]);
    assert.equal(bouts(a, b, start, 2).length, 0);
    setPlayWeather(null);
    // A tiger awake within PLAY_SAFE_M.
    forgetRecipes();
    const tiger = animal("tiger-near", "bengal-tiger", {x: -37, z: 10}, 2.8);
    const threats = [{animal: tiger.animal, profile: tiger.profile, activity: null}];
    const wa = {...a, animal: {...a.animal, threats}};
    const wb = {...b, animal: {...b.animal, threats}};
    wireRecipes([wa, wb]);
    const near = bouts(wa, wb, start, 2);
    assert.ok(PLAY_SAFE_M >= 30);
    assert.ok(near.length < calm, `${near.length} with a tiger near, ${calm} without`);
});

// MARK: The steered Play button (push 2)


test("Play: a button for every kind that plays with a partner; a wolf's is the bow then the tussle; a young-only kind's only for its young", () => {
    const wolf = behavioursOf("gray-wolf").find((b) => b.id === PLAY_ID)!;
    assert.ok(wolf && wolf.source === "play", "the wolf has Play");
    assert.deepEqual(wolf.steps.slice(0, 2).map((s) => s.clips), [["play_bow", "display"], ["play_wrestle", "fight"]], "the bow, then the tussle (its own clip, else display and fight)");
    assert.ok(!wolf.steps.some((s) => s.clips.includes("roll")), "the partner's roll is not the steered one's");
    assert.ok(wolf.seconds <= 8);
    assert.ok(buttonsOf("gray-wolf").some((b) => b.kind === "behaviour" && b.behaviour.id === PLAY_ID), "kept at the button cap");
    assert.ok(buttonsOf("red-fox").some((b) => b.kind === "behaviour" && b.behaviour.id === PLAY_ID));
    for (const slug of ["elephant-beetle", "tuatara", "aardvark"]) assert.ok(!behavioursOf(slug).some((b) => b.id === PLAY_ID), slug);
    // Lions: only the young play (Caro 1981).
    assert.equal(playOfKind("african-lion")?.youngOnly, true);
    const lion = buttonsOf("african-lion");
    assert.ok(!withPlayFor(lion, "african-lion", false).some((b) => b.kind === "behaviour" && b.behaviour.id === PLAY_ID), "a grown lion: no Play");
    assert.ok(withPlayFor(lion, "african-lion", true).some((b) => b.kind === "behaviour" && b.behaviour.id === PLAY_ID), "a cub: Play");
    assert.equal(withPlayFor(buttonsOf("gray-wolf"), "gray-wolf", false).length, buttonsOf("gray-wolf").length, "a wolf's grown ones play too");
});

test("Play: the partner comes to the steered one, watches its bow, tussles face to face, bows in its turn; the actor is never moved", () => {
    const a: CourtBody = {x: 0, z: 0, base: 0, yaw: 0, length: 1.4};
    const b: CourtBody = {x: 12, z: 5, base: 0, yaw: 2, length: 1.4};
    const plan = playPlan({template: "play_bout~bow", a, b, walkB: 1, runB: 6, seed: "k"});
    assert.ok(plan.seconds > 10 && plan.seconds < 60, `${plan.seconds}`);
    const states = plan.phases.map((p) => p.b.state);
    assert.ok(states.includes("play_fight") && states.includes("play_bow") && states.includes("roll"), states.join(","));
    assert.ok(!states.includes("strike"));
    // Its first bow is the actor's (role a): the partner watches; the second is its own (role b).
    assert.equal(states.indexOf("scan") < states.indexOf("play_bow"), true);
    assert.ok(states.indexOf("play_fight") < states.indexOf("roll"), "the partner rolls belly-up after the tussle");
    for (let t = 0; t <= plan.seconds; t += 0.5) {
        const pose = courtPoseAt(plan, t, {a, b})!;
        assert.equal(Math.hypot(pose.a.x - a.x, pose.a.z - a.z), 0, "the actor stays where it stands");
        if (pose.b.state === "play_fight") {
            assert.ok(Math.abs(Math.hypot(pose.b.x - a.x, pose.b.z - a.z) - 1.4) < 1e-6, "tussling face to face, one body length apart");
            const toActor = Math.atan2(a.x - pose.b.x, a.z - pose.b.z);
            assert.ok(Math.abs(Math.atan2(Math.sin(pose.b.yaw - toActor), Math.cos(pose.b.yaw - toActor))) < 0.05, "facing it");
        }
    }
    // The same plan on every screen (seeded by the press's key).
    assert.deepEqual(playPlan({template: "play_bout~bow", a, b, walkB: 1, runB: 6, seed: "k"}), plan);
});

test("Play: the live act moves the partner only, then hands it back to its day", () => {
    type E = {id: string; act: unknown};
    const actor: E = {id: "me", act: null};
    const partner: E = {id: "mate", act: null};
    const moved = new Set<string>();
    const live = new LiveCourts<E>({
        find: (id) => (id === "me" ? actor : id === "mate" ? partner : null),
        at: (e) => (e === partner ? {x: 8, z: 0, base: 0, yaw: 0, length: 1.4} : {x: 0, z: 0, base: 0, yaw: 0, length: 1.4}),
        slug: () => "gray-wolf",
        ground: () => 0,
        walk: () => 1,
        run: () => 6,
        setAct: (e, pose) => {
            if (pose) moved.add(e.id);
            e.act = pose;
        },
        busy: () => false
    });
    live.addPlays([{key: "play#me#1", t0: 100, actor: "me", partner: "mate", template: "play_bout~bow", at: {x: 0, z: 0, length: 1.4}}]);
    let fought = false;
    for (let t = 100; t < 200; t += 0.5) {
        live.step(t);
        if ((partner.act as {state?: string} | null)?.state === "play_fight") fought = true;
    }
    assert.ok(fought, "the partner tussled");
    assert.deepEqual(Array.from(moved), ["mate"], "the actor is its player's");
    assert.equal(partner.act, null, "back to its day");
    assert.deepEqual(live.pins(), []);
});
