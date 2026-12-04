import assert from "node:assert/strict";
import test from "node:test";
import {
    ARK_RIG_FALLBACK,
    ARK_RIG_VERSION,
    FLIGHT_CLIPS,
    decodeRigLook,
    decodeRigSet,
    flightApproved,
    rigBasesFrom,
    rigClip,
    rigLookLimits,
    rigPlayable,
    rigSetVersion,
    type RigManifest
} from "@/ark-scene/rig-clips";
import {RIG_CAPS, RIG_CAPS_FIRST, RIG_CAPS_LITE, RIG_FILE_BYTES, rigChoices, rigLookChain, rigOverKeep, rigRoom, type RigSet} from "@/ark-scene/rig-player";

// The contract: AnimalDex docs/ark/rig-v2-manifest.md (branch ark-rigging).

const clip = (extra: Record<string, unknown> = {}) => ({frames: 24, loop: true, seconds: 2, pass: true, ...extra});

test("rig flight: a flight clip plays only when the set's manifest AND the species' entry approve it", () => {
    const flyer = {
        version: 2,
        state: "passed",
        plan: "flying_bird",
        flight_approved: true,
        clips: {walk: clip({ground_speed: 0.2}), flap: clip({frames: 12, seconds: 0.25, flap_hz: 4}), glide: clip(), soar: clip(), bank_l: clip(), bank_r: clip(), hover: clip({frames: 12}), takeoff: clip({loop: false, seconds: 1, rise_h: 1.2}), land: clip({loop: false, seconds: 1, rise_h: 1.2}), fly_up: clip({loop: false, seconds: 3.2}), fly_down: clip({loop: false, seconds: 4})}
    };
    const held = {...flyer, flight_approved: false};
    const approvedSet: RigManifest = {flight: true, species: {mallard: flyer, "house-sparrow": held}};
    const groundSet: RigManifest = {flight: false, species: {mallard: flyer}};
    const noSwitch: RigManifest = {species: {mallard: flyer}};

    for (const name of Array.from(FLIGHT_CLIPS)) {
        assert.ok(rigClip(approvedSet, "mallard", name), `${name}: set and species approve`);
        assert.equal(rigClip(approvedSet, "house-sparrow", name), null, `${name}: the species is held`);
        assert.equal(rigClip(groundSet, "mallard", name), null, `${name}: the set's switch is off`);
        assert.equal(rigClip(noSwitch, "mallard", name), null, `${name}: no switch (a v1 set) is off`);
    }
    // (Lane TURKEY: a burst flyer's roost flights, `fly_up` and `fly_down`, are flight clips too.)
    assert.deepEqual(Array.from(FLIGHT_CLIPS).sort(), ["bank_l", "bank_r", "flap", "fly_down", "fly_up", "glide", "hover", "land", "soar", "takeoff"]);
    // Ground clips never depend on the switch.
    assert.ok(rigClip(groundSet, "mallard", "walk"));
    assert.ok(rigClip(approvedSet, "house-sparrow", "walk"));
    assert.equal(flightApproved(approvedSet, "mallard"), true);
    assert.equal(flightApproved(approvedSet, "house-sparrow"), false);
    assert.equal(flightApproved(groundSet, "mallard"), false);
    // A flight clip that failed its own checks never plays, approved or not.
    const failed: RigManifest = {flight: true, species: {owl: {...flyer, clips: {walk: clip({ground_speed: 0.2}), flap: clip({pass: false})}}}};
    assert.equal(rigClip(failed, "owl", "flap"), null);
    // Nothing but held flight: no rig worth loading; approved, it is.
    const onlyFlight = {...flyer, clips: {glide: clip(), land: clip({loop: false})}};
    assert.equal(rigPlayable({flight: false, species: {kite: onlyFlight}}, "kite"), false);
    assert.equal(rigPlayable({flight: true, species: {kite: onlyFlight}}, "kite"), true);
});

test("rig clips: a sitting rest pose holds every moving clip, flight and water included; graze, scan and shake_off play", () => {
    const sitting: RigManifest = {flight: true, species: {"agile-wallaby": {
        version: 2,
        state: "passed",
        pose: "sitting",
        flight_approved: true,
        clips: {idle: clip(), graze: clip({frames: 72, seconds: 3}), scan: clip({frames: 96, seconds: 4}), shake_off: clip({loop: false}), enter_water: clip({loop: false}), exit_water: clip({loop: false}), walk: clip(), flap: clip()}
    }}};
    for (const name of ["idle", "graze", "scan", "shake_off"]) assert.ok(rigClip(sitting, "agile-wallaby", name), name);
    for (const name of ["enter_water", "exit_water", "walk", "flap"]) assert.equal(rigClip(sitting, "agile-wallaby", name), null, name);
});

test("rig sets: the release's set (v3) first, v1 for every species it does not list; a v2 folder's manifest counts only at version 2", () => {
    assert.equal(ARK_RIG_VERSION, "v3");
    assert.equal(ARK_RIG_FALLBACK, "v1");
    const models = "https://x.supabase.co/storage/v1/object/public/talking-models/v1/ark";
    const rigRoot = "https://x.supabase.co/storage/v1/object/public/talking-models/ark-rig";
    assert.deepEqual(rigBasesFrom(models), [`${rigRoot}/v6`, `${rigRoot}/v5`, `${rigRoot}/v3`, `${rigRoot}/v1`], "the pets' and the big cats' overlay sets, the release's set, then the fallback");
    assert.deepEqual(rigBasesFrom(models, null), [], "rigs off (?rig=0, reduced motion pages)");
    assert.deepEqual(rigBasesFrom(models, `${rigRoot}/v1`), [`${rigRoot}/v1`], "?rigv=v1: the v1 set alone");
    assert.deepEqual(rigBasesFrom(models, `${rigRoot}/v3/`), [`${rigRoot}/v3`, `${rigRoot}/v1`], "?rigv=v3: v3 then v1");
    assert.deepEqual(rigBasesFrom("/api/dev/ark-models/v1/ark", "/elsewhere/rigs"), ["/elsewhere/rigs", "/api/dev/ark-models/ark-rig/v1"]);
    assert.deepEqual(rigBasesFrom("/somewhere/else"), [], "a model folder of another shape: no rigs");
    assert.equal(rigSetVersion(`${rigRoot}/v2`), 2);
    assert.equal(rigSetVersion(`${rigRoot}/v1/`), 1);
    assert.equal(rigSetVersion("/elsewhere/rigs"), null);

    // The contract's v2 manifest: version 2, the flight switch, slug -> 12 hex.
    const v2 = decodeRigSet({flight: true, kind: "ark-rig", species: {mallard: "aaaaaaaaaaaa", "red-deer": "bbbbbbbbbbbb", "Bad Slug": "cccccccccccc"}, version: 2}, 2);
    assert.deepEqual(v2, {version: 2, flight: true, index: {mallard: "aaaaaaaaaaaa", "red-deer": "bbbbbbbbbbbb"}});
    assert.equal(decodeRigSet({kind: "ark-rig", species: {mallard: "aaaaaaaaaaaa"}, version: 2}, 2)?.flight, false, "no switch: no flight");
    assert.equal(decodeRigSet({kind: "ark-rig", species: {mallard: "aaaaaaaaaaaa"}, version: 1}, 2), null, "a v2 folder holding a v1 manifest: fall back");
    assert.equal(decodeRigSet({kind: "ark-rig", species: {}, version: 3}, 2), null);
    // v3 (MA2's bird re-rig): a v3 folder counts only at version 3, flight as v2
    assert.deepEqual(decodeRigSet({flight: true, kind: "ark-rig", species: {mallard: "dddddddddddd"}, version: 3}, 3), {version: 3, flight: true, index: {mallard: "dddddddddddd"}});
    assert.equal(decodeRigSet({flight: true, kind: "ark-rig", species: {mallard: "dddddddddddd"}, version: 2}, 3), null, "a v3 folder holding a v2 manifest: fall back");
    assert.equal(decodeRigSet({kind: "something-else", species: {}, version: 2}, 2), null);
    assert.equal(decodeRigSet("<html>404</html>", 2), null, "malformed: fall back");
    // v1 (live): version 1, never flight, whatever it says.
    assert.deepEqual(decodeRigSet({kind: "ark-rig", species: {mallard: "dddddddddddd"}, version: 1, flight: true}, 1), {version: 1, flight: false, index: {mallard: "dddddddddddd"}});
    // A development folder with no version in its name takes the manifest's own.
    assert.equal(decodeRigSet({species: {mallard: "dddddddddddd"}, version: 2, flight: true}, null)?.flight, true);

    // Per species: v2 where v2 lists it, v1 otherwise; a failed v2 file falls back to v1's.
    const sets: RigSet[] = [
        {base: `${rigRoot}/v2`, version: 2, flight: true, index: {mallard: "aaaaaaaaaaaa", "red-deer": "bbbbbbbbbbbb"}},
        {base: `${rigRoot}/v1`, version: 1, flight: false, index: {mallard: "dddddddddddd", "red-fox": "eeeeeeeeeeee"}}
    ];
    const choices = rigChoices(sets);
    assert.deepEqual(choices.get("mallard")?.map((s) => s.version), [2, 1]);
    assert.deepEqual(choices.get("red-deer")?.map((s) => s.version), [2]);
    assert.deepEqual(choices.get("red-fox")?.map((s) => s.version), [1], "v2 does not list it: v1");
    assert.equal(choices.get("nobody"), undefined);
    // No v2 manifest (not uploaded): everything from v1.
    const v1Only = rigChoices([null, sets[1]]);
    assert.deepEqual(Array.from(v1Only.keys()).sort(), ["mallard", "red-fox"]);
    assert.deepEqual(v1Only.get("mallard")?.map((s) => s.version), [1]);
});

test("rig look: a v2 entry's chain (bones, pivots, limits, share); a v1 file's neck and head within its plan's limits", () => {
    const deer = {
        bones: ["neck", "head"],
        rest: {neck: {head: [0.00467, 0.13971, 0.08997], axis: [0, 0.55827, 0.82966], up: [0, -0.82966, 0.55827]}, head: {head: [0.00467, 0.29486, 0.32054], axis: [0, 0, 1], up: [0, 1, 0]}},
        limits_deg: {yaw: 70, pitch_up: 30, pitch_down: 45},
        share: {neck: 0.45, head: 0.55}
    };
    assert.ok(decodeRigLook(deer));
    assert.equal(decodeRigLook({...deer, bones: []}), null);
    assert.equal(decodeRigLook({...deer, rest: {neck: deer.rest.neck}}), null, "a bone without its pivot");
    assert.equal(decodeRigLook({...deer, limits_deg: {yaw: "far", pitch_up: 1, pitch_down: 1}}), null);
    const bones = ["hips", "chest", "neck", "head", "leg0L_upper"];
    const noPivot = () => null;
    const chain = rigLookChain({version: 2, state: "passed", plan: "quadruped", clips: {}, look: deer as never}, "red-deer", bones, noPivot);
    assert.ok(chain);
    assert.equal(chain!.neck, 2);
    assert.equal(chain!.head, 3);
    assert.deepEqual(chain!.neckPivot, [0.00467, 0.13971, 0.08997]);
    assert.deepEqual(chain!.headPivot, [0.00467, 0.29486, 0.32054]);
    assert.ok(Math.abs(chain!.yaw - (70 * Math.PI) / 180) < 1e-9);
    assert.ok(Math.abs(chain!.up - (30 * Math.PI) / 180) < 1e-9);
    assert.ok(Math.abs(chain!.down - (45 * Math.PI) / 180) < 1e-9);
    assert.equal(chain!.neckShare, 0.45);
    // A chain rig (a snake): the head alone.
    const snake = rigLookChain({version: 2, state: "passed", plan: "legless", clips: {}, look: {bones: ["head"], rest: {head: {head: [0, 0, 0.4]}}, limits_deg: {yaw: 45, pitch_up: 30, pitch_down: 30}, share: {head: 1}} as never}, "boomslang", ["chain0", "chain1", "head"], noPivot);
    assert.equal(snake?.neck, -1);
    assert.equal(snake?.head, 2);
    assert.equal(snake?.neckShare, 0);
    // A v2 entry with `look: null` (no head bone): no look.
    assert.equal(rigLookChain({version: 2, state: "passed", clips: {}, look: null}, "x", bones, () => [0, 0, 0]), null);
    // A v1 file: no `look`; its own neck and head at their rest joints, the plan's limits (owls furthest).
    const pivots: Record<string, [number, number, number]> = {neck: [0, 0.1, 0.1], head: [0, 0.2, 0.3]};
    const v1 = rigLookChain({state: "passed", plan: "quadruped", clips: {}}, "red-fox", bones, (name) => pivots[name] ?? null);
    assert.equal(v1?.neck, 2);
    assert.deepEqual(v1?.headPivot, [0, 0.2, 0.3]);
    assert.equal(v1?.neckShare, 0.45);
    assert.ok(Math.abs(v1!.yaw - (70 * Math.PI) / 180) < 1e-9);
    const owl = rigLookChain({state: "passed", plan: "flying_bird", clips: {}}, "barn-owl", bones, (name) => pivots[name] ?? null);
    assert.ok(Math.abs(owl!.yaw - (170 * Math.PI) / 180) < 1e-9, "an owl turns its head furthest");
    // (A bird other than an owl looks 30° on top of its clips' turn, itself capped at 70°: `locomotion/bird-neck.ts`.)
    assert.equal(rigLookLimits("flying_bird", "owlet-nightjar").limits_deg.yaw, 30, "an owlet-nightjar is not an owl");
    assert.equal(rigLookLimits("flying_bird", "jungle-owlet").limits_deg.yaw, 170);
    assert.equal(rigLookChain({state: "passed", plan: "quadruped", clips: {}}, "x", ["hips", "chest"], () => [0, 0, 0]), null, "no head bone: no look");
});

test("rig flight clips: flap to climb, glide down, bank into a turn, soar, hover; open wings held when the flap does not play", async () => {
    const {flightClip} = await import("@/ark-scene/rig-player");
    const all = new Set(["flap", "glide", "bank_l", "bank_r", "takeoff", "land"]);
    const has = (name: string) => all.has(name);
    const base = {has, climb: 0, turn: 0, speed: 3, clock: 0, seed: 0.5, glideShare: 0.3};
    assert.equal(flightClip({...base, climb: 0.3}), "flap", "climbing: wing beats");
    assert.equal(flightClip({...base, climb: -0.3}), "glide", "coming down: a glide");
    assert.equal(flightClip({...base, climb: -0.3, turn: 0.4}), "bank_l", "a left turn (yaw growing toward +x)");
    assert.equal(flightClip({...base, climb: -0.3, turn: -0.4}), "bank_r");
    assert.equal(flightClip({...base, beat: "glide"}), "glide", "the schedule's glide leg");
    // Level flight: flap and glide by turns in the species' share, the same for every viewer at the same moment.
    let glides = 0;
    let flaps = 0;
    for (let t = 0; t < 70; t += 0.1) {
        const name = flightClip({...base, clock: t});
        if (name === "glide") glides++;
        else if (name === "flap") flaps++;
    }
    assert.ok(Math.abs(glides / (glides + flaps) - 0.3) < 0.03, `glide share ${glides / (glides + flaps)}`);
    assert.equal(flightClip({...base, clock: 12.3}), flightClip({...base, clock: 12.3}), "deterministic");
    // Hysteresis: a level path with a small climb keeps flapping, a small turn keeps banking.
    assert.equal(flightClip({...base, climb: 0.05, current: "flap"}), "flap");
    assert.equal(flightClip({...base, climb: -0.3, turn: 0.1, current: "bank_l"}), "bank_l");
    assert.equal(flightClip({...base, climb: -0.3, turn: 0.1, current: "glide"}), "glide");
    // Soarers soar (and bank in a tight turn); hoverers hover when they hang still.
    const raptor = new Set(["flap", "glide", "soar", "bank_l", "bank_r", "hover"]);
    assert.equal(flightClip({...base, has: (n) => raptor.has(n), soaring: true}), "soar");
    assert.equal(flightClip({...base, has: (n) => raptor.has(n), soaring: true, turn: 0.7}), "bank_l");
    assert.equal(flightClip({...base, has: (n) => raptor.has(n), speed: 0.1}), "hover");
    // flight_fallback_open: no playable flap; an open-wing clip is held, never a closed pose.
    const noFlap = new Set(["glide", "bank_l", "bank_r"]);
    assert.equal(flightClip({...base, has: (n) => noFlap.has(n), climb: 0.3, open: true}), "glide");
    assert.equal(flightClip({...base, has: (n) => n === "bank_r", open: true}), "bank_r");
    assert.equal(flightClip({...base, has: (n) => n === "takeoff" || n === "land", open: true}), "takeoff", "no open-wing loop: the take-off's last frame held");
    assert.equal(flightClip({...base, has: () => false, open: true}), null, "no flight clip at all: the procedural flight");
});

test("rig reactive clips: a flee runs by distance (walks while still slow), a sentinel scans upright, withdrawn or frozen its idle", async () => {
    const {reactiveClip} = await import("@/ark-scene/rig-player");
    const deer = new Set(["idle", "walk", "run", "graze", "scan"]);
    const has = (name: string) => deer.has(name);
    assert.deepEqual(reactiveClip("flee", has, true), {name: "run", byDistance: true});
    assert.deepEqual(reactiveClip("flee", has, false), {name: "walk", byDistance: true}, "still slow: a walk");
    assert.deepEqual(reactiveClip("flee", (n) => n === "run", false), {name: "run", byDistance: true}, "no walk: the run");
    assert.deepEqual(reactiveClip("flee", (n) => n === "walk", true), {name: "walk", byDistance: true}, "no run: the walk, its feet kept by distance");
    assert.deepEqual(reactiveClip("sentinel", has, false), {name: "scan", byDistance: false});
    assert.deepEqual(reactiveClip("sentinel", (n) => n === "idle", false), {name: "idle", byDistance: false}, "no scan (a v1 meerkat): its idle, upright");
    assert.deepEqual(reactiveClip("withdraw", has, false), {name: "idle", byDistance: false});
    assert.deepEqual(reactiveClip("freeze", has, false), {name: "idle", byDistance: false});
    assert.equal(reactiveClip("feed", has, false), null);
    assert.equal(reactiveClip(null, has, false), null);
    assert.equal(reactiveClip("flee", () => false, true), null);
});

test("rig recipe states: every named state of the behaviour recipes is mapped to clips or has its fallback beat, once", async () => {
    const {ARK_RECIPE_STATES} = await import("@/ark-scene/behaviour-blocks");
    const {RECIPE_CLIPS, RECIPE_FALLBACK, recipeClip} = await import("@/ark-scene/rig-player");
    assert.equal(ARK_RECIPE_STATES.length, 76); // (Lane SIG5: + knead, scratch, tail_wave, butt; ANIMATIONS: + play_fight, play_bow)
    for (const state of ARK_RECIPE_STATES) {
        const mapped = state in RECIPE_CLIPS;
        const fallback = state in RECIPE_FALLBACK;
        assert.ok(mapped !== fallback, `${state}: mapped ${mapped}, fallback ${fallback}`);
    }
    for (const state of [...Object.keys(RECIPE_CLIPS), ...Object.keys(RECIPE_FALLBACK)]) assert.ok(ARK_RECIPE_STATES.includes(state), `${state} is a recipe state`);
    const duck = new Set(["idle", "walk", "graze", "scan", "enter_water", "exit_water", "shake_off", "flap", "glide", "takeoff", "land", "perch"]);
    const has = (name: string) => duck.has(name);
    assert.deepEqual(recipeClip("launch", has), {name: "enter_water", play: "once"});
    assert.deepEqual(recipeClip("haul_out", has), {name: "exit_water", play: "once"});
    assert.deepEqual(recipeClip("shake", has), {name: "shake_off", play: "once"});
    assert.deepEqual(recipeClip("carry", has), {name: "walk", play: "distance"});
    assert.deepEqual(recipeClip("charge", has), {name: "walk", play: "distance"}, "no run: the walk");
    assert.deepEqual(recipeClip("peck", has), {name: "graze", play: "loop"});
    assert.deepEqual(recipeClip("fly", has), {name: "flap", play: "loop"});
    // (ANIMATIONS 12-05: an insect or spider rests on its sleep clip; any other rig without lie/bask/rest_one_leg keeps its beat.)
    const beetle = (name: string) => name === "sleep" || name === "idle";
    assert.deepEqual(recipeClip("rest", beetle, "insect"), {name: "sleep", play: "loop"});
    assert.deepEqual(recipeClip("rest", beetle, "arachnid"), {name: "sleep", play: "loop"});
    assert.equal(recipeClip("rest", beetle, "primate"), null);
    assert.equal(recipeClip("rest", beetle), null);
    assert.deepEqual(recipeClip("rest", (name) => name === "lie" || name === "sleep", "insect"), {name: "lie", play: "loop"});
    assert.equal(recipeClip("strike", has), null, "a fallback state: its beat plays");
    assert.equal(recipeClip("surface", has), null, "no surface clip on a duck");
    assert.equal(recipeClip(null, has), null);
});

test("rig beat clips: grazing beats head down, a browser's head up, scan, shake_off, into and out of the water", async () => {
    const {beatClip} = await import("@/ark-scene/rig-player");
    const deer = new Set(["idle", "walk", "graze", "browse", "scan"]);
    const has = (name: string) => deer.has(name);
    assert.equal(beatClip("bite", "graze", has), "graze");
    assert.equal(beatClip("chew", "graze", has), "graze");
    assert.equal(beatClip("bite", "browse", has), "browse");
    assert.equal(beatClip("bite", "browse", (n) => n === "graze"), null, "a grazer's head down never stands in for browsing");
    assert.equal(beatClip("bite", "graze", (n) => n === "browse"), null, "nor a browser's head up for grazing");
    assert.equal(beatClip("peck", "forage", has), "graze");
    assert.equal(beatClip("drink", "drink", has), "graze");
    assert.equal(beatClip("scan", "watch", has), "scan");
    const duck = new Set(["idle", "walk", "graze", "scan", "enter_water", "exit_water", "shake_off"]);
    assert.equal(beatClip("shake", "rest", (n) => duck.has(n)), "shake_off", "the clip is shake_off");
    assert.equal(beatClip("enter_water", "swim", (n) => duck.has(n)), "enter_water");
    assert.equal(beatClip("exit_water", "rest", (n) => duck.has(n)), "exit_water");
    assert.equal(beatClip("shake", "rest", has), null, "no clip: the scene's own");
    assert.equal(beatClip("walk", "wander", has), null);
    assert.equal(beatClip(null, null, has), null);
});

test("rig pace and direction: v1 clips cycle at sweep / duty, the ground clip fits the pace, a step back plays the walk backwards", async () => {
    const {withCycleSpeed, paceClip, stepReverses, cyclesFor} = await import("@/ark-scene/rig-player");
    // The red deer's v1 walk: stride (the sweep) 0.1915 in 0.809 s, duty 0.62. The body covers sweep / duty per cycle.
    const v1walk = {name: "walk", frames: 24, loop: true, seconds: 0.809, ground_speed: 0.2367, stride: 0.1915, duty: 0.62, pass: true, row: 0, rows: 25};
    const walk = withCycleSpeed(v1walk, 1);
    assert.ok(Math.abs(walk.ground_speed! - 0.2367 / 0.62) < 1e-9);
    assert.ok(Math.abs(cyclesFor(walk, 0.1915 / 0.62) - 1) < 1e-3, "one cycle per sweep / duty: the feet stay planted (the v1 numbers are rounded)");
    assert.equal(withCycleSpeed({...v1walk, duty: undefined}, 1).ground_speed, 0.2367 / 0.62, "no duty stated: the contract's 0.62");
    assert.equal(withCycleSpeed(v1walk, 2).ground_speed, 0.2367, "a v2 file is already per cycle");
    assert.equal(withCycleSpeed({...v1walk, name: "idle", ground_speed: undefined}, 1).ground_speed, undefined);
    // The ground clip by pace.
    const slow = {...walk, ground_speed: 0.4};
    const run = {...walk, name: "run", ground_speed: 1.2};
    const hop = {...walk, name: "hop", ground_speed: 2};
    assert.equal(paceClip(0.5, [slow, run])?.name, "walk", "within 1.5x of the walk");
    // A duck: its hop (0.595) is slower than its walk (0.698): walking pace keeps the walk.
    const duckWalk = {...walk, ground_speed: 0.698};
    const duckHop = {...walk, name: "hop", ground_speed: 0.595};
    assert.equal(paceClip(0.3, [duckWalk, duckHop])?.name, "walk");
    assert.equal(paceClip(3, [duckWalk, duckHop])?.name, "walk", "nothing faster: its walk");
    assert.equal(paceClip(0.7, [slow, run])?.name, "run");
    assert.equal(paceClip(0.65, [slow, run], "walk")?.name, "walk", "the one playing keeps a margin");
    assert.equal(paceClip(5, [slow, run, hop])?.name, "hop", "faster than all: the fastest");
    assert.equal(paceClip(1, [slow])?.name, "walk", "only a walk: the walk");
    assert.equal(paceClip(1, []), null);
    // Facing +z (yaw 0): a step to -z is a step back, a step to +x sideways.
    assert.equal(stepReverses(false, 0, -1, 0), true);
    assert.equal(stepReverses(false, 1, 0, 0), false, "sideways: forwards");
    assert.equal(stepReverses(true, 0.3, -0.2, 0), true, "still more back than forward: keeps reversing");
    assert.equal(stepReverses(true, 0, 1, 0), false);
    assert.equal(stepReverses(true, 0, 0, 0), true, "no step: no change");
});

test("rig gait of movers with no rig: a pace by the distance covered, a bob with every step, none standing still", async () => {
    const {stepGait, gaitMoving, gaitPose} = await import("@/ark-scene/rig-player");
    let g = stepGait(null, 0, 0, 0, 2);
    assert.equal(g.speed, 0);
    for (let i = 1; i <= 60; i++) g = stepGait(g, 0, i * (1.6 / 60), 1 / 60, 2);
    assert.ok(g.speed > 1 && g.speed <= 1.6, `pace ${g.speed}`);
    assert.ok(gaitMoving(g, 2));
    assert.ok(Math.abs(g.phase - 1.6 / 1.2) < 1e-9, "a cycle every 0.6 body lengths");
    let bobbed = 0;
    for (let i = 0; i < 30; i++) {
        g = stepGait(g, 0, g.z + 0.03, 1 / 60, 2);
        bobbed = Math.max(bobbed, gaitPose(g, 2, 1.4).bob);
    }
    assert.ok(bobbed > 0.02 && bobbed <= 0.035 * 1.4 + 1e-9, `bob ${bobbed}`);
    let still = g;
    for (let i = 0; i < 120; i++) still = stepGait(still, still.x, still.z, 1 / 60, 2);
    assert.equal(gaitMoving(still, 2), false);
    assert.equal(gaitPose(still, 2, 1.4).weight, 0, "standing: no bob");
    const jump = stepGait({x: 0, z: 0, phase: 0, speed: 0}, 50, 0, 1 / 60, 2);
    assert.equal(jump.phase, 0, "a jump to a new spot is no step");
});

test("rig look turns the head's whole subtree and a second neck bone (ARK-ANIM: dogs' jaws and ears, neck1)", async () => {
    const {lookMasks, rigLookChain} = await import("@/ark-scene/rig-player");
    const bones = ["hips", "spine", "chest", "neck", "neck1", "head", "jaw", "earL", "earR", "leg0L_upper"];
    const parent: Record<string, string | null> = {hips: null, spine: "hips", chest: "spine", neck: "chest", neck1: "neck", head: "neck1", jaw: "head", earL: "head", earR: "head", leg0L_upper: "chest"};
    const parentOf = (name: string) => parent[name] ?? null;
    const m = lookMasks(bones, 3, 5, parentOf);
    assert.equal(m.headMask, (1 << 5) | (1 << 6) | (1 << 7) | (1 << 8), "head, jaw and both ears");
    assert.equal(m.neckMask, (1 << 3) | (1 << 4), "neck and neck1, never the head's subtree");
    assert.deepEqual(lookMasks(bones, 3, 5), {neckMask: 1 << 3, headMask: 1 << 5}, "no hierarchy: the two bones");
    const look = {bones: ["neck", "head"], rest: {neck: {head: [0, 0.1, 0.2]}, head: {head: [0, 0.3, 0.3]}}, limits_deg: {yaw: 70, pitch_up: 30, pitch_down: 45}, share: {neck: 0.45, head: 0.55}};
    const chain = rigLookChain({version: 2, state: "passed", plan: "quadruped", clips: {}, look: look as never}, "domestic-dog", bones, () => null, parentOf);
    assert.equal(chain?.headMask, m.headMask);
    assert.equal(chain?.neckMask, m.neckMask);
});

test("rig look on a sitting rig: none at all (its chain is at mid-body), and the shader's turn off too", async () => {
    const {sittingLook} = await import("@/ark-scene/rig-player");
    const chain = {neck: 2, head: 3, neckPivot: [0, 0.3, 0.1] as [number, number, number], headPivot: [0, 0.8, 0.12] as [number, number, number], yaw: 1.5, up: 0.6, down: 0.8, neckShare: 0.5};
    assert.deepEqual(sittingLook(chain, "sitting (rest pose reviewed from renders)", 0, 1), {look: null, off: true});
    assert.deepEqual(sittingLook(null, "sitting", 0, 1), {look: null, off: true});
    assert.deepEqual(sittingLook(chain, null, 0, 1), {look: chain, off: false}, "a standing rig keeps its chain");
});

test("rig v6 base poses: lying, side and leaning only through their transitions", async () => {
    const {baseStep, clipBase, recipeClip} = await import("@/ark-scene/rig-player");
    const dog = new Set(["idle", "walk", "lie_down", "get_up", "get_up_fast", "lie", "sleep_curl", "side_down", "sleep_side", "side_up", "groom", "dig", "roll"]);
    const has = (name: string) => dog.has(name);
    assert.equal(clipBase({base: "lying"}), "lying");
    assert.equal(clipBase({}), "stand");
    assert.equal(clipBase(null), "stand");
    assert.deepEqual(baseStep("stand", "lying", has), {clip: "lie_down", ends: "lying"});
    assert.deepEqual(baseStep("lying", "stand", has), {clip: "get_up", ends: "stand"});
    assert.deepEqual(baseStep("lying", "stand", has, true), {clip: "get_up_fast", ends: "stand"}, "startled: the fast get-up");
    assert.deepEqual(baseStep("lying", "side", has), {clip: "side_down", ends: "side"});
    assert.deepEqual(baseStep("side", "stand", has), {clip: "side_up", ends: "lying"}, "side to standing: up to lying first");
    assert.deepEqual(baseStep("stand", "side", has), {clip: "lie_down", ends: "lying"}, "standing to side: lie down first");
    assert.equal(baseStep("lying", "lying", has), null);
    const meerkat = new Set(["idle", "drop", "bound", "rise"]);
    assert.deepEqual(baseStep("stand", "leaning", (n) => meerkat.has(n)), {clip: "drop", ends: "leaning"});
    assert.deepEqual(baseStep("leaning", "stand", (n) => meerkat.has(n)), {clip: "rise", ends: "stand"});
    assert.equal(baseStep("stand", "lying", (n) => meerkat.has(n)), null, "no way down: none");
    // The v6 recipe states (contract 8.5).
    assert.equal(recipeClip("sleep", has)?.name, "sleep_curl");
    assert.equal(recipeClip("rest", has)?.name, "lie");
    assert.equal(recipeClip("groom_other", has)?.name, "groom");
    assert.equal(recipeClip("bury", has)?.name, "dig");
    assert.deepEqual(recipeClip("clash", (n) => n === "run" || n === "clash"), {name: "run", play: "distance", still: "clash"});
    assert.deepEqual(recipeClip("swim", (n) => n === "paddle"), {name: "paddle", play: "distance"}, "a duck swims with its paddle, by distance");
    assert.equal(recipeClip("stretch", has), null, "no clip: its block's beat");
});

test("rig direction reads the drawn yaw: an animal turned round by the reactive layer to flee runs forwards", async () => {
    const {stepReverses} = await import("@/ark-scene/rig-player");
    const shared = 0; // its schedule faces +z
    const bodyYaw = Math.PI; // the reactive layer turns it round to flee
    const drawn = shared + bodyYaw;
    // It flees toward -z, the way its drawn body faces: its run plays forwards.
    assert.equal(stepReverses(false, 0, -1, drawn), false);
    // Read against the shared heading it would wrongly play in reverse.
    assert.equal(stepReverses(false, 0, -1, shared), true);
    // Backing off still facing the threat (the drawn body faces +z, moving -z): in reverse.
    assert.equal(stepReverses(false, 0, -1, shared + 0.1), true);
});

// The rig library's caps count what is held, not every download of the session (animal rendering lane, 2026-11-14).
test("rig caps: room under what is held, a little more for the one looked at", () => {
    const caps = {species: 14, bytes: 2_500_000};
    assert.equal(rigRoom(caps, {species: 0, bytes: 0}), true);
    assert.equal(rigRoom(caps, {species: 13, bytes: 2_400_000}), true);
    assert.equal(rigRoom(caps, {species: 14, bytes: 1_000_000}), false);
    assert.equal(rigRoom(caps, {species: 5, bytes: 2_500_000}), false);
    // The animal looked at goes a little past full caps, and no further.
    assert.equal(rigRoom(caps, {species: 14, bytes: 2_600_000}, true), true);
    assert.equal(rigRoom(caps, {species: 14 + RIG_CAPS_FIRST.species, bytes: 0}, true), false);
    assert.equal(rigRoom(caps, {species: 0, bytes: 2_500_000 + RIG_CAPS_FIRST.bytes}, true), false);
});

test("rig caps: letting go leaves room for the species rigged at once", () => {
    // The low tier: 14 species held at most, 4 rigged at once: never more than 10 kept, nor past 1.5 MB.
    assert.equal(rigOverKeep(RIG_CAPS_LITE, {species: 11, bytes: 1_000_000}, 24, 4), true);
    assert.equal(rigOverKeep(RIG_CAPS_LITE, {species: 10, bytes: 1_400_000}, 24, 4), false);
    assert.equal(rigOverKeep(RIG_CAPS_LITE, {species: 6, bytes: 1_600_000}, 24, 4), true);
    // The other tiers: the keep count as before (24), with room for 12 more species.
    assert.equal(rigOverKeep(RIG_CAPS, {species: 24, bytes: 5_000_000}, 24, 12), false);
    assert.equal(rigOverKeep(RIG_CAPS, {species: 25, bytes: 5_000_000}, 24, 12), true);
    assert.equal(rigOverKeep(RIG_CAPS, {species: 20, bytes: 6_100_000}, 24, 12), true);
    // What is kept always leaves a later request room.
    for (const [c, room] of [[RIG_CAPS, 12], [RIG_CAPS_LITE, 4]] as const) {
        const kept = {species: Math.min(24, c.species - room), bytes: c.bytes - room * RIG_FILE_BYTES};
        assert.equal(rigOverKeep(c, kept, 24, room), false);
        assert.equal(rigRoom(c, kept), true);
    }
});

test("rig lie retarget (lane SIG5): a clip on the pilot's own lie is carried onto the posed lie, its motion kept", async () => {
    const {retargetRows, RETARGETED_ONTO_POSED_LIE} = await import("@/ark-scene/rig-player");
    const {DataUtils} = await import("three");
    assert.deepEqual([...RETARGETED_ONTO_POSED_LIE], ["roll", "dust_bathe", "wallow"]);
    // 3×4 row-major rigid matrices: a turn about y by `a`, then a move by t.
    const m = (a: number, t: [number, number, number]) => [Math.cos(a), 0, Math.sin(a), t[0], 0, 1, 0, t[1], -Math.sin(a), 0, Math.cos(a), t[2]];
    const mul = (a: number[], b: number[]) => Array.from({length: 12}, (_, k) => {
        const i = Math.floor(k / 4), j = k % 4;
        return a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0);
    });
    const ownLie = m(0.3, [0.1, -0.2, 0.05]);
    const posed = m(-0.5, [0, -0.35, 0.1]);
    const kick = m(0.4, [0, 0.02, 0]);
    // Two bones; rows: 0 the own lie, 1 the posed lie, 2–3 the clip (on the own lie, then kicked from it).
    const rows = [ownLie, posed, ownLie, mul(ownLie, kick)];
    const data = new Uint16Array(rows.length * 2 * 12);
    rows.forEach((row, r) => [0, 1].forEach((b) => row.forEach((v, k) => (data[(r * 2 + b) * 12 + k] = DataUtils.toHalfFloat(v)))));
    const out = retargetRows(data, 2, 0, 1, 2, 2);
    const near = (got: ArrayLike<number>, want: number[], at: number, what: string) => want.forEach((v, k) => assert.ok(Math.abs(got[at + k] - v) < 6e-3, `${what} [${k}] ${got[at + k]} vs ${v}`));
    near(out, posed, 0, "its first frame is the posed lie");
    near(out, posed, 12, "every bone");
    near(out, mul(posed, kick), 24, "its kick is kept, from the posed lie");
});
