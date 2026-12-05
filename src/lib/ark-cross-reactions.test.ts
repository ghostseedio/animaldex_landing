import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import behaviours from "@/ark-scene/behaviours.json";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {CROSS_ROLES, CROSS_RULES, chaseLeaderAt, chasePursuerAt, divePassAt, roleSlugs, type ChasePath, type CrossRuleId} from "@/ark-scene/cross-reactions";
import {intelProfile} from "@/ark-scene/intelligence-profile";
import {ReactiveLayer, reactiveEnvelope, type ReactiveInput, type ReactiveOut, type ReactiveWorld, type SharedPose} from "@/ark-scene/reactive";
import {reactiveClip} from "@/ark-scene/rig-player";

// Lane LOOK for coordinator 70 (owner 12-05: "do all gaps", "do animals chase each other, like birds"): the cross-species
// reactions of the reactive layer, visual and sound only, inside the envelope.

function animal(id: string, slug: string, x: number, z: number, extra: Omit<Partial<ReactiveInput>, "shared"> & {shared?: Partial<SharedPose>} = {}): ReactiveInput {
    const b = behaviourProfile(slug);
    const length = extra.length ?? Math.min(Math.max(0.35 * Math.cbrt(Math.max(b.size ?? 20, 1)) ** 1.4, 0.2), 3);
    const {shared, ...rest} = extra;
    return {
        id,
        slug,
        plan: intelProfile(slug).plan,
        length,
        size: b.size,
        speed: b.speed,
        dominance: b.dominance,
        social: b.social,
        diet: b.diet,
        intel: intelProfile(slug),
        asleep: false,
        acting: false,
        adult: true,
        ...rest,
        shared: {x, y: 0, z, yaw: 0, moving: false, aloft: false, doing: "forage", ...(shared ?? {})}
    };
}

function world(now: number, extra: Partial<ReactiveWorld> = {}): ReactiveWorld {
    return {now, dt: 1 / 30, hours: 10, night: 0, weather: {rain: 0, wind: 0.2, windDirection: 0, fog: 0, storm: 0}, camera: {x: 0, y: 2, z: -12}, ...extra};
}

type Frame = {t: number; out: Map<string, ReactiveOut>};
function run(inputs: ReactiveInput[], seconds: number, extra: Partial<ReactiveWorld> = {}): Frame[] {
    const layer = new ReactiveLayer({tier: "high"});
    const frames: Frame[] = [];
    for (let k = 0; k < seconds * 30; k++) {
        const t = 1000 + k / 30;
        frames.push({t, out: layer.step(inputs, world(t, extra))});
    }
    return frames;
}
const rules = (frames: Frame[], id: string) => new Set(frames.map((f) => f.out.get(id)?.cross).filter(Boolean) as CrossRuleId[]);

test("every role's kinds are aboard, and every rule is cited with its call and closest clip", () => {
    const aboard = new Set(Object.keys((behaviours as {species: Record<string, string>}).species));
    for (const role of CROSS_ROLES) {
        const slugs = roleSlugs(role);
        assert.ok(slugs.length > 0, role);
        for (const s of slugs) assert.ok(aboard.has(s), `${role}: ${s} is not aboard`);
    }
    const ids = Object.keys(CROSS_RULES) as CrossRuleId[];
    assert.equal(ids.length, 25);
    for (const id of ids) {
        const r = CROSS_RULES[id];
        assert.match(r.cite, /\d{4}|own text/, id);
        assert.ok(r.clip.length > 0, id);
    }
    // The poses asked of ANIMATIONS (the owner's list among them).
    const wants = ids.map((id) => CROSS_RULES[id].wants).filter(Boolean).join("\n");
    for (const pose of ["dog bark lunge", "cat arch-and-hiss", "small bird mob dive", "elephant ears-out mock charge", "goose neck-out hiss"]) assert.ok(wants.includes(pose), pose);
});

test("a dog barks at (or runs at) a cat; the cat arches or runs; both keep inside their envelopes, the dog barking from its own bank", () => {
    const dog = animal("dog", "border-collie", 0, 0, {length: 0.9});
    const cat = animal("cat", "domestic-cat", 6, 0, {length: 0.45});
    const frames = run([dog, cat], 12);
    const dogRules = rules(frames, "dog");
    assert.ok(dogRules.has("dog_bark") || dogRules.has("dog_chase"), Array.from(dogRules).join());
    const catRules = rules(frames, "cat");
    assert.ok(catRules.has("cat_arch") || catRules.has("cat_flee"), Array.from(catRules).join());
    assert.ok(frames.some((f) => f.out.get("dog")?.voice?.type === "warning"), "the dog barks");
    assert.ok(frames.some((f) => f.out.get("cat")?.voice?.type === "warning" || f.out.get("cat")?.cross === "cat_flee"), "the cat hisses or runs");
    for (const f of frames) {
        for (const [id, input] of [["dog", dog], ["cat", cat]] as const) {
            const o = f.out.get(id);
            if (o) assert.ok(Math.hypot(o.dx, o.dz) <= reactiveEnvelope(input, true) + 1e-6, `${id} at ${f.t}`);
        }
    }
});

test("crows mob a perched hawk (closer, scolding, dive passes lifted off the ground) and never flee from it", () => {
    const hawk = animal("hawk", "red-tailed-hawk", 0, 0, {length: 0.55, shared: {doing: "perch"}});
    const crows = [animal("c1", "carrion-crow", 7, 1, {length: 0.45}), animal("c2", "carrion-crow", 6, -3, {length: 0.45})];
    const frames = run([hawk, ...crows], 16);
    for (const c of crows) {
        assert.ok(rules(frames, c.id).has("mob"), c.id);
        assert.ok(!frames.some((f) => f.out.get(c.id)?.action === "flee"), `${c.id} never flees`);
        assert.ok(frames.some((f) => f.out.get(c.id)?.action === "sally" && (f.out.get(c.id)?.lift ?? 0) > 0.3), `${c.id} dives`);
        assert.ok(frames.some((f) => f.out.get(c.id)?.voice?.type === "warning"), `${c.id} scolds`);
        // Closer to the hawk than it started.
        const last = frames[frames.length - 1].out.get(c.id)!;
        assert.ok(Math.hypot(c.shared.x + last.dx, c.shared.z + last.dz) < Math.hypot(c.shared.x, c.shared.z), c.id);
    }
});

test("two robins: a territorial chase on the wing, the pursuer on the leader's curve a moment behind, both back down after", () => {
    const a = animal("r1", "european-robin", 0, 0, {length: 0.14, sex: "male"});
    const b = animal("r2", "european-robin", 1.5, 0.5, {length: 0.14, sex: "male"});
    const frames = run([a, b], 30);
    const chasing = frames.filter((f) => f.out.get("r1")?.cross === "territorial_chase" && f.out.get("r2")?.cross === "territorial_chase");
    assert.ok(chasing.length > 20, `chase frames ${chasing.length}`);
    assert.ok(chasing.some((f) => (f.out.get("r1")?.lift ?? 0) > 0.3 && (f.out.get("r2")?.lift ?? 0) > 0.3), "both in the air");
    assert.ok(chasing.every((f) => f.out.get("r1")?.action === "sally" && f.out.get("r2")?.action === "sally"));
    assert.ok(frames.some((f) => f.out.get("r1")?.voice?.type === "territorial" || f.out.get("r2")?.voice?.type === "territorial"), "a territorial call");
    // Down again at the end of each burst (no bird left hanging).
    const last = frames[frames.length - 1].out;
    for (const id of ["r1", "r2"]) assert.ok((last.get(id)?.lift ?? 0) < 0.05 || last.get(id)?.cross === "territorial_chase", id);
});

test("the chase paths: from and back to their places, the pursuer on the leader's line `lag` seconds behind", () => {
    const p: ChasePath = {ox: 3, oz: -2, heading: 0.7, reach: 2, lift: 1.5, seconds: 2.5, lag: 0.4, turn: 2, seed: 0.3};
    const home = {x: 5, z: -1};
    for (const t of [0, p.seconds]) {
        const l = chaseLeaderAt(p, t);
        assert.ok(Math.hypot(l.x - p.ox, l.z - p.oz) < 1e-9 && l.y < 1e-9, `leader at ${t}`);
        const q = chasePursuerAt(p, t, home);
        assert.ok(Math.hypot(q.x - home.x, q.z - home.z) < 1e-9 && q.y < 1e-9, `pursuer at ${t}`);
    }
    for (let t = 0; t <= p.seconds; t += 0.05) assert.ok(Math.hypot(chaseLeaderAt(p, t).x - p.ox, chaseLeaderAt(p, t).z - p.oz) <= p.reach * 1.2 + 1e-9);
    // Through the middle it flies the leader's line exactly, behind it.
    const mid = 1.2;
    const q = chasePursuerAt(p, mid, home);
    const l = chaseLeaderAt(p, mid - p.lag);
    assert.ok(Math.hypot(q.x - l.x, q.z - l.z) < 1e-9 && Math.abs(q.y - l.y) < 1e-9);
    const d = divePassAt({x: 0, z: 0}, {x: 2, z: 0}, 0.55, 1.1, 1);
    assert.ok(Math.abs(d.x - 2) < 1e-6 && d.y > 0.99);
});

test("a small bird on the ground flushes from a big animal walking at it: a short flight off, then it watches", () => {
    const sparrow = animal("s", "house-sparrow", 0, 0, {length: 0.15});
    const deer = animal("deer", "red-deer", 3, 0, {length: 2, shared: {moving: true, doing: "walk"}});
    const frames = run([sparrow, deer], 6);
    assert.ok(rules(frames, "s").has("flush"));
    assert.ok(frames.some((f) => f.out.get("s")?.action === "sally" && (f.out.get("s")?.lift ?? 0) > 0.3));
    const last = frames[frames.length - 1].out.get("s")!;
    assert.ok(last.dx < -0.5, `off away from the deer: ${last.dx}`);
});

test("a bird perched up a tree (a limpkin) flies off its limb from a tiger walking up under it, within its flight distance; not from one farther; a perched hawk stays", () => {
    const perched = (id: string, slug: string, length: number) => animal(id, slug, 0, 0, {length, plan: "flying_bird", shared: {doing: "perch", y: 3}});
    const near = run([perched("l", "limpkin", 0.6), animal("t", "bengal-tiger", 5, 0, {length: 2.5, shared: {moving: true, doing: "walk"}})], 6);
    assert.ok(rules(near, "l").has("flush"), "it flushes at 5 m");
    const far = run([perched("l", "limpkin", 0.6), animal("t", "bengal-tiger", 11, 0, {length: 2.5, shared: {moving: true, doing: "walk"}})], 6);
    assert.ok(!rules(far, "l").has("flush"), "not at 11 m (outside 8)");
    const hawk = run([perched("h", "common-buzzard", 0.55), animal("t", "bengal-tiger", 5, 0, {length: 2.5, shared: {moving: true, doing: "walk"}})], 6);
    assert.ok(!rules(hawk, "h").has("flush"), "a perched buzzard stays");
});

test("a gazelle watches a resting cheetah it would run from were it hunting (wary, not fleeing); a zebra kicks at a lion on its heels", () => {
    // Inside its flight distance but outside half of it.
    const g = animal("g", "springbok", 0, 0, {length: 1.2});
    const flight = g.intel.flight;
    const at = flight * 0.75;
    const resting = run([g, animal("ch", "cheetah", at, 0, {length: 1.3, shared: {doing: "rest"}})], 6);
    assert.ok(!resting.some((f) => f.out.get("g")?.action === "flee"), "no flight from a resting cheetah");
    assert.ok(resting.some((f) => f.out.get("g")?.cross === "wary_watch"));
    const hunting = run([g, animal("ch", "cheetah", at, 0, {length: 1.3, shared: {doing: "walk", moving: true}})], 6);
    assert.ok(hunting.some((f) => f.out.get("g")?.action === "flee"), "it runs from one on the move");
    const z = animal("z", "plains-zebra", 0, 0, {length: 2.3});
    const kick = run([z, animal("lion", "african-lion", 0, -2.4, {length: 2.2, shared: {doing: "walk", moving: true}})], 4);
    assert.ok(kick.some((f) => f.out.get("z")?.cross === "equid_kick" && f.out.get("z")?.action === "threat_display"));
});

test("the scene: a sally plays its wing beats, lifted; a chase runs by the distance", () => {
    const has = (names: string[]) => (n: string) => names.includes(n);
    assert.deepEqual(reactiveClip("sally", has(["idle", "walk", "flap"]), false), {name: "flap", byDistance: false});
    assert.deepEqual(reactiveClip("chase", has(["idle", "walk", "run"]), true), {name: "run", byDistance: true});
    const scene = readFileSync(path.join(process.cwd(), "src/ark-scene/index.ts"), "utf8");
    assert.match(scene, /if \(o\.lift\) pose\.base \+= o\.lift;/);
    assert.match(scene, /people: crossPeople,\n\s+kills: crossKills\(\)/);
});
