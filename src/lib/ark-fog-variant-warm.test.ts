/**
 * PERF 12-05 (mid phone: a follow-cam jump that took the camera under water compiled ~50 programs in one frame, three
 * keying a program on the fog's kind): the scene's parts have their programs made ahead for each fog the scene switches
 * to (`runtime/load.ts` warmFogVariants, the runtime's idle `warmFogs`), then for the fog it has now, so each material
 * is left with the program it draws with. The scene's fog is always given back; each part once; none while under.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {Fog, FogExp2, Group, PerspectiveCamera, Scene} from "three";
import {warmFogVariants} from "@/ark-scene/runtime/load";

test("fog variants: each part compiled for each fog, then for the scene's own, which it keeps", () => {
    const scene = new Scene();
    const own = new Fog(0xffffff, 10, 400);
    const under = new FogExp2(0x2b6f78, 0.058);
    scene.fog = own;
    const parts = Array.from({length: 5}, (_, i) => {
        const part = new Group();
        part.name = `part${i}`;
        scene.add(part);
        return part;
    });
    const calls: Array<[string, string]> = [];
    const renderer = {
        compile: (part: {name: string}, _camera: unknown, target?: unknown) => {
            assert.equal(target, scene, "lights and fog from the scene");
            calls.push([part.name, scene.fog === under ? "under" : scene.fog === own ? "own" : "?"]);
        }
    };
    const done = new WeakSet<Group>();
    const camera = new PerspectiveCamera();
    // (A clock that runs 1 ms a reading: a 2.5 ms budget begins two parts, then stops.)
    let t = 0;
    const clock = () => t++;
    assert.equal(warmFogVariants(renderer, scene, camera, [under], done, 2.5, clock), false);
    assert.equal(scene.fog, own);
    assert.deepEqual(calls, [["part0", "under"], ["part0", "own"], ["part1", "under"], ["part1", "own"]]);
    assert.equal(warmFogVariants(renderer, scene, camera, [under], done, 100), true);
    assert.equal(scene.fog, own);
    assert.equal(calls.length, 10);
    // (Each part once.)
    assert.equal(warmFogVariants(renderer, scene, camera, [under], done, 100), true);
    assert.equal(calls.length, 10);
    // (A part added since: only it.)
    const late = new Group();
    late.name = "late";
    scene.add(late);
    assert.equal(warmFogVariants(renderer, scene, camera, [under], done, 100), true);
    assert.deepEqual(calls.slice(10), [["late", "under"], ["late", "own"]]);
    // (Under water now: nothing, the drawn programs are those.)
    const fresh = new WeakSet<Group>();
    scene.fog = under;
    assert.equal(warmFogVariants(renderer, scene, camera, [under], fresh, 100), false);
    assert.equal(calls.length, 12);
    assert.equal(scene.fog, under);
    // (A compile that throws: the fog is given back all the same.)
    scene.fog = own;
    const throwing = {compile: () => {
        throw new Error("disposed");
    }};
    warmFogVariants(throwing, scene, camera, [under], new WeakSet(), 100);
    assert.equal(scene.fog, own);
    assert.ok(parts.length === 5);
});
