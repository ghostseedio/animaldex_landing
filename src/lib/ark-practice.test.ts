import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {join} from "node:path";
import {keysTilt, stickTilt, tiltInput, RUN_TILT, STICK_RADIUS_PX} from "@/ark-practice/input";
import {BEHAVIOUR_CLIPS, PracticeRoom, practiceRefusal, type PracticeFrame} from "@/ark-practice/room";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {GridTerrain} from "@/lib/ark-control-fixtures";

const FOX = {id: "00000000-0000-4000-8000-0000000000f0", slug: "red-fox", zone: "grassland" as const, area: null};

function room(start = {x: -10, z: -30, yaw: 0}) {
    const lines: string[] = [];
    const r = new PracticeRoom({animal: FOX, start, terrain: new GridTerrain(), now: 0, log: (line) => lines.push(line)});
    return {r, lines};
}

/** Steps the room for `seconds` at 60 fps from `t0` (ms), with one input; the last frame and the clock after. */
function run(r: PracticeRoom, input: ControlInput, seconds: number, t0: number): {frame: PracticeFrame; t: number} {
    let t = t0;
    let frame: PracticeFrame | null = null;
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        t += 1000 / 60;
        frame = r.step(input, 1 / 60, t);
    }
    return {frame: frame!, t};
}

test("practice input: the stick and the keys steer relative to the camera, walking until full tilt", () => {
    assert.deepEqual(stickTilt(0, -STICK_RADIUS_PX), {x: 0, y: 1}, "up on the screen is away from the camera");
    assert.deepEqual(stickTilt(0, -STICK_RADIUS_PX * 3), {x: 0, y: 1}, "clamped at full tilt");
    assert.equal(Math.hypot(stickTilt(30, 30).x, stickTilt(30, 30).y) <= 1, true);
    assert.deepEqual(keysTilt(new Set(["KeyW"])), {x: 0, y: 1});
    const diagonal = keysTilt(new Set(["KeyW", "KeyD"]));
    assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9);
    // Camera looking along +z (yaw 0): up goes +z; right goes −x (the scene's right-handed frame).
    const up = tiltInput({x: 0, y: 1}, 0, false);
    assert.ok(Math.abs(up.dirZ - 1) < 1e-9 && Math.abs(up.dirX) < 1e-9);
    const right = tiltInput({x: 1, y: 0}, 0, false);
    assert.ok(Math.abs(right.dirX + 1) < 1e-9);
    // Camera looking along +x (yaw π/2): up goes +x.
    const east = tiltInput({x: 0, y: 1}, Math.PI / 2, false);
    assert.ok(Math.abs(east.dirX - 1) < 1e-9 && Math.abs(east.dirZ) < 1e-9);
    assert.equal(tiltInput({x: 0, y: 0.05}, 0, false), NO_INPUT, "inside the dead zone: still");
    assert.equal(tiltInput({x: 0, y: 0.5}, 0, false).run, false);
    assert.equal(tiltInput({x: 0, y: RUN_TILT}, 0, false).run, true);
    assert.equal(tiltInput({x: 0, y: 0.5}, 0, true).run, true, "Shift or the Run button");
});

test("practice room: walking and running move it over the real terrain rules, running faster and costing stamina", () => {
    const {r} = room();
    const walk = run(r, {...NO_INPUT, dirZ: 1, amount: 0.6}, 2, 0);
    assert.ok(walk.frame.z > -30 + 0.5, `walked forward: ${walk.frame.z}`);
    assert.ok(walk.frame.moving && walk.frame.grounded);
    const walkSpeed = walk.frame.speed;
    const sprint = run(r, {...NO_INPUT, dirZ: 1, amount: 1, run: true}, 2, walk.t);
    assert.ok(sprint.frame.speed > walkSpeed * 1.3, `ran faster: ${sprint.frame.speed} vs ${walkSpeed}`);
    assert.ok(sprint.frame.stamina < 1, "running costs stamina");
    assert.equal(sprint.frame.corrections, 0, "its own steps pass the pose check");
    const still = run(r, NO_INPUT, 1, sprint.t);
    assert.equal(still.frame.moving, false);
});

test("practice room: a wall stops it as the server's movement would", () => {
    const {r} = room({x: -3, z: 0, yaw: Math.PI / 2});
    const pushed = run(r, {...NO_INPUT, dirX: 1, amount: 1, run: true}, 3, 0);
    assert.ok(pushed.frame.x < 0, `held west of the wall at x = 0: ${pushed.frame.x}`);
});

test("practice room: the behaviours play their clips and nothing else; Hunt and Court are shared mode only", () => {
    const {r, lines} = room();
    const before = run(r, NO_INPUT, 0.2, 0);
    assert.deepEqual(r.press("share", before.t), {kind: "played", behaviour: "share", clips: BEHAVIOUR_CLIPS.share});
    const sharing = run(r, NO_INPUT, 0.5, before.t);
    assert.deepEqual(sharing.frame.clips, BEHAVIOUR_CLIPS.share);
    assert.equal(sharing.frame.behaviour, "share");
    assert.equal(sharing.frame.x, before.frame.x, "a share doesn't move it");
    const after = run(r, NO_INPUT, 3, sharing.t);
    assert.equal(after.frame.clips, null, "it ends by itself");
    // Back off: it steps back the way it came, still facing forward.
    r.press("back_off", after.t);
    const backed = run(r, NO_INPUT, 1, after.t);
    assert.ok(backed.frame.z < after.frame.z - 0.05, `stepped back: ${backed.frame.z} < ${after.frame.z}`);
    assert.ok(Math.abs(backed.frame.yaw - after.frame.yaw) < 1e-6, "still facing the way it was");
    // Steering ends a behaviour.
    r.press("show_food", backed.t);
    const steered = run(r, {...NO_INPUT, dirZ: 1, amount: 0.8}, 0.8, backed.t);
    assert.equal(steered.frame.behaviour, null);
    // Hunt and Court: nothing happens to the animal, and no outcome exists to show.
    const pose = {x: steered.frame.x, z: steered.frame.z};
    assert.deepEqual(r.press("hunt", steered.t), {kind: "shared_only", button: "hunt"});
    assert.deepEqual(r.press("court", steered.t), {kind: "shared_only", button: "court"});
    const later = run(r, NO_INPUT, 0.5, steered.t);
    assert.ok(Math.hypot(later.frame.x - pose.x, later.frame.z - pose.z) < 0.6, "no chase, no strike");
    assert.equal(later.frame.behaviour, null);
    assert.ok(lines.every((line) => line.startsWith("[ark practice]")), "logged to the console only");
    assert.ok(lines.some((line) => /hunt: shared mode only/.test(line)));
});

test("practice room: only animals that walk on land can be steered here", () => {
    assert.equal(practiceRefusal("red-fox"), null);
    assert.equal(practiceRefusal("atlantic-salmon"), "not_on_land");
});

test("practice sends nothing: no network or storage calls in its code, and the page loads it lazily only", () => {
    const dir = join(process.cwd(), "src/ark-practice");
    for (const file of readdirSync(dir)) {
        const source = readFileSync(join(dir, file), "utf8");
        for (const banned of ["fetch(", "WebSocket", "XMLHttpRequest", "sendBeacon", "supabase", "localStorage", "indexedDB"]) assert.equal(source.includes(banned), false, `${file} uses ${banned}`);
    }
    const view = readFileSync(join(process.cwd(), "src/app/[locale]/(composited)/ark/ark-view.tsx"), "utf8");
    assert.equal(/^import [^;]*@\/ark-practice/m.test(view), false, "no static import of practice in the page");
    assert.ok(view.includes('import("@/ark-practice/practice-panel")'), "a dynamic import, after the server's yes");
    const route = readFileSync(join(process.cwd(), "src/app/api/ark/practice/route.ts"), "utf8");
    assert.equal((route.match(/NextResponse\.json\(\{practice[^}]*\}/g) ?? []).length, (route.match(/NextResponse\.json\(/g) ?? []).length, "every answer is {practice} only");
    assert.ok(route.includes('"Cache-Control": "private, no-store"'));
});

test("practice chooser: every one of the reader's animals is listed, steerable first and nearest first, the rest with a reason", async () => {
    const {practiceChoices} = await import("@/ark-practice/practice-panel");
    const a = (id: string, slug: string, name: string) => ({id, model_slug: slug, name, mine: true}) as unknown as import("@/ark-scene/types").ArkAnimal;
    const animals = [a("1", "red-fox", "Far fox"), a("2", "red-fox", "Near fox"), a("3", "atlantic-salmon", "Salmon"), a("4", "domestic-cat", "Town cat"), a("5", "plains-zebra", "Herd zebra"), a("6", "red-fox", "Busy fox")];
    const roster = [
        {id: "1", drawn: true, town: false, busy: false, distance: 80},
        {id: "2", drawn: true, town: false, busy: false, distance: 12},
        {id: "3", drawn: true, town: false, busy: false, distance: 5},
        {id: "4", drawn: true, town: true, busy: false, distance: 3},
        {id: "5", drawn: false, town: false, busy: false, distance: null},
        {id: "6", drawn: true, town: false, busy: true, distance: 1}
    ];
    const rows = practiceChoices(animals, roster, [{id: "7", name: null}]);
    assert.deepEqual(rows.map((r) => r.name).slice(0, 2), ["Near fox", "Far fox"]);
    const why = Object.fromEntries(rows.map((r) => [r.name, r.reason]));
    assert.equal(why["Salmon"], "In the water: coming next");
    assert.equal(why["Town cat"], "Town island: coming next");
    assert.equal(why["Herd zebra"], "Not on screen: move closer");
    assert.equal(why["Busy fox"], "Busy in a scene: try again soon");
    assert.equal(why["One of yours"], "Recovering");
    assert.equal(rows.length, 7, "all of them, none dropped");
    assert.equal(rows.find((r) => r.name === "Herd zebra")!.fly, true, "a tap flies to one off screen");
    // No roster yet (the scene not up): listed, none steerable.
    assert.ok(practiceChoices(animals, null, []).every((r) => r.reason === "Not on screen: move closer" || r.reason === "In the water: coming next"));
});

test("practice Nearby: drawn land animals that aren't the reader's, at most twelve, nearest first, swimmers left out", async () => {
    const {practiceNearbyChoices, NEARBY_MOST} = await import("@/ark-practice/practice-panel");
    const a = (id: string, slug: string, mine = false) => ({id, model_slug: slug, name: `${slug} ${id}`, mine}) as unknown as import("@/ark-scene/types").ArkAnimal;
    const all = [a("m", "red-fox", true), a("s", "atlantic-salmon"), ...Array.from({length: 20}, (_, i) => a(`z${i}`, "plains-zebra"))];
    const nearby = all.map((x, i) => ({id: x.id, drawn: true, town: false, busy: i === 5, distance: 100 - i}));
    const rows = practiceNearbyChoices(all, nearby);
    assert.equal(rows.length, NEARBY_MOST);
    assert.ok(rows.every((r) => !r.id.startsWith("m") && r.id !== "s"), "not the reader's, no swimmers");
    assert.equal(rows[0].reason, null);
    assert.ok(rows.slice(0, -1).every((r, i) => r.reason !== null || rows[i + 1].reason !== null || (r.distance ?? 0) <= (rows[i + 1].distance ?? 0)), "steerable nearest first");
});
