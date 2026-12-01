/**
 * CONTACT census (`src/ark-scene/contact-census.ts`): the measures the lane's before/after numbers come from. A body's
 * capsule against the colliders and against another body; the scan's parity test (inside a closed drawn solid, not
 * beside a single sheet) and its three kinds of mismatch, on a scene made here.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {BoxGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry} from "three";
import {ColliderSet, type Collider} from "@/ark-scene/collide/colliders";
import {bodyInCollider, capsuleOverlap, scanSolids} from "@/ark-scene/contact-census";

const rock = (id: string, x: number, z: number, h: number, top = h): Collider => ({shape: "box", kind: "rock", id, cx: x, cz: z, cos: 1, sin: 0, hx0: -1, hx1: 1, hz0: -1, hz1: 1, y0: -0.2, y1: top, reach: Math.SQRT2, gap: 0});

test("a body's capsule in a collider: by its spine, within its height span", () => {
    const set = new ColliderSet([rock("r", 0, 0, 1)], "t");
    // A long body whose middle is clear but whose head is in the rock (facing +x: yaw π/2).
    const body = {x: -1.6, z: 0, yaw: Math.PI / 2, radius: 0.2, half: 0.8, y: 0, height: 0.6};
    const hit = bodyInCollider(set, body);
    assert.ok(hit && hit.collider.id === "r", "its head is in the rock");
    // (Its head's middle 0.2 m into the rock, its radius 0.2 more.)
    assert.ok(Math.abs(hit!.depth - 0.4) < 1e-6, `deep by its head's reach: ${hit?.depth}`);
    // On the rock's top (its base over the top less 2 cm): clear.
    assert.equal(bodyInCollider(set, {...body, y: 1}), null);
    // Turned along z (its spine beside the rock, not into it): clear.
    assert.equal(bodyInCollider(set, {...body, yaw: 0}), null);
});

test("two bodies' capsules overlap by their spines' least distance", () => {
    const a = {x: 0, z: 0, yaw: 0, radius: 0.3, half: 1};
    assert.ok(Math.abs(capsuleOverlap(a, {x: 0.5, z: 0, yaw: 0, radius: 0.3, half: 1}) - 0.1) < 1e-9, "side by side, 0.5 apart: 0.1 in");
    assert.ok(capsuleOverlap(a, {x: 0, z: 3, yaw: 0, radius: 0.3, half: 1}) < 0, "nose to tail, apart");
    assert.ok(Math.abs(capsuleOverlap(a, {x: 0, z: 0, yaw: Math.PI / 2, radius: 0.3, half: 1}) - 0.6) < 1e-9, "crossed: their radii");
});

test("the scan: a drawn box with no collider, a collider with nothing drawn, a collider's top off, a sheet is no solid", () => {
    const scene = new Group();
    const material = new MeshBasicMaterial();
    // Drawn rocks (the seat's classes read the label: `rocks` is a rock).
    const drawn = (x: number, z: number, h: number) => {
        const m = new Mesh(new BoxGeometry(2, h, 2), material);
        m.position.set(x, h / 2, z);
        m.name = "rocks";
        scene.add(m);
    };
    drawn(0, 0, 1); // A: drawn and a collider, tops alike
    drawn(6, 0, 1); // B: drawn, no collider
    drawn(-6, 0, 2.5); // D: drawn, the collider's top 1 m short
    // A single sheet standing (a fence's board): not inside anything.
    const sheet = new Mesh(new PlaneGeometry(4, 1), material);
    sheet.position.set(0, 0.5, 6);
    sheet.name = "rocks";
    scene.add(sheet);
    scene.updateMatrixWorld(true);
    const set = new ColliderSet([rock("A", 0, 0, 1), rock("C", 0, -6, 1), rock("D", -6, 0, 2.5, 1.5)], "t");
    const out = scanSolids(scene, set, () => 0, 0, 0, 10, 0.25);
    const of = (what: string) => out.cases.filter((c) => c.what === what);
    const near = (c: {x: number; z: number}, x: number, z: number) => Math.hypot(c.x - x, c.z - z) < 0.6;
    assert.ok(of("drawn-no-collider").some((c) => near(c, 6, 0) && c.area > 2.5), `B found: ${JSON.stringify(of("drawn-no-collider"))}`);
    assert.ok(of("collider-no-drawn").some((c) => near(c, 0, -6) && c.collider === "C"), "C found");
    assert.ok(of("collider-top-off").some((c) => near(c, -6, 0) && c.collider === "D" && Math.abs(c.by + 1) < 0.05), `D found: ${JSON.stringify(of("collider-top-off"))}`);
    assert.ok(!out.cases.some((c) => near(c, 0, 0)), "A matches");
    assert.ok(!out.cases.some((c) => Math.abs(c.z - 6) < 1), "the sheet is no solid");
});
