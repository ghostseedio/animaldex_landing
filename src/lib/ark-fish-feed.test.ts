/**
 * EATING gap B (owner 12-05, lane RIG-FIX): fish feed by guild (`fish-feed.ts`).
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {tankPose, tankBox, type Tank} from "@/ark-scene/islands/town/tanks";
import {toLocal} from "@/ark-scene/islands/town/geom";
import {feedClock, feedGuildOf, feedSeed, pickAt, pickPose, PICK_STYLES, type FeedGuild} from "@/ark-scene/fish-feed";

test("each fish aboard feeds by its guild", () => {
    const want: Record<string, FeedGuild> = {
        goldfish: "bottom", koi: "bottom", "walking-catfish": "bottom", tilapia: "bottom", "clown-loach": "bottom", "iridescent-shark": "bottom", "reticulated-river-stingray": "bottom", "brownbanded-bamboo-shark": "bottom",
        "fancy-guppy": "surface", betta: "surface", "zebra-danio": "surface", "platy-fish": "surface", "black-molly": "surface", "giant-gourami": "surface", "boesemans-rainbowfish": "surface", arowana: "surface",
        "glofish-tetra": "plankton", "tiger-barb": "plankton", clownfish: "plankton", "european-anchovy": "plankton", "blue-green-chromis": "plankton", "manta-ray": "plankton", "american-paddlefish": "plankton",
        "yellowfin-surgeonfish": "graze", "angelfish-freshwater": "graze", "blueface-angelfish": "graze", "moorish-idol": "graze", "clown-triggerfish": "graze", cunner: "graze", "stars-and-stripes-pufferfish": "graze",
        "european-perch": "ambush", "alligator-gar": "ambush", "northern-snakehead": "ambush", "red-bellied-piranha": "ambush", lionfish: "ambush", "zebra-moray-eel": "ambush", "blacktip-reef-shark": "ambush",
    };
    for (const [slug, guild] of Object.entries(want)) assert.equal(feedGuildOf(slug, "fish"), guild, slug);
    // Not a fish: no pick.
    assert.equal(feedGuildOf("bottlenose-dolphin", "cetacean"), null);
    assert.equal(feedGuildOf("mallard", "bird"), null);
    assert.equal(feedGuildOf("moon-jellyfish", "jellyfish"), null);
});

test("a pick tips toward the food: a bottom feeder nose down to the bed, a surface feeder nose up (+ is nose down)", () => {
    const peak = (guild: FeedGuild) => {
        let best = {k: 0, pitch: 0, reach: 0, pace: 1, to: "level" as const as string};
        for (let t = 0; t < 200; t += 0.05) {
            const p = pickAt(guild, t, 0.4);
            if (p.k > best.k) best = p;
        }
        return best;
    };
    const bottom = peak("bottom");
    assert.equal(bottom.k, 1);
    assert.ok(bottom.pitch > 0.5 && bottom.to === "bed");
    assert.ok(bottom.pace < 0.01, "it stops at the food");
    const surface = peak("surface");
    assert.ok(surface.pitch < -0.3 && surface.to === "surface");
    const ambush = peak("ambush");
    assert.ok(ambush.reach > 0.5, "a strike lunges most of a body length");
});

test("its share of time picking is about its style's, and the picks are its own (seeded)", () => {
    for (const guild of Object.keys(PICK_STYLES) as FeedGuild[]) {
        const s = PICK_STYLES[guild];
        let on = 0;
        const n = 40000;
        for (let i = 0; i < n; i++) on += pickAt(guild, i * 0.05, 0.37).k;
        const share = on / n;
        const expected = (s.ramp + s.hold) / s.period;
        assert.ok(share > expected * 0.4 && share < expected * 2.2, `${guild} ${share} vs ${expected}`);
    }
    let differ = 0;
    for (let t = 0; t < 120; t += 0.5) if ((pickAt("bottom", t, feedSeed("a")).k > 0) !== (pickAt("bottom", t, feedSeed("b")).k > 0)) differ++;
    assert.ok(differ > 0);
});

test("the loop's clock pauses at a pick and never runs back or jumps", () => {
    for (const guild of Object.keys(PICK_STYLES) as FeedGuild[]) {
        assert.ok(Math.abs(feedClock(guild, 0, 0.61)) < 1e-9, `${guild} starts at 0`);
        let last = feedClock(guild, 0, 0.61);
        const dt = 0.01;
        for (let t = dt; t < 300; t += dt) {
            const now = feedClock(guild, t, 0.61);
            const rate = (now - last) / dt;
            assert.ok(rate > -1e-6 && rate < 1 + 1e-6, `${guild} t=${t.toFixed(2)} rate ${rate}`);
            // Its rate is its pick's pace (the loop slows as it tips in).
            const pace = pickAt(guild, t - dt / 2, 0.61).pace;
            assert.ok(Math.abs(rate - pace) < 0.05, `${guild} t=${t.toFixed(2)} rate ${rate} pace ${pace}`);
            last = now;
        }
    }
});

test("the pose at a pick: tipped, reached along its heading, its nose to the bed or the surface, kept in the water", () => {
    const pose = {x: 1, z: 2, yaw: Math.PI / 2, pitch: 0, base: 1.5, extra: "kept"};
    const L = 0.3, h = 0.1, floor = 1, top = 2;
    const span = (p: number) => 0.5 * L * Math.abs(Math.sin(p)) + 0.5 * h * Math.cos(p);
    const at = pickPose(pose, {k: 1, pitch: 0.7, reach: 0.2, pace: 0, to: "bed"}, L, h, floor, top);
    assert.ok(Math.abs(at.x - (1 + 0.06)) < 1e-9 && Math.abs(at.z - 2) < 1e-9);
    assert.ok(Math.abs(at.pitch - 0.7) < 1e-9);
    // Its nose (its lowest point, tipped about its middle) just over the bed.
    assert.ok(Math.abs(at.base + h / 2 - span(0.7) - (floor + 0.005)) < 1e-9);
    assert.equal(at.extra, "kept");
    const up = pickPose(pose, {k: 1, pitch: -0.45, reach: 0, pace: 0, to: "surface"}, L, h, floor, top);
    assert.ok(Math.abs(up.base + h / 2 + span(-0.45) - (top - 0.005)) < 1e-9);
    // Low already (its band by the sand), tipped part way: lifted so its nose stays over the sand.
    const low = {...pose, base: floor + 0.004};
    for (const k of [0.01, 0.2, 0.5, 0.9]) {
        const p = pickPose(low, {k, pitch: 0.75 * k, reach: 0, pace: 1 - k, to: "level"}, L, h, floor, top);
        assert.ok(p.base + h / 2 - span(p.pitch) >= floor + 0.004 - 1e-9, String(k));
    }
    // Barely in a pick: barely moved (no jump as it starts).
    const start = pickPose(low, {k: 0.001, pitch: 0.00075, reach: 0.0002, pace: 1, to: "bed"}, L, h, floor, top);
    assert.ok(Math.abs(start.base - low.base) < 1e-3);
    assert.equal(pickPose(pose, {k: 0, pitch: 0.7, reach: 0.2, pace: 1, to: "bed"}, L, h, floor, top), pose);
});

test("a long fish in a shallow tank: its tip eased so the tipped body fits the water, never under the floor or over the surface", () => {
    // (ark-town-grounding 12-05: koi and arowana in the town's window tanks, 0.38 m of water, were pushed under the floor.)
    const L = 0.8, h = 0.16, floor = 2.66, top = 3.04;
    const span = (p: number) => 0.5 * L * Math.abs(Math.sin(p)) + 0.5 * h * Math.cos(p);
    for (const base of [floor, floor + 0.05, floor + 0.12]) {
        const pose = {x: 0, z: 0, yaw: 0, pitch: 0, base};
        for (const to of ["bed", "level", "surface"] as const) {
            for (const k of [0.3, 0.7, 1]) {
                const p = pickPose(pose, {k, pitch: (to === "surface" ? -0.6 : 0.8) * k, reach: 0, pace: 1 - k, to}, L, h, floor, top);
                const mid = p.base + h / 2;
                assert.ok(p.base >= floor - 1e-9, `${to} ${k} base ${p.base}`);
                assert.ok(mid - span(p.pitch) >= floor - 1e-6 && mid + span(p.pitch) <= top + 1e-6, `${to} ${k} ${mid - span(p.pitch)}..${mid + span(p.pitch)}`);
                assert.ok(Math.abs(p.pitch) > 0.05, `${to} ${k}: still tips`);
            }
        }
    }
});

test("in a home tank: each fish picks (stops, tips, reaches) and stays inside its glass and its water all day", () => {
    // (A 60 x 30 cm home aquarium, 35 cm of water, turned 30 degrees; and a narrow one a long body swims up and back.)
    const tanks: Tank[] = [
        {id: "home-a", kind: "fresh", form: "home", x: 3, z: -2, rot: Math.PI / 6, w: 0.6, d: 0.3, floor: 0.8, top: 1.15} as Tank,
        {id: "home-b", kind: "fresh", form: "home", x: 0, z: 0, rot: 0, w: 1.2, d: 0.35, floor: 0.5, top: 0.9} as Tank,
    ];
    const fish: Array<[string, number]> = [["goldfish", 0.12], ["fancy-guppy", 0.04], ["betta", 0.06], ["glofish-tetra", 0.04], ["koi", 0.3], ["yellowfin-surgeonfish", 0.2], ["red-bellied-piranha", 0.25]];
    const DAY = Date.UTC(2026, 11, 5) / 1000;
    for (const t of tanks) {
        for (const [slug, length] of fish) {
            const height = length * 0.35;
            const a = {id: `${t.id}-${slug}`, model_slug: slug, zone: slug === "yellowfin-surgeonfish" ? "coral_reef" : "river_lake"};
            let tipped = 0;
            let stopped = 0;
            let last = tankPose(t, a, length, height, "fish", DAY);
            for (let k = 1; k < 6000; k++) {
                const clock = DAY + k * 0.25;
                const p = tankPose(t, a, length, height, "fish", clock);
                if (Math.abs(p.pitch) > 0.08) tipped++;
                if (Math.hypot(p.x - last.x, p.z - last.z) < 1e-4) stopped++;
                last = p;
                // Its body (a box along its heading, tipped: its plan length cos(pitch)) inside the glass.
                const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
                const half = (length / 2) * Math.cos(p.pitch);
                for (const u of [1, -1]) {
                    const l = toLocal(tankBox(t), p.x + fx * u * half, p.z + fz * u * half);
                    assert.ok(Math.abs(l.x) <= t.w / 2 + 0.005 && Math.abs(l.z) <= t.d / 2 + 0.005, `${slug} through ${t.id}'s glass at ${k}`);
                }
                // In its water: its lowest and highest points (tipped about its middle) between the sand and the surface.
                const mid = p.base + height / 2;
                const span = (length / 2) * Math.abs(Math.sin(p.pitch)) + (height / 2) * Math.cos(p.pitch);
                // (As the hall's test: a bed swimmer's pose may sink 0.3 of its height into the gravel, `ark-aquarium-hall`.)
                assert.ok(mid - span >= t.floor - 0.3 * height - 0.002, `${slug} into ${t.id}'s sand at ${k}: ${(mid - span).toFixed(3)}`);
                if (p.spec.breath === 0) assert.ok(mid + span <= t.top + 0.002, `${slug} out of ${t.id}'s water at ${k}`);
            }
            // (A fish its depth data keeps in its hole, the yellowfin surgeonfish, stays there: no picks.)
            if (last.motion !== "swim") {
                assert.equal(tipped, 0, slug);
                continue;
            }
            // (An ambusher strikes level: a lunge, no tip.)
            if (feedGuildOf(slug, "fish") !== "ambush") assert.ok(tipped > 0, `${slug} tips to its food in ${t.id}`);
            if (slug !== "glofish-tetra") assert.ok(stopped > 0, `${slug} stops at its food in ${t.id}`);
        }
    }
});
