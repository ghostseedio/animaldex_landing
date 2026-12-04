import {isSeahorse, seahorsePaces} from "@/ark-control/seahorse";
import assert from "node:assert/strict";
import {macropodBodyLength, macropodGait, macropodPaces} from "@/ark-scene/locomotion/macropod";
import test from "node:test";
import {abilitiesOf, arthropodPace, cruiseShare, runCover, RUN_CLIP_MOST, provisionalBurst, provisionalDive, schedulesFlight, SPRINT_BURST_S} from "@/ark-control/species";
import {capFor, topSpeed} from "@/ark-control/rules";
import {behaviourProfile, bodyLengthsPerSecond, measuredPace, PACE_CAP, runFactor, swimSpeedOf} from "@/ark-scene/behaviour-profile";
import {arkBody, arkStats} from "@/ark-scene/stats";
import {intelProfile} from "@/ark-scene/intelligence-profile";
import {accelTime, sprintPace} from "@/ark-scene/locomotion/flee";
import {flightPaces, flightSpec, flightSpecOf} from "@/ark-scene/locomotion/flight";
import {locoStyle} from "@/ark-scene/locomotion/styles";
import {SWIM, swimPaces} from "@/ark-scene/locomotion/swim";
import {chasePace} from "@/ark-scene/acts";
import behaviours from "@/ark-scene/behaviours.json";
import {wingSwimOf} from "@/ark-scene/locomotion/wing-swim";
import swimSpeeds from "@/ark-control/swim-speeds.json";
import arthropodPaces from "@/ark-control/arthropod-paces.json";
import topSpeeds from "@/ark-control/top-speeds.json";

/**
 * Lane PC-LIVE-TERRAIN: the speed caps are the scene's own paces for the same body, from the locomotion data, so a
 * controlled animal does what the scene shows its kind doing and no more. Each cap is recomputed here from the scene's
 * own functions (L1's sprint, L2's swim and flight paces, the clips' ground speed), for every species in the data.
 */

const SAMPLE = ["red-fox", "cheetah", "african-bush-elephant", "domestic-goat", "golden-eagle", "peregrine-falcon", "house-sparrow", "mallard", "atlantic-puffin", "western-honey-bee", "atlantic-salmon", "spinner-dolphin", "emperor-penguin", "european-otter", "moon-jellyfish", "lar-gibbon", "american-badger"];

function expected(slug: string) {
    const p = behaviourProfile(slug);
    const D = arkBody({model_slug: slug}).display;
    const plan = intelProfile(slug).plan;
    const speedStat = arkStats({model_slug: slug}).speed;
    // (PC-FEEL: an arthropod's held to its measured lengths a second, `arthropod-paces.json`; a creeper's sprint its run.)
    // (SURFACES 12-05: a snake's too, `snake-paces.json`: it hurries at its measured hurried crawl, bursts at its burst.)
    const real = measuredPace(slug);
    const walkOwn = Math.min((p.creep ?? bodyLengthsPerSecond(p) * Math.max(D, 0.05)) * PACE_CAP, real ? real.walk * D : Infinity);
    const rf = runFactor(p);
    const runOwn = real?.snake ? Math.max(real.run * D, walkOwn) : rf > 1 ? Math.min(walkOwn * rf, real ? real.run * D : Infinity) : 0;
    // (Lane SURFACES: a kangaroo or wallaby walks on five legs and hops, `locomotion/macropod.ts`.)
    const macropod = macropodGait(slug);
    const paces = macropod ? macropodPaces(macropod, walkOwn, runOwn, macropodBodyLength(D, arkBody({model_slug: slug}))) : null;
    const walk = paces?.walk ?? walkOwn;
    // (SURFACES b037bf030: the top is the catalogue's stated figure, else L1's; the run the speed stat's share of it, never
    // under its clip's own pace, never past its rig's run cover, never over the top: an elephant no longer runs past its
    // own top, an Adélie penguin waddles at under 1 m/s.)
    const stated = (topSpeeds as unknown as {species: Record<string, [number, string]>}).species[slug];
    const top = stated ? stated[0] / 3.6 : sprintPace({plan, slug, length: D, speedStat});
    const ranks = runOwn > 0 && !real && !macropod && p.creep == null;
    const cover = ranks ? runCover(slug, D, arkBody({model_slug: slug}, plan).metres) ?? (runOwn / PACE_CAP) * RUN_CLIP_MOST : 0;
    const run = paces?.run ?? (ranks ? Math.min(top, Math.max(runOwn, Math.min(top * cruiseShare(speedStat), cover))) : runOwn);
    const sprint = run > 0 ? (p.creep != null ? run : Math.max(run, real ? (real.snake ? real.top * D : Math.min(top, real.run * D)) : top)) : 0;
    const style = locoStyle(slug, plan).swim;
    // (The scene wires L2's burst into its chases only for a body-wave swimmer, `index.ts` setChasePaces.)
    const burst = style && !SWIM[style].body ? swimPaces(D, style).burst : chasePace({x: 0, z: 0, base: 0, yaw: 0, length: D, height: 0, speedStat, slug}, "burst");
    // (A penguin's measured cruise and burst, `locomotion/wing-swim.json`.)
    const wing = wingSwimOf(slug);
    // (PC-FEEL: a swimmer's measured cruise, cited per row, `swim-speeds.json`.)
    const measured = (swimSpeeds as unknown as {species: Record<string, [number, string]>}).species[slug]?.[0];
    const cruise = wing ? wing.cruise : measured ?? swimSpeedOf(p, D) * PACE_CAP;
    // (SEAHORSE, owner 12-05: upright on its dorsal fin, `seahorse.ts` seahorsePaces.)
    const upright = isSeahorse(slug) ? seahorsePaces(D) : null;
    const swim = upright ? upright.dash : wing ? Math.max(wing.burst, cruise) : Math.max(burst, cruise);
    const spec = flightSpec(slug, D) ?? flightSpecOf({style: "continuous", kind: "bird", factor: 1, insectHz: null, stoops: false}, D)!;
    const fly = Math.max(spec.burst, spec.cruise);
    const dive = Math.max(flightSpec(slug, D, plan)?.dive ?? chasePace({x: 0, z: 0, base: 0, yaw: 0, length: D, height: 0, slug}, "dive"), fly);
    return {D, plan, walk, run, sprint, swim, swimCruise: upright ? upright.cruise : cruise, fly, flyCruise: spec.cruise, dive, accel: accelTime(D)};
}

const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);

test("species caps are the locomotion data's paces (sprintPace, swimPaces, flightPaces, the clips' ground speed)", () => {
    for (const slug of SAMPLE) {
        const a = abilitiesOf(slug);
        const e = expected(slug);
        if (a.land) close(a.walk, e.walk, `${slug} walk`);
        if (a.land) close(a.run, e.run, `${slug} run`);
        if (a.land) close(a.sprint, e.sprint, `${slug} sprint`);
        if (a.canSwim) close(a.swim, e.swim, `${slug} swim`);
        if (a.canSwim) close(a.swimCruise, e.swimCruise, `${slug} swim cruise`);
        if (a.canFly) close(a.fly, e.fly, `${slug} fly`);
        if (a.canFly) close(a.flyCruise, e.flyCruise, `${slug} fly cruise`);
        if (a.diver) close(a.dive, e.dive, `${slug} dive`);
        close(a.accel, e.accel, `${slug} accel`);
    }
    // What the data says, in m/s (the numbers this lane's report quotes).
    const fox = abilitiesOf("red-fox");
    const cheetah = abilitiesOf("cheetah");
    const eagle = abilitiesOf("golden-eagle");
    const salmon = abilitiesOf("atlantic-salmon");
    assert.ok(cheetah.sprint > 20 && cheetah.sprint < 25, `a cheetah sprints at L1's 22.8 m/s, not the old flat 8: ${cheetah.sprint}`);
    assert.ok(fox.sprint > 12 && fox.sprint < 16, `a fox at about 14 m/s: ${fox.sprint}`);
    assert.ok(eagle.fly > 20 && eagle.dive > 40, `an eagle's burst and stoop: ${eagle.fly}, ${eagle.dive}`);
    assert.equal(eagle.flyCruise, flightPaces("bird", "soar", eagle.D).cruise, "a soarer's cruise is L2's");
    assert.ok(salmon.swim > 3.5 && salmon.swim < 4.5, `a salmon's burst is L2's subcarangiform 4.1 m/s: ${salmon.swim}`);
    assert.equal(abilitiesOf("house-sparrow").dive, abilitiesOf("house-sparrow").fly, "a sparrow doesn't stoop");
    const elephant = abilitiesOf("african-bush-elephant");
    assert.ok(elephant.run <= elephant.sprint && elephant.sprint < 9, `an elephant's run is never over its top (about 25-30 km/h): ${elephant.run}, ${elephant.sprint}`);
    const adelie = abilitiesOf("adelie-penguin");
    assert.ok(adelie.run >= 0.5 && adelie.sprint <= 1, `an Adélie penguin waddles at 0.5-1 m/s on land (no tobogganing gait): ${adelie.run}, ${adelie.sprint}`);
});

test("species caps hold to the locomotion data for every species the scene has", () => {
    const slugs = Object.keys((behaviours as unknown as {species: Record<string, unknown>}).species);
    assert.ok(slugs.length > 2000, `${slugs.length} species`);
    let checked = 0;
    for (const slug of slugs) {
        const a = abilitiesOf(slug);
        if (a.sessile) {
            assert.equal(topSpeed(a), 0.3, `${slug}: sessile`);
            continue;
        }
        const e = expected(slug);
        for (const [k, v] of Object.entries({walk: a.walk, run: a.run, sprint: a.sprint, swim: a.swim, fly: a.fly, dive: a.dive, climb: a.climb, paddle: a.paddle})) assert.ok(Number.isFinite(v) && v >= 0, `${slug} ${k} ${v}`);
        if (a.land) close(a.sprint, e.sprint, `${slug} sprint`);
        if (a.canSwim) close(a.swim, e.swim, `${slug} swim`);
        if (a.canFly) close(a.fly, e.fly, `${slug} fly`);
        if (a.land) assert.ok(a.sprint === 0 || a.sprint >= a.run, `${slug}: the sprint is never under the run`);
        checked++;
    }
    assert.ok(checked > 2000, `${checked} checked`);
});

test("the copied provisional chase paces are the scene's own (acts.ts chasePace, unwired)", () => {
    for (const L of [0.01, 0.05, 0.3, 0.9, 2, 6, 20]) {
        for (const stat of [0, 22, 50, 77, 100]) close(provisionalBurst(L, stat), chasePace({x: 0, z: 0, base: 0, yaw: 0, length: L, height: 0, speedStat: stat}, "burst"), `burst ${L} ${stat}`);
        close(provisionalBurst(L, null), chasePace({x: 0, z: 0, base: 0, yaw: 0, length: L, height: 0}, "burst"), `burst ${L} no stat`);
        close(provisionalDive(L), chasePace({x: 0, z: 0, base: 0, yaw: 0, length: L, height: 0}, "dive"), `dive ${L}`);
    }
    close(schedulesFlight("golden-eagle", 0.83).cruise, flightSpec("golden-eagle", 0.83)!.cruise, "a styled flyer");
});

test("the validator's caps follow: the stoop is L2's dive, the 3 s sprint bucket stays (stamina)", () => {
    const eagle = abilitiesOf("golden-eagle");
    assert.equal(capFor(eagle, "air", "plunge", null), eagle.dive);
    assert.equal(capFor(eagle, "air", "flap", null), eagle.fly);
    const sparrow = abilitiesOf("house-sparrow");
    assert.equal(capFor(sparrow, "air", "plunge", null), sparrow.fly, "no stoop for a non-diver");
    assert.equal(topSpeed(eagle), eagle.dive);
    const fox = abilitiesOf("red-fox");
    assert.equal(capFor(fox, "ground", "sprint", null), fox.sprint);
    assert.equal(capFor(fox, "ground", "sprint", {walkFactor: 1, noRun: true, held: false}), fox.walk, "exhausted: no sprint");
    assert.equal(SPRINT_BURST_S, 3, "a sprint burst: the chased prey tires after 3.5 s (docs/ark/chases.md)");
});

test("swimmers cruise at their measured speeds, each row cited (PC-FEEL, coordinator 70)", () => {
    const rows = (swimSpeeds as unknown as {species: Record<string, [number, string]>}).species;
    for (const [slug, [v, source]] of Object.entries(rows)) {
        assert.ok(abilitiesOf(slug).canSwim, `${slug} swims`);
        assert.ok(v > 0.2 && v < 2.5 && source.length > 20, `${slug}: ${v} m/s, "${source}"`);
        assert.equal(abilitiesOf(slug).swimCruise, v, slug);
    }
    const seal = abilitiesOf("harbor-seal");
    assert.ok(seal.swimCruise >= 1 && seal.swimCruise <= 1.5 && seal.paddle === seal.swimCruise, `a harbor seal cruises and paddles at about 1-1.5 m/s: ${seal.swimCruise}, ${seal.paddle}`);
    assert.equal(abilitiesOf("mute-swan").paddle, abilitiesOf("mute-swan").swimCruise, "a swan paddles at its cruise, not half its walk");
    assert.ok(abilitiesOf("walrus").swimCruise < 2.5, "a walrus cruises at about 7 km/h");
    assert.equal(abilitiesOf("emperor-penguin").swimCruise, wingSwimOf("emperor-penguin")!.cruise, "penguins keep wing-swim.json");
});

test("PC-FEEL: an insect or other arthropod steers at its measured lengths a second, cited per group; a snail never sprints", () => {
    const paces = arthropodPaces as unknown as {groups: Record<string, [number, number, string]>; species: Record<string, string>};
    for (const [group, [walk, run, cite]] of Object.entries(paces.groups)) {
        assert.ok(walk > 0 && run >= walk, `${group}: walk ${walk}, run ${run}`);
        assert.ok(cite.length > 20, `${group} says where its numbers come from`);
    }
    let held = 0;
    for (const slug of Object.keys(paces.species)) {
        const a = abilitiesOf(slug);
        const real = arthropodPace(slug)!;
        if (!a.land) continue;
        held++;
        assert.ok(a.walk <= real.walk * a.D + 1e-12, `${slug} walks at ${(a.walk / a.D).toFixed(1)} lengths/s, over ${real.walk}`);
        assert.ok(a.run <= real.run * a.D + 1e-12 && a.sprint <= Math.max(real.run * a.D, a.run) + 1e-12, `${slug} runs ${(a.run / a.D).toFixed(1)} / sprints ${(a.sprint / a.D).toFixed(1)} lengths/s, over ${real.run}`);
    }
    assert.ok(held > 300, `${held} walking arthropods held`);
    // The owner's beetle: it walked at 8.6 lengths a second and ran at 34 (its clips' pace on a body held to 5 cm).
    const beetle = abilitiesOf("jewel-beetle");
    assert.ok(beetle.walk / beetle.D <= 4 && beetle.run / beetle.D <= 20, `jewel beetle ${beetle.walk / beetle.D}, ${beetle.run / beetle.D}`);
    const snail = abilitiesOf("giant-african-land-snail");
    assert.equal(snail.sprint, snail.run, "a creeper's sprint is its run (L1's had a giant African land snail at 2.3 m/s)");
});
