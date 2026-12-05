/**
 * PERF 12-05 (follow-cam dive, mid phone: the cutaway's clipped ground and foliage compiled again in the frame): three's
 * `compile` keys a program on the clipping state the last draw left. `compileClipping` compiles what clips alike
 * together, the renderer first left in that state by an empty draw of its own, whose frame count is given back.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Plane, Scene, type Material, type Object3D} from "three";
import {clipKeyOf, compileClipping, type ClipCompileRenderer} from "@/ark-scene/runtime/load";

function fakeRenderer(local = true) {
    const log: string[] = [];
    let target: unknown = "composer";
    const renderer = {
        localClippingEnabled: local,
        info: {render: {frame: 7, calls: 3, triangles: 9, points: 0, lines: 0}},
        getRenderTarget: () => target,
        setRenderTarget: (next: unknown) => {
            target = next;
        },
        render: (scene: Object3D) => {
            // A draw sets the clipping state (and counts as a frame, as three's does).
            const material = (scene.children[0] as Mesh).material as Material;
            log.push(`prime:${clipKeyOf(material, true) || "none"}@${target === "composer" ? "composer" : "own"}`);
            renderer.info.render.frame++;
            renderer.info.render.calls++;
        },
        compile: (part: Object3D) => {
            log.push(`compile:${part.name}@${target === "composer" ? "composer" : "own"}`);
            const out = new Set<object>();
            part.traverse((child) => {
                if ((child as Mesh).material) out.add((child as Mesh).material as object);
            });
            return out;
        }
    };
    return {renderer, log, target: () => target};
}

const planes = () => [new Plane(), new Plane(), new Plane(), new Plane()];
function clipped(name: string) {
    const material = new MeshStandardMaterial();
    material.clippingPlanes = planes();
    material.clipIntersection = true;
    const mesh = new Mesh(undefined, material);
    mesh.name = name;
    return mesh;
}
function plain(name: string) {
    const mesh = new Mesh(undefined, new MeshStandardMaterial());
    mesh.name = name;
    return mesh;
}

test("clip keys: none, or the planes and whether they intersect; nothing without local clipping", () => {
    assert.equal(clipKeyOf(new MeshStandardMaterial(), true), "");
    assert.equal(clipKeyOf(clipped("a").material as Material, true), "4i");
    assert.equal(clipKeyOf(clipped("a").material as Material, false), "");
});

test("compileClipping: a part that clips one way at once, a mixed one child by child, primed only when the way changes", () => {
    const {renderer, log, target} = fakeRenderer();
    const scene = new Scene();
    const ground = new Group();
    ground.name = "ground";
    ground.add(clipped("chunk-1"), clipped("chunk-2"));
    const mixed = new Group();
    mixed.name = "mixed";
    mixed.add(clipped("grass"), plain("flowers"), plain("reeds"));
    const props = new Group();
    props.name = "props";
    props.add(plain("nest"));
    scene.add(ground, mixed, props);
    const primed = {key: null as string | null};
    const camera = new PerspectiveCamera();
    const all = new Set<object>();
    for (const part of scene.children) compileClipping(renderer as unknown as ClipCompileRenderer, part, camera, scene, primed)?.forEach((m) => all.add(m));
    assert.deepEqual(log, [
        "prime:4i@own", "compile:ground@composer",
        "compile:grass@composer",
        "prime:none@own", "compile:flowers@composer", "compile:reeds@composer",
        "compile:props@composer"
    ]);
    assert.equal(all.size, 6);
    // (The renderer's target and its counts given back: the scene keys caches on its frame count.)
    assert.equal(target(), "composer");
    assert.deepEqual(renderer.info.render, {frame: 7, calls: 3, triangles: 9, points: 0, lines: 0});
});

test("compileClipping: a mixed mesh with a material of its own is compiled once each way", () => {
    const {renderer, log} = fakeRenderer();
    const parent = clipped("rock");
    parent.add(plain("moss"));
    compileClipping(renderer as unknown as ClipCompileRenderer, parent, new PerspectiveCamera(), null);
    assert.deepEqual(log, ["prime:4i@own", "compile:rock@composer", "prime:none@own", "compile:rock@composer"]);
});

test("compileClipping: without local clipping, one compile as before and no draw", () => {
    const {renderer, log} = fakeRenderer(false);
    const scene = new Scene();
    scene.name = "scene";
    scene.add(clipped("chunk"), plain("nest"));
    const out = compileClipping(renderer as unknown as ClipCompileRenderer, scene, new PerspectiveCamera(), null);
    assert.deepEqual(log, ["compile:scene@composer"]);
    assert.equal(out?.size, 2);
});

test("compileClipping: a compile that is not three's (no set back) is reported", () => {
    const {renderer} = fakeRenderer();
    const fake = {...renderer, compile: () => undefined};
    const mesh = plain("nest");
    assert.equal(compileClipping(fake as unknown as ClipCompileRenderer, mesh, new PerspectiveCamera(), null), null);
});
