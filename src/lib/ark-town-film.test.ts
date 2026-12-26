/**
 * TOWN-FILM: an order's replay plays as a film in the town too (`replay-order/entry.ts` playTown, `islands/town/film.ts`).
 * Over four real recordings with made-up ids (`ark-town-film-fixtures.ts`: one on the wild island, three in the town):
 *   - which way a file plays: on the wild island, in the town, or as words;
 *   - where its animals are drawn: the file's own places, moved by where the town stands in the world, and on its ground;
 *   - what is built round them: the zoo's right plot open, their piece of the town, each chunk of it as the whole town's;
 *   - the room or the cage an animal was recorded in is the one drawn;
 *   - the camera: near, low, never in a wall, nothing between it and the animal; still pictures with calm motion;
 *   - a bird that eats is seen to peck;
 *   - what the website tells the page about the zoo, and a page that is not told.
 */

import {TOWN_FILM_FILES} from "@/lib/ark-town-film-fixtures"; // (First: it pins the town's layout.)
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import test from "node:test";
import {gunzipSync} from "node:zlib";
import {readOrderReplayAnswer} from "@/ark-scene/replay-order/answer";
import {drawnPoseAt, planOrderReplay, type DecodedOrderReplay, type OrderReplayPlan} from "@/ark-scene/replay-order/plan";
import {peckDepth, peckOf, TIP_MOST} from "@/ark-scene/replay-order/pecks";
import {planInWorld, recordedWay, replayShow} from "@/ark-scene/replay-order/town";
import {leavesBefore, lineMeets, sideOn, standsIn, stillParts, stillView, TOWN_POLAR, townBearings, townDistance, townEye} from "@/ark-scene/replay-order/town-camera";
import {decodeReplay, readReplayFile} from "@/ark-control/order-recorder";
import {standLift} from "@/ark-scene/grounding/stand";
import type {Geo} from "@/ark-scene/islands/town/render/kit";
import {replayFacts} from "@/lib/ark-order-replay-ids";

const town = async () => ({
    ...(await import("@/ark-scene/islands")),
    ...(await import("@/ark-scene/islands/town/areas")),
    ...(await import("@/ark-scene/islands/town/chunks")),
    ...(await import("@/ark-scene/islands/town/colliders")),
    ...(await import("@/ark-scene/islands/town/containers")),
    ...(await import("@/ark-scene/islands/town/film-home")),
    ...(await import("@/ark-scene/islands/town/film-plan")),
    ...(await import("@/ark-scene/islands/town/ground")),
    ...(await import("@/ark-scene/islands/town/home-rooms")),
    ...(await import("@/ark-scene/islands/town/piece")),
    ...(await import("@/ark-scene/islands/town/placement")),
    ...(await import("@/ark-scene/islands/town/plan")),
    ...(await import("@/ark-scene/islands/town/render/index")),
    ...(await import("@/ark-scene/islands/town/tanks"))
});

type Name = keyof typeof TOWN_FILM_FILES;
const NAMES = Object.keys(TOWN_FILM_FILES) as Name[];
const IN_TOWN: Name[] = ["fox", "meerkat", "dove"];
const shaOf = (name: Name) => createHash("sha256").update(Buffer.from(TOWN_FILM_FILES[name], "base64")).digest("hex");
const rawOf = (name: Name) => JSON.parse(gunzipSync(Buffer.from(TOWN_FILM_FILES[name], "base64")).toString("utf8")) as Record<string, unknown>;
const planOf = (name: Name): OrderReplayPlan => planOrderReplay(decodeReplay(rawOf(name) as never) as DecodedOrderReplay);
const near = (a: number, b: number, by: number) => Math.abs(a - b) <= by;

test("a file plays on the island it was recorded on; as words without WebGL, when asked for, or from an island not known", () => {
    assert.deepEqual(NAMES.map((name) => [name, replayShow(rawOf(name).island, {webgl: true, view: null})]), [["kite", "wild"], ["fox", "town"], ["meerkat", "town"], ["dove", "town"]]);
    for (const island of ["wild", "town"]) {
        assert.equal(replayShow(island, {webgl: false}), "words");
        assert.equal(replayShow(island, {webgl: true, view: "text"}), "words");
    }
    for (const island of ["moon", "", null, undefined, 3]) assert.equal(replayShow(island, {webgl: true}), "words");
});

test("the four recordings are the scene's own files, with nobody's ids", async () => {
    for (const name of NAMES) {
        const read = await readReplayFile(Buffer.from(TOWN_FILM_FILES[name], "base64"), shaOf(name));
        assert.ok(read.ok, name);
        assert.match(String(rawOf(name).animal), /^00000000-0000-4000-8000-0000000000f\d$/);
    }
});

test("a town file's animals are drawn where it has them, moved by where the town stands; a wild one's stay", async () => {
    const {townWorldOrigin, townHeight} = await town();
    const origin = townWorldOrigin();
    assert.deepEqual({x: origin.x, z: origin.z}, {x: 898, z: -372});
    for (const name of IN_TOWN) {
        const recorded = planOf(name);
        const drawn = planInWorld(recorded, origin);
        assert.equal(drawn.subject, drawn.drawn[0], `${name}: the subject is the first drawn`);
        assert.equal(drawn.subject.poses.length, recorded.subject.poses.length);
        for (let play = 0; play <= recorded.duration; play += 250) {
            const a = drawnPoseAt(recorded, recorded.subject, play)!;
            const b = drawnPoseAt(drawn, drawn.subject, play)!;
            assert.ok(near(b.x - a.x, 898, 1e-6) && near(b.z - a.z, -372, 1e-6), `${name} at ${play}`);
            assert.deepEqual([b.y, b.yaw, b.clip, b.mode], [a.y, a.yaw, a.clip, a.mode]);
            // (The town's own frame it is: its feet are on the town's ground there, nowhere under it or in the air.)
            assert.ok(near(a.y, townHeight(a.x, a.z), 0.12), `${name} at ${play}: ${a.y} over ground ${townHeight(a.x, a.z)}`);
        }
        // (The file's own plan is left as it was.)
        assert.deepEqual(recorded.subject.poses, planOf(name).subject.poses);
    }
    const kite = planOf("kite");
    assert.equal(planInWorld(kite, {x: 0, z: 0}), kite);
    // Where they are, from the recordings themselves.
    const at = (name: Name, play: number) => {
        const p = drawnPoseAt(planOf(name), planOf(name).subject, play)!;
        return [p.x, p.z].map((v) => Math.round(v * 10) / 10);
    };
    assert.deepEqual([at("fox", 0), at("fox", 1e9)], [[-26.8, -50.8], [-31.8, -65.7]]);
    assert.deepEqual([at("meerkat", 0), at("meerkat", 1e9)], [[-346.2, -33.8], [-351.3, -35.9]]);
    assert.deepEqual([at("dove", 0), at("dove", 1e9)], [[273.2, 21.2], [273.2, 21.2]]);
    assert.deepEqual(at("kite", 0), [0, 285.8]);
});

test("the way is read from the file's own columns, before the scene's code is in: the recorded places, thinned", () => {
    for (const name of NAMES) {
        const poses = planOf(name).subject.poses;
        const way = recordedWay(rawOf(name));
        const [first, last] = [poses[0], poses[poses.length - 1]];
        assert.deepEqual(way[0], {x: first.x, y: first.y, z: first.z}, name);
        assert.ok(near(way[way.length - 1].x, last.x, 1e-9) && near(way[way.length - 1].z, last.z, 1e-9), name);
        for (const p of poses) assert.ok(way.some((q) => Math.hypot(q.x - p.x, q.z - p.z) <= 2.5), `${name}: a pose off its way`);
        assert.ok(way.length <= 30, `${name}: ${way.length} points`);
    }
    // Everyone else in it, and the animal an order was aimed at (it has no track of its own).
    const raw = rawOf("dove");
    const more = recordedWay({...raw, cast: [{animal: "x", slug: "x", track: {t: [0], x: [1000], y: [200], z: [-500]}}, {track: null}, null], target: {animal: "y", x: 7, z: 8}});
    assert.deepEqual(more.slice(-2), [{x: 7, y: more[0].y, z: 8}, {x: 10, y: 2, z: -5}]);
    for (const bad of [{}, {track: null}, {track: {x: [1], y: [1, 2], z: [1]}}, {track: {x: ["a"], y: [1], z: [1]}}]) assert.deepEqual(recordedWay(bad), []);
});

test("the zoo's plot an animal was recorded in is open, told or not; nobody opens one from the street", async () => {
    const {launchEnclosures, openPlotAt, townFilmZoo} = await town();
    const way = recordedWay(rawOf("meerkat"));
    const told = [...launchEnclosures().filter((id) => id !== "reptile_house-1"), "small_mammals-4", "zoo_dome-1"];
    const plots = townFilmZoo({path: way, zoo: told});
    assert.deepEqual([...plots].sort(), [...told].sort(), "told: as it is told");
    const alone = townFilmZoo({path: way});
    for (const open of [plots, alone, townFilmZoo({path: way, zoo: ["no such plot", "aviaries-1"]})]) assert.equal(openPlotAt(open, way[0].x, way[0].z)?.type, "small_mammals");
    assert.deepEqual(alone.filter((id) => !launchEnclosures().includes(id)), ["small_mammals-4"], "not told: the launch set and that one more");
    for (const name of ["fox", "dove"] as const) assert.deepEqual(townFilmZoo({path: recordedWay(rawOf(name))}), launchEnclosures());
});

test("the piece holds everything within the camera's reach and is a part of the town only; it grows with an animal's height", async () => {
    const {FILM_REACH, FILM_REACH_MOST, TOWN_CHUNK_COUNT, townChunksNear, townFilmPlan, townFilmReach, townHeight} = await town();
    for (const name of IN_TOWN) {
        const way = recordedWay(rawOf(name));
        const {piece} = townFilmPlan({path: way});
        for (const key of townChunksNear(way, FILM_REACH)) assert.ok(piece.includes(key), `${name}: chunk ${key}`);
        assert.ok(piece.length < TOWN_CHUNK_COUNT / 5, `${name}: ${piece.length} of ${TOWN_CHUNK_COUNT}`);
        assert.deepEqual(piece, [...piece].sort((a, b) => a - b));
    }
    const roof = (up: number) => townFilmReach([{x: 20.8, y: townHeight(20.8, -71.7) + up, z: -71.7}]);
    assert.equal(roof(0), FILM_REACH);
    assert.ok(roof(16) > FILM_REACH + 40 && roof(16) < FILM_REACH_MOST);
    assert.equal(roof(80), FILM_REACH_MOST);
});

/** What a drawn part holds, whatever the order its triangles are in: how many, and the sum of each column. */
function holds(geo: Geo): string {
    let [x, y, z, c] = [0, 0, 0, 0];
    for (let i = 0; i < geo.pos.length; i += 3) {
        x += geo.pos[i];
        y += geo.pos[i + 1];
        z += geo.pos[i + 2];
    }
    for (const v of geo.col) c += v;
    return [geo.pos.length / 9, x, y, z, c].map((v) => v.toFixed(2).replace(/^-0\.00$/, "0.00")).join(" ");
}

test("each chunk of the piece is the whole town's own, part for part, and so are its walls and fences", async () => {
    const {setTownPiece, townBuildData, townColliderList, townFilmPlan} = await town();
    const film = {path: [...recordedWay(rawOf("fox")), ...recordedWay(rawOf("meerkat"))]};
    const {zoo, piece} = townFilmPlan(film);
    const origin = {x: 0, z: 0};
    const parts = (b: ReturnType<typeof townBuildData>) => {
        const out = new Map<string, string>();
        const add = (what: string, chunks: ReadonlyMap<number, unknown>) =>
            chunks.forEach((chunk, key) => {
                if (!piece.includes(key)) return;
                for (const [part, geo] of Object.entries(chunk as Record<string, Geo | unknown[]>)) if (!Array.isArray(geo) && geo?.pos?.length) out.set(`${what} ${key} ${part}`, holds(geo));
                    else if (Array.isArray(geo)) out.set(`${what} ${key} ${part}`, String(geo.length));
            });
        add("scenery", b.scenery.chunks);
        add("buildings", b.perChunk);
        add("zoo", b.zoo.chunks);
        return out;
    };
    try {
        setTownPiece(piece);
        const small = parts(townBuildData(zoo));
        const smallWalls = townColliderList(zoo, origin);
        setTownPiece(null);
        // (The same plots named the other way round: the town remembers its solids by the list, and these are to be made anew.)
        const same = [...zoo].reverse();
        const whole = parts(townBuildData(same));
        const wholeWalls = townColliderList(same, origin);
        assert.ok(small.size > 100, `${small.size} parts`);
        assert.deepEqual(new Map([...small].sort()), new Map([...whole].sort()));
        // (What stands solid: nothing the town has not, and all of it round the way; at the piece's edge a plot or a field whose middle
        // lies outside is left out whole.)
        const told = (c: (typeof smallWalls)[number]) => `${c.id} ${c.kind} ${c.cx.toFixed(3)} ${c.cz.toFixed(3)} ${c.y0.toFixed(3)} ${c.y1.toFixed(3)}`;
        const [ours, all] = [new Set(smallWalls.map(told)), new Set(wholeWalls.map(told))];
        for (const c of ours) assert.ok(all.has(c), `${c} is not the town's`);
        const round = wholeWalls.filter((c) => film.path.some((p) => Math.hypot(c.cx - p.x, c.cz - p.z) - c.reach < 55));
        assert.ok(round.length > 100, `${round.length} solids`);
        for (const c of round) assert.ok(ours.has(told(c)), `${told(c)} is missing`);
    } finally {
        setTownPiece(null);
    }
});

test("an animal recorded in a room, a flat, a cage or a tank has that very one drawn; one outdoors has none", async () => {
    const {gardenRoomOf, homeSites, placeTownAnimals, resolveContainer, townHomeAt, townHouseholds, towerApartments, forgetTownPlacements} = await town();
    const households = townHouseholds();
    const sites = homeSites(households);
    let seen = 0;
    for (const home of households) {
        const site = sites.get(home.id);
        if (!site) continue;
        for (const d of [site.displays.tank, site.displays.cage, site.displays.vivarium]) {
            // (Two flats without a balcony share a patio, their displays in one place: either is that display.)
            const named = townHomeAt({x: d.x, y: d.floor + 0.02, z: d.z});
            const found = resolveContainer(named?.container);
            assert.ok(named?.area === "house" && found?.kind === "display", d.id);
            assert.deepEqual([found.display.form, found.display.x, found.display.z, found.display.floor], [d.form, d.x, d.z, d.floor]);
            seen++;
        }
        const room = gardenRoomOf(site, home.kind);
        if (room) assert.deepEqual(townHomeAt({x: room.free.x, y: room.floor, z: room.free.z}), {area: "house", container: room.id});
        // (Beside it, on the grass, it is outdoors.)
        if (site.pond) assert.notEqual(townHomeAt({x: site.pond.x + site.pond.w, y: site.displays.pond!.floor, z: site.pond.z + site.pond.d})?.container, site.displays.pond!.id);
    }
    assert.ok(seen > 300, `${seen} displays`);
    for (const flat of towerApartments().slice(0, 40)) assert.deepEqual(townHomeAt({x: flat.free.x, y: flat.floor, z: flat.free.z}), {area: "house", container: flat.id});
    for (const name of IN_TOWN) assert.equal(townHomeAt(recordedWay(rawOf(name))[0]), null, name);
    // The scene's own placement puts an animal so named into it (`islands/scene.ts` draws the rooms and displays of these).
    const flat = towerApartments()[3];
    const cage = [...sites.values()].find((s) => s?.kind === "garden_room")!.displays.cage;
    const animal = (id: string, slug: string, at: {x: number; y: number; z: number}) => ({id, species_profile_id: id, name: "", scientific_name: null, model_slug: slug, zone: "grassland", arrived_at: "", brought_by: {label: "", named: false}, mine: false, island: "town", ...townHomeAt(at)}) as never;
    forgetTownPlacements();
    const placed = placeTownAnimals([animal("00000000-0000-4000-8000-0000000000f8", "domestic-cat", {x: flat.free.x, y: flat.floor, z: flat.free.z}), animal("00000000-0000-4000-8000-0000000000f9", "canary", {x: cage.x, y: cage.floor, z: cage.z})]);
    forgetTownPlacements();
    assert.equal(placed.town.get("00000000-0000-4000-8000-0000000000f8")?.room?.room.id, flat.id);
    assert.equal(placed.town.get("00000000-0000-4000-8000-0000000000f9")?.display?.id, cage.id);
    assert.ok(resolveContainer(flat.id) && resolveContainer(cage.id));
});

/** The camera's view of a town sample: its animal's way, size and what stands around it. */
async function wayOf(name: Name) {
    const {carsAndCrowns, openPlotAt, plotPlants, setTownPiece, townColliderList, townFilmPlan, townHeight} = await town();
    const sizes: Partial<Record<Name, [number, number]>> = {fox: [0.7, 0.4], meerkat: [0.29, 0.316], dove: [0.21, 0.12]};
    const plan = planOf(name);
    const {zoo, piece} = townFilmPlan({path: recordedWay(rawOf(name))});
    setTownPiece(piece);
    const solids = [...townColliderList(zoo, {x: 0, z: 0}), ...carsAndCrowns(recordedWay(rawOf(name)), zoo, plan.t0, {x: 0, z: 0})];
    setTownPiece(null);
    const [length, height] = sizes[name]!;
    const at = (play: number) => drawnPoseAt(plan, plan.subject, play)!;
    const plants = plotPlants([openPlotAt(zoo, at(0).x, at(0).z)], {x: 0, z: 0});
    return {at, duration: plan.duration, cutAt: plan.cut?.from ?? null, length, height, distance: townDistance(length, height, 0.8, name !== "dove"), aspect: 0.8, solids, plants, heightAt: townHeight};
}

test("the camera: near and low, never in a wall, and nothing between it and the animal, over each whole film", async () => {
    for (const name of IN_TOWN) {
        const way = await wayOf(name);
        const {at, length, height, distance, solids, plants, heightAt} = way;
        assert.ok(distance > length * 1.5 && distance < length * 6, `${name}: ${distance} m off`);
        const bearing = townBearings(way);
        let hidden = 0;
        assert.deepEqual([0, 0.5, 1].map((k) => townBearings(way)(way.duration * k)), [0, 0.5, 1].map((k) => bearing(way.duration * k)), "the same file, the same camera");
        let before: number | null = null;
        for (let play = 0; play <= way.duration; play += 100) {
            const p = at(play);
            const eye = townEye(p, bearing(play), distance, heightAt);
            assert.ok(Math.hypot(eye.x - p.x, eye.z - p.z) < distance * 1.001 && eye.y - p.y < distance * 0.5 + 0.3, `${name} at ${play}: near and low`);
            assert.ok(eye.y > heightAt(eye.x, eye.z) + 0.02, `${name} at ${play}: over the ground`);
            const inIt = solids.find((c) => standsIn(c, eye, 0.02));
            assert.equal(inIt, undefined, `${name} at ${play}: the camera in ${inIt?.id}`);
            const middle = {x: p.x, y: p.y + height * 0.5, z: p.z};
            const between = solids.find((c) => !standsIn(c, middle, 0) && lineMeets(c, eye, middle));
            assert.equal(between, undefined, `${name} at ${play}: ${between?.id} is in the way`);
            if (leavesBefore(plants, eye, p, length, height)) hidden += 100;
            // (It turns with it, never jumps, but where the film cuts.)
            const turn = before === null || (way.cutAt !== null && play > way.cutAt && play - 100 <= way.cutAt) ? 0 : Math.abs(Math.atan2(Math.sin(bearing(play) - before), Math.cos(bearing(play) - before)));
            assert.ok(turn < 0.2, `${name} at ${play}: turned ${turn}`);
            before = bearing(play);
        }
        // (A clump of grass may brush past it, no more; and it is not left with its back to us.)
        assert.ok(hidden <= 300, `${name}: ${hidden} ms behind leaves`);
        assert.ok(sideOn(bearing(way.duration) - at(way.duration).yaw) > 0.4, `${name}: from behind at its end`);
    }
});

test("with calm motion a long way is a few still pictures, the animal in each of them all along; a short one is one", async () => {
    for (const name of IN_TOWN) {
        const way = await wayOf(name);
        const {at, length, height, duration, cutAt, solids, heightAt} = way;
        const parts = stillParts(at, duration, cutAt, length * 4);
        assert.equal(parts[0].from, 0);
        assert.ok(name === "dove" ? parts.length === 1 && parts[0].span === 0 : parts.length > 1 && parts.length <= 8, `${name}: ${parts.length} pictures`);
        parts.forEach((part, i) => {
            assert.equal(parts[i + 1]?.from ?? duration + 1, i < parts.length - 1 ? part.to + 100 : duration + 1);
            assert.ok(part.span <= length * 4 || part.to - part.from <= 2500, `${name}: ${part.span} m across`);
            if (i < parts.length - 1 && part.to !== cutAt && part.to + 100 <= (cutAt ?? Infinity)) assert.ok(part.to - part.from >= 2400, `${name}: a picture of ${part.to - part.from} ms`);
            const {distance, azimuth, polar} = stillView(way, part);
            const eye = townEye(part, azimuth, distance, heightAt, polar);
            assert.equal(solids.find((c) => standsIn(c, eye, 0.02))?.id, undefined, `${name}: the camera stands free`);
            for (let play = part.from; play <= part.to; play += 100) {
                const p = at(play);
                // (Across the picture: the turn from its middle, against half its width.)
                const turn = Math.atan2(p.x - eye.x, p.z - eye.z) - Math.atan2(part.x - eye.x, part.z - eye.z);
                const across = Math.abs(Math.tan(Math.atan2(Math.sin(turn), Math.cos(turn)))) / (Math.tan((19 * Math.PI) / 180) * way.aspect);
                assert.ok(across < 0.9, `${name} at ${play}: ${across.toFixed(2)} of the way to the picture's edge`);
                const middle = {x: p.x, y: p.y + height * 0.5, z: p.z};
                const between = solids.find((c) => !standsIn(c, middle, 0) && lineMeets(c, eye, middle));
                assert.equal(between, undefined, `${name} at ${play}: ${between?.id} is in the way`);
            }
        });
        // (With the camera free it is one way, or the two sides of the file's cut.)
        assert.equal(stillParts(at, duration, cutAt, Infinity).length, cutAt === null ? 1 : 2);
    }
});

test("the camera knows a zoo plot's toys and climbing posts, which stop no walker", async () => {
    const {launchEnclosures, plotThings, townColliderList, townHeight, zooLayout} = await town();
    const plots = zooLayout(launchEnclosures()).enclosures;
    const house = plots.find((e) => e.type === "primate_house" && e.enrichment.some((i) => i.what === "climbing_frame"))!;
    const frame = house.enrichment.find((i) => i.what === "climbing_frame")!.at;
    const things = plotThings([null, house, house], {x: 100, z: 0});
    const legs = things.filter((c) => Math.abs(Math.abs(c.cx - 100 - frame.x) - 0.9) < 0.05 && Math.abs(Math.abs(c.cz - frame.z) - 0.9) < 0.05);
    assert.equal(legs.length, 4, "its four legs, once");
    for (const c of legs) assert.ok(c.reach < 0.12 && near(c.y0, townHeight(frame.x, frame.z), 0.01) && near(c.y1 - c.y0, 3, 0.01));
    assert.ok(things.filter((c) => c.y1 - c.y0 > 4).length >= 6, "the hall's own climbing frame");
    const walls = townColliderList(launchEnclosures(), {x: 100, z: 0});
    assert.ok(!walls.some((c) => legs.some((l) => Math.hypot(c.cx - l.cx, c.cz - l.cz) < 0.05 && c.reach < 0.2)), "(no collider of the town's stands there)");
    assert.deepEqual(plotThings([null], {x: 0, z: 0}), []);
});

test("a bird that eats is seen to peck: its bill goes to the ground again and again, and it ends as it stood", () => {
    const {beats, duration} = planOf("dove");
    assert.deepEqual(beats.map((b) => b.beat), ["acts", "settle"]);
    const length = beats[1].play - beats[0].play;
    assert.ok(length > 4500 && beats[1].play < duration);
    const deep = Array.from({length: Math.ceil(length / 10) + 1}, (_, i) => peckDepth(i * 10, length));
    const touches = deep.filter((d, i) => d === 1 && deep[i - 1] < 1).length;
    assert.ok(touches >= 6, `${touches} pecks in ${length} ms`);
    assert.ok(deep.every((d) => d >= 0 && d <= 1));
    for (let i = 1; i < deep.length; i++) assert.ok(Math.abs(deep[i] - deep[i - 1]) < 0.16, `no leap at ${i * 10} ms`);
    // (Its neck bends first; it looks up between bouts, and is up when the meal is over.)
    assert.ok(deep.slice(0, 40).every((d) => d === 0) && deep.slice(-10).every((d) => d === 0));
    assert.ok(deep.slice(60, -60).filter((d) => d === 0).length >= 50);
    // A meal too short for a peck has none, one of any length none unfinished.
    for (let ms = 0; ms <= 700; ms += 10) assert.equal(peckDepth(ms, 700), 0);
    for (let whole = 500; whole < 6000; whole += 70) assert.equal(peckDepth(whole, whole), 0, `${whole} ms`);
});

test("only a bird whose own clip leaves its bill in the air is bent over, as far as it needs", async () => {
    const {BufferAttribute, BufferGeometry, DataUtils} = await import("three");
    const {clipPlayed, mouthTip} = await import("@/ark-scene/mouth-reach");
    // A bird of two bones (body, head), its feet at 0, its bill 0.6 up and 0.5 ahead; its head turns about its neck, 0.4 up.
    const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([0, -0.1, 0, 0, 0.5, 0.5, 0, 0.3, -0.5]), 3));
    const row = (nod: number) => {
        const [c, s] = [Math.cos(nod), Math.sin(nod)];
        return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, c, -s, 0.3 - 0.3 * c, 0, s, c, -0.3 * s];
    };
    const rigOf = (clips: Record<string, number[]>) => {
        const rows: number[][] = [];
        const at = Object.fromEntries(Object.entries(clips).map(([name, nods]) => {
            const row0 = rows.length;
            for (const nod of nods) rows.push(row(nod));
            return [name, {name, row: row0, rows: nods.length, seconds: 1, loop: true}];
        }));
        return {geometry, bones: 2, clips: at, look: {head: 1}, data: Uint16Array.from(rows.flat(), (v) => DataUtils.toHalfFloat(v))} as never;
    };
    const eat = ["eat", "graze", "peck"];
    const stands = Math.atan2(0.6, 0.5);
    const none = rigOf({idle: [0, 0]});
    assert.equal(clipPlayed(none, eat), null);
    assert.ok(near(mouthTip(none, eat)!, stands, 1e-3), "no eating clip: from how it stands");
    const short = rigOf({idle: [0, 0], graze: [0, 0.5, 0.2]});
    assert.equal(clipPlayed(short, eat), "graze");
    const nod = {up: 0.4 + Math.cos(0.5) * 0.2 - Math.sin(0.5) * 0.5, ahead: Math.sin(0.5) * 0.2 + Math.cos(0.5) * 0.5};
    assert.ok(near(mouthTip(short, eat)!, Math.atan2(nod.up, nod.ahead), 2e-3), "from the lowest of its clip");
    assert.ok(mouthTip(rigOf({idle: [0], graze: [0, 1.1]}), eat)! < 0.2, "a clip that brings it down");
    assert.equal(mouthTip({...(none as object), look: null} as never, eat), null);

    assert.equal(peckOf(null), null, "not known yet");
    assert.equal(peckOf(0.05), null, "its own clip pecks");
    assert.equal(peckOf(1.3), null, "a flamingo stands too tall");
    const dove = peckOf(0.7)!;
    const crow = peckOf(0.9)!;
    assert.ok(dove.tip === TIP_MOST && dove.look < 0.1 && crow.tip === TIP_MOST && crow.look > 0.5);
    assert.ok(peckOf(0.4)!.tip < 0.3 && peckOf(0.4)!.look === 0);
});

test("the camera knows where a plot's grass, ferns and reeds are drawn, and those by the ponds", async () => {
    const {launchEnclosures, plotPlants, townHeight, zooLayout, zooSpotsOf} = await town();
    const {dressPaddock} = await import("@/ark-scene/islands/town/render/zoo-habitat");
    const {Geo: Drawn} = await import("@/ark-scene/islands/town/render/kit");
    const plots = zooLayout(launchEnclosures()).enclosures;
    const none = plotPlants([null], {x: 0, z: 0});
    assert.ok(none.length > 50, `${none.length} clumps of reeds by the ponds`);
    for (const type of ["small_mammals", "bears_wolves", "primate_house"] as const) {
        const e = plots.find((p) => p.type === type && !p.shared)!;
        const plants = plotPlants([e, e], {x: 100, z: 0}).slice(0, -none.length);
        assert.ok(plants.length > 30, `${type}: ${plants.length}`);
        const reach = Math.hypot(e.slot.at.w, e.slot.at.d) / 2 + 1;
        for (const g of plants) {
            assert.ok(Math.hypot(g.x - 100 - e.slot.at.x, g.z - e.slot.at.z) < reach && g.r > 0.03 && g.r < 1.5, `${type}: in its plot`);
            const over = g.top - townHeight(g.x - 100, g.z);
            assert.ok(over > 0.05 && over < 4, `${type}: ${over} m tall`);
        }
        if (type !== "small_mammals") continue;
        // The very blades the town draws there: each clump has its triangles round it, up to its top.
        const solid = new Drawn();
        const drawn = dressPaddock(e, zooSpotsOf(e), solid, new Drawn(), townHeight)!.grown;
        assert.ok(drawn.length > 20 && drawn.every((g) => plants.some((p) => near(p.x - 100, g.x, 1e-9) && near(p.z, g.z, 1e-9) && near(p.top, g.top, 1e-9))));
        const xyz = solid.toGeometry().getAttribute("position");
        for (const g of drawn.slice(0, 20)) {
            let tall = -Infinity;
            for (let i = 0; i < xyz.count; i++) if (Math.hypot(xyz.getX(i) - g.x, xyz.getZ(i) - g.z) < g.r * 2.2) tall = Math.max(tall, xyz.getY(i));
            assert.ok(tall > g.top - 0.15, `a clump at ${g.x.toFixed(1)}, ${g.z.toFixed(1)}`);
        }
    }
});

test("on a room's floor the camera looks at the animal, not at the lawn under the house: its middle goes up with the drawn body, with no jump", () => {
    // (Order 198, 26 Dec: a gecko of 7 cm on a floor 15 cm over the lawn was not in its own film.)
    assert.ok(Math.abs(standLift(2.75, 2.6) - 0.15) < 1e-9 && Math.abs(standLift(2.6, 2.75) + 0.15) < 1e-9);
    assert.equal(standLift(2.62, 2.6), 0, "the ground's own steps move nothing");
    let before = 0;
    for (let up = 0; up <= 0.2; up += 0.001) {
        const lift = standLift(up, 0);
        assert.ok(lift >= before && lift <= up + 1e-9 && lift - before < 0.004, `${up.toFixed(3)}: ${lift}`);
        before = lift;
    }
});

test("the camera's parts: a line meets what stands in it and no more; an animal is best seen from its side", () => {
    const circle = {id: "a", kind: "trunk", gap: 0, shape: "circle", cx: 0, cz: 0, r: 1, reach: 1, y0: 0, y1: 2} as never;
    const eye = {x: -5, y: 1, z: 0};
    assert.equal(lineMeets(circle, eye, {x: 5, y: 1, z: 0}), true);
    assert.equal(lineMeets(circle, eye, {x: 5, y: 1, z: 3}), false, "past its side");
    assert.equal(lineMeets(circle, eye, {x: -2, y: 1, z: 0}), false, "short of it");
    assert.equal(lineMeets(circle, {x: -5, y: 3, z: 0}, {x: 5, y: 3, z: 0}), false, "over it");
    assert.equal(standsIn(circle, {x: 0.5, y: 1, z: 0}, 0), true);
    assert.equal(standsIn(circle, {x: 1.2, y: 1, z: 0}, 0), false);
    assert.equal(standsIn(circle, {x: 1.2, y: 1, z: 0}, 0.3), true);
    // (A clump of leaves counts where it is before the middle of the body: not under the line, beside it, behind it or behind the camera.)
    const body = {x: 0, y: 0, z: 0};
    const leaves = (x: number, z: number, top: number) => leavesBefore([{x, z, r: 0.1, top}], {x: -2, y: 0.5, z: 0}, body, 0.3, 0.3);
    assert.deepEqual([leaves(-1, 0, 0.5), leaves(-1, 0, 0.3), leaves(-1, 0.3, 0.5), leaves(0.3, 0, 0.5), leaves(-2.3, 0, 1), leaves(-2.05, 0, 1)], [1, 0, 0, 0, 0, 1]);
    assert.ok(sideOn(Math.PI / 2) > sideOn(0) && sideOn(0) > sideOn(Math.PI));
    // (On open ground, a little over its feet and looking a few degrees down.)
    const low = townEye({x: 0, y: 2, z: 0}, 0, 2, () => 2);
    assert.ok(near(low.z, 2 * Math.sin(TOWN_POLAR), 1e-9) && low.y > 2 && low.y < 3);
});

test("the website tells the page the zoo's open plots; anything else in their place is left out, and none is fine", () => {
    const answer = (world: Record<string, unknown>) => readOrderReplayAnswer({ok: true, order: {}, replay: {status: "ready", body: "x", sha256: "y"}, world, roster: []});
    const zooOf = (world: Record<string, unknown>) => {
        const a = answer(world);
        assert.ok(a?.ok);
        return a.world.zoo;
    };
    assert.deepEqual(zooOf({wild: "v3", zoo: ["small_mammals-4", "zoo_dome-1"]}), ["small_mammals-4", "zoo_dome-1"]);
    assert.deepEqual(zooOf({zoo: ["aviaries-1", 3, null, "<b>", "", "x".repeat(90), {}]}), ["aviaries-1"]);
    assert.equal(zooOf({zoo: Array.from({length: 999}, (_, i) => `aviaries-${i}`)})?.length, 200);
    for (const zoo of [undefined, null, [], "aviaries-1", {0: "aviaries-1"}]) assert.equal(zooOf({zoo}), undefined);
    // It is told of a town file only, whose animals' ids it reads after the file's hash.
    assert.deepEqual(NAMES.map((name) => replayFacts(TOWN_FILM_FILES[name], shaOf(name)).town), [false, true, true, true]);
    assert.deepEqual(replayFacts(TOWN_FILM_FILES.dove, shaOf("dove")).ids, [rawOf("dove").animal]);
    assert.deepEqual(replayFacts(TOWN_FILM_FILES.dove, shaOf("fox")), {ids: [], town: false});
});
